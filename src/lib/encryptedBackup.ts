import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { hasExactKeys } from './objectKeys';
import implementation from './engineImplementation.generated.json';
import { getDatabaseProvider } from './databaseUrl';
import { POLICYWATCHER_VERSION } from './release';

export const ENCRYPTED_BACKUP_FORMAT = 'policywatcher-encrypted-export';
export const ENCRYPTED_BACKUP_FORMAT_VERSION = 2;
export const MIN_BACKUP_PASSWORD_LENGTH = 12;
export const MAX_BACKUP_PASSWORD_LENGTH = 256;

const KDF_PARAMETERS = { name: 'scrypt', N: 32_768, r: 8, p: 1, keyLength: 32 } as const;
const SCRYPT_MAX_MEMORY_BYTES = 64 * 1024 * 1024;
const BACKUP_AAD = 'policywatcher-encrypted-export:v2';

export const COMPLETE_BACKUP_TABLES = [
  ['EngineRun', 'engineRun'], ['EngineTask', 'engineTask'], ['EngineArtifact', 'engineArtifact'], ['EngineAttempt', 'engineAttempt'],
  ['EngineSourceContract', 'engineSourceContract'], ['EnginePolicyState', 'enginePolicyState'], ['EngineOrigin', 'engineOrigin'],
  ['EngineHttpCache', 'engineHttpCache'], ['EngineReview', 'engineReview'],
  ['EngineClaim', 'engineClaim'], ['EngineClaimEvidence', 'engineClaimEvidence'], ['EngineOutbox', 'engineOutbox'],
  ['ExtractionBaseline', 'extractionBaseline'],
  ['ExternalDocumentReference', 'externalDocumentReference'],
  ['EvidenceQualityReview', 'evidenceQualityReview'],
  ['Entity', 'entity'],
  ['Document', 'document'],
  ['Version', 'version'],
  ['ContentArtifact', 'contentArtifact'],
  ['Change', 'change'],
  ['Provision', 'provision'],
  ['Company', 'company'],
  ['PolicyDiscoveryJob', 'policyDiscoveryJob'],
  ['PolicyInquiry', 'policyInquiry'],
  ['PolicyDiscoveryCandidate', 'policyDiscoveryCandidate'],
  ['Policy', 'policy'],
  ['PolicyCheckLog', 'policyCheckLog'],
  ['ScanRun', 'scanRun'],
  ['SourceRetrieval', 'sourceRetrieval'],
  ['SourceRemediationIssue', 'sourceRemediationIssue'],
  ['HistoricalSourceReference', 'historicalSourceReference'],
  ['PolicySnapshot', 'policySnapshot'],
  ['PolicyChange', 'policyChange'],
  ['WebhookDelivery', 'webhookDelivery'],
  ['WebhookDeliveryAttempt', 'webhookDeliveryAttempt'],
  ['DatasetQaIssueReview', 'datasetQaIssueReview'],
  ['AdminReviewLog', 'adminReviewLog'],
  ['SourceOnboardingBatch', 'sourceOnboardingBatch'],
  ['SourceOnboardingItem', 'sourceOnboardingItem'],
  ['AdminAccessLog', 'adminAccessLog'],
  ['InvestorAccessGrant', 'investorAccessGrant'],
  ['InvestorAccessEvent', 'investorAccessEvent'],
  ['PressMetricEvent', 'pressMetricEvent'],
  ['AdminDashboardMetricEvent', 'adminDashboardMetricEvent'],
  ['AiModelInvocation', 'aiModelInvocation'],
  ['RegionImpact', 'regionImpact'],
  ['Subscriber', 'subscriber'],
] as const;

/** Each inventory is immutable once exports exist. A new table set needs a new
 * label; historical labels keep validating exactly the tables they declared. */
export const BACKUP_INVENTORY_VERSION = 'engine-v6-claim-ledger';
const CLAIM_LEDGER_TABLES = new Set<string>(['EngineClaim', 'EngineClaimEvidence']);
const ALL_BACKUP_TABLES: string[] = COMPLETE_BACKUP_TABLES.map(([tableName]) => tableName);

function inventoryTables(inventoryVersion: unknown, applicationVersion: unknown): string[] | null {
  if (inventoryVersion === BACKUP_INVENTORY_VERSION) return ALL_BACKUP_TABLES;
  // Engine 6 exports made before the claim ledger: exactly 45 tables.
  if (inventoryVersion === 'engine-v6') return ALL_BACKUP_TABLES.filter(table => !CLAIM_LEDGER_TABLES.has(table));
  // Pre-engine exports: 35 tables, or 34 for 5.0.0 which predates ContentArtifact.
  if (inventoryVersion === undefined) {
    return ALL_BACKUP_TABLES.filter(table => !table.startsWith('Engine'))
      .filter(table => table !== 'ContentArtifact' || applicationVersion !== '5.0.0');
  }
  return null;
}

type BackupDelegate = { findMany(args?: Record<string, never>): Promise<unknown[]> };
type BackupClient = Record<string, BackupDelegate>;

export interface CompleteBackupPayload {
  formatVersion: 2;
  applicationVersion: string;
  inventoryVersion?: 'engine-v6' | typeof BACKUP_INVENTORY_VERSION;
  exportedAt: string;
  scope: 'complete-application-export';
  restoreMode: 'verification-only';
  provenance?: { implementationHash: string; provider: string; consistency: 'serializable-transaction'; migrations: unknown[] | null };
  summary: {
    tableCount: number;
    totalRecords: number;
    counts: Record<string, number>;
  };
  data: Record<string, unknown[]>;
}

interface BackupEnvelopeV2 {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  version: typeof ENCRYPTED_BACKUP_FORMAT_VERSION;
  encoding: 'base64';
  kdf: typeof KDF_PARAMETERS & { salt: string };
  cipher: {
    name: 'aes-256-gcm';
    iv: string;
    authTag: string;
    aad: typeof BACKUP_AAD;
  };
  ciphertext: string;
}

function deriveKey(password: string, salt: Buffer, parameters = KDF_PARAMETERS): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, parameters.keyLength, {
      N: parameters.N,
      r: parameters.r,
      p: parameters.p,
      maxmem: SCRYPT_MAX_MEMORY_BYTES,
    }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

function isValidPassword(password: unknown): password is string {
  return typeof password === 'string'
    && password.length >= MIN_BACKUP_PASSWORD_LENGTH
    && password.length <= MAX_BACKUP_PASSWORD_LENGTH;
}

export async function buildCompleteBackupPayload(
  client: unknown,
  now = new Date(),
): Promise<CompleteBackupPayload> {
  const database = client as { $transaction?: (work: (tx: BackupClient) => Promise<CompleteBackupPayload>, options: { isolationLevel: 'Serializable'; timeout: number }) => Promise<CompleteBackupPayload> };
  if (typeof database.$transaction !== 'function') throw new Error('backup_snapshot_transaction_required');
  return database.$transaction(async delegates => {
  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};

  // One serializable read snapshot for every table, including the claim ledger.
  // Sequential reads bound query concurrency; the payload is still in memory.
  for (const [tableName, delegateName] of COMPLETE_BACKUP_TABLES) {
    const delegate = delegates[delegateName];
    if (!delegate || typeof delegate.findMany !== 'function') {
      throw new Error(`backup_delegate_unavailable:${tableName}`);
    }
    const records = await delegate.findMany();
    data[tableName] = records;
    counts[tableName] = records.length;
  }

  const provider = getDatabaseProvider();
  const reader = delegates as unknown as { $queryRawUnsafe?: (sql: string) => Promise<unknown[]> };
  let migrations: unknown[] | null = null;
  if (reader.$queryRawUnsafe) {
    const ledger = await reader.$queryRawUnsafe(provider === 'postgresql'
      ? "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = '_prisma_migrations'"
      : "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_prisma_migrations'");
    if (ledger.length) migrations = await reader.$queryRawUnsafe('SELECT migration_name, checksum FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name');
  }
  return {
    formatVersion: ENCRYPTED_BACKUP_FORMAT_VERSION,
    applicationVersion: POLICYWATCHER_VERSION,
    inventoryVersion: BACKUP_INVENTORY_VERSION,
    exportedAt: now.toISOString(),
    scope: 'complete-application-export',
    restoreMode: 'verification-only',
    provenance: { implementationHash: implementation.hash, provider, consistency: 'serializable-transaction', migrations },
    summary: {
      tableCount: COMPLETE_BACKUP_TABLES.length,
      totalRecords: Object.values(counts).reduce((total, count) => total + count, 0),
      counts,
    },
    data,
  };
  }, { isolationLevel: 'Serializable', timeout: 60_000 });
}

export async function encryptBackupPayload(payload: CompleteBackupPayload, password: string): Promise<string> {
  if (!isValidPassword(password)) throw new Error('invalid_backup_password');

  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(password, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(BACKUP_AAD, 'utf8'));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);

  const envelope: BackupEnvelopeV2 = {
    format: ENCRYPTED_BACKUP_FORMAT,
    version: ENCRYPTED_BACKUP_FORMAT_VERSION,
    encoding: 'base64',
    kdf: { ...KDF_PARAMETERS, salt: salt.toString('base64') },
    cipher: {
      name: 'aes-256-gcm',
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
      aad: BACKUP_AAD,
    },
    ciphertext: ciphertext.toString('base64'),
  };
  return JSON.stringify(envelope);
}

function decodeExactBase64(value: unknown, expectedBytes?: number): Buffer {
  if (typeof value !== 'string' || !value.length || value.length % 4 !== 0) throw new Error('invalid_backup_encoding');
  const buffer = Buffer.from(value, 'base64');
  if ((expectedBytes !== undefined && buffer.length !== expectedBytes) || buffer.toString('base64') !== value) {
    throw new Error('invalid_backup_encoding');
  }
  return buffer;
}

function validProvenance(value: unknown): boolean {
  if (value === undefined) return true;
  if (!hasExactKeys(value, ['implementationHash', 'provider', 'consistency', 'migrations'])) return false;
  const metadata = value as Record<string, unknown>;
  return typeof metadata.implementationHash === 'string' && /^[a-f0-9]{64}$/.test(metadata.implementationHash)
    && (metadata.provider === 'sqlite' || metadata.provider === 'postgresql')
    && metadata.consistency === 'serializable-transaction'
    && (metadata.migrations === null || (Array.isArray(metadata.migrations) && metadata.migrations.every(entry =>
      hasExactKeys(entry, ['migration_name', 'checksum']) && typeof entry.migration_name === 'string'
      && entry.migration_name.length > 0 && entry.migration_name.length <= 255
      && typeof entry.checksum === 'string' && /^[a-f0-9]{64}$/i.test(entry.checksum))));
}

function validateCompleteBackupPayload(payload: unknown): CompleteBackupPayload {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('invalid_backup_payload');
  }
  const value = payload as Record<string, unknown>;
  const summary = value.summary;
  const data = value.data;
  if (
    Object.keys(value).some(key => !['formatVersion', 'applicationVersion', 'inventoryVersion', 'exportedAt', 'scope', 'restoreMode', 'provenance', 'summary', 'data'].includes(key))
    || !validProvenance(value.provenance)
    || value.formatVersion !== ENCRYPTED_BACKUP_FORMAT_VERSION
    || typeof value.applicationVersion !== 'string'
    || !value.applicationVersion.trim() || value.applicationVersion.length > 128
    || typeof value.exportedAt !== 'string' || value.exportedAt.length > 40
    || Number.isNaN(Date.parse(value.exportedAt))
    || value.scope !== 'complete-application-export'
    || value.restoreMode !== 'verification-only'
    || !summary
    || typeof summary !== 'object'
    || Array.isArray(summary)
    || !data
    || typeof data !== 'object'
    || Array.isArray(data)
  ) {
    throw new Error('invalid_backup_payload');
  }

  const summaryValue = summary as Record<string, unknown>;
  const counts = summaryValue.counts;
  if (!hasExactKeys(summary, ['counts', 'tableCount', 'totalRecords']) || !counts || typeof counts !== 'object' || Array.isArray(counts)) {
    throw new Error('invalid_backup_payload');
  }
  const countValues = counts as Record<string, unknown>;
  const dataValues = data as Record<string, unknown>;
  const expectedTables = inventoryTables(value.inventoryVersion, value.applicationVersion);
  if (
    !expectedTables
    || summaryValue.tableCount !== expectedTables.length
    || Object.keys(dataValues).length !== expectedTables.length
    || Object.keys(countValues).length !== expectedTables.length
  ) {
    throw new Error('invalid_backup_payload');
  }

  let totalRecords = 0;
  for (const tableName of expectedTables) {
    const records = dataValues[tableName];
    const count = countValues[tableName];
    if (!Array.isArray(records) || !records.every(record => record !== null && typeof record === 'object' && !Array.isArray(record)) || !Number.isSafeInteger(count) || count !== records.length) {
      throw new Error('invalid_backup_payload');
    }
    totalRecords += records.length;
  }
  if (summaryValue.totalRecords !== totalRecords) {
    throw new Error('invalid_backup_payload');
  }

  return value as unknown as CompleteBackupPayload;
}

async function decryptV2(envelope: BackupEnvelopeV2, password: string): Promise<CompleteBackupPayload> {
  if (
    !hasExactKeys(envelope, ['format', 'version', 'encoding', 'kdf', 'cipher', 'ciphertext'])
    || !hasExactKeys(envelope.kdf, ['name', 'N', 'r', 'p', 'keyLength', 'salt'])
    || !hasExactKeys(envelope.cipher, ['name', 'iv', 'authTag', 'aad'])
    || envelope.format !== ENCRYPTED_BACKUP_FORMAT
    || envelope.version !== ENCRYPTED_BACKUP_FORMAT_VERSION
    || envelope.encoding !== 'base64'
    || envelope.kdf?.name !== KDF_PARAMETERS.name
    || envelope.kdf.N !== KDF_PARAMETERS.N
    || envelope.kdf.r !== KDF_PARAMETERS.r
    || envelope.kdf.p !== KDF_PARAMETERS.p
    || envelope.kdf.keyLength !== KDF_PARAMETERS.keyLength
    || envelope.cipher?.name !== 'aes-256-gcm'
    || envelope.cipher.aad !== BACKUP_AAD
  ) {
    throw new Error('unsupported_backup_parameters');
  }

  const salt = decodeExactBase64(envelope.kdf.salt, 16);
  const iv = decodeExactBase64(envelope.cipher.iv, 12);
  const authTag = decodeExactBase64(envelope.cipher.authTag, 16);
  const ciphertext = decodeExactBase64(envelope.ciphertext);
  const key = await deriveKey(password, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(BACKUP_AAD, 'utf8'));
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return validateCompleteBackupPayload(JSON.parse(plaintext));
}

async function decryptLegacyV1(input: string, password: string): Promise<unknown> {
  const parts = input.split(':');
  if (parts.length !== 4 || parts.some((part) => part.length % 2 !== 0 || !/^[a-f0-9]+$/i.test(part))) {
    throw new Error('invalid_legacy_backup');
  }
  const [saltHex, ivHex, authTagHex, encryptedHex] = parts;
  const salt = Buffer.from(saltHex, 'hex');
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  if (salt.length !== 16 || iv.length !== 12 || authTag.length !== 16) {
    throw new Error('invalid_legacy_backup');
  }
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, (error, result) => error ? reject(error) : resolve(result));
  });
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = decipher.update(encryptedHex, 'hex', 'utf8') + decipher.final('utf8');
  const payload: unknown = JSON.parse(plaintext);
  summarizeLegacyBackup(payload);
  return payload;
}

export async function decryptBackupFile(input: string, password: string): Promise<unknown> {
  if (!isValidPassword(password)) throw new Error('invalid_backup_password');
  const normalized = input.trim();
  if (normalized.startsWith('{')) {
    return decryptV2(JSON.parse(normalized) as BackupEnvelopeV2, password);
  }
  return decryptLegacyV1(normalized, password);
}

function summarizeLegacyBackup(payload: unknown) {
  if (!payload || !hasExactKeys(payload, ['version', 'exportedAt', 'summary', 'data'])) throw new Error('invalid_backup_payload');
  const value = payload as Record<string, unknown>;
  if (typeof value.version !== 'string' || !value.version.trim() || value.version.length > 128
    || typeof value.exportedAt !== 'string' || value.exportedAt.length > 40 || !Number.isFinite(Date.parse(value.exportedAt))) {
    throw new Error('invalid_backup_payload');
  }
  const { summary, data } = value;
  if (!summary || typeof summary !== 'object' || Array.isArray(summary) || !data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('invalid_backup_payload');
  }
  const fields = ['companies', 'policies', 'snapshots', 'changes', 'subscribers'];
  const entries = Object.entries(summary);
  if (!entries.length || Object.keys(data).some(key => !fields.includes(key) && key !== 'impacts')) throw new Error('invalid_backup_payload');
  for (const [field, records] of Object.entries(data)) {
    if (!Array.isArray(records) || !records.every(record => record !== null && typeof record === 'object' && !Array.isArray(record))
      || (field !== 'impacts' && !Object.hasOwn(summary, field))) throw new Error('invalid_backup_payload');
  }
  for (const [field, count] of entries) {
    const records = (data as Record<string, unknown>)[field];
    if (!fields.includes(field) || !Array.isArray(records) || count !== records.length) throw new Error('invalid_backup_payload');
  }
  return { version: value.version, exportedAt: value.exportedAt, formatVersion: 1, scope: 'legacy-partial-export', summary };
}

export function summarizeDecryptedBackup(payload: unknown) {
  if (!payload || typeof payload !== 'object' || !('formatVersion' in payload)) return summarizeLegacyBackup(payload);
  const value = validateCompleteBackupPayload(payload);
  return { version: value.applicationVersion, exportedAt: value.exportedAt, formatVersion: 2, scope: value.scope, summary: value.summary };
}
