import { parseSourceContract, type SourceContract } from './document';

export interface TaskInput {
  mode: 'publish' | 'observe';
  sourceUrl: string;
  scopeHash: string;
  profileHash: string;
  contractHash: string | null;
  contract: SourceContract | null;
  forceFresh: boolean;
  baselineHash: string;
  origin: string;
}
const hash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export function parseTaskInput(value: unknown): TaskInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_engine_task_input');
  const input = value as Record<string, unknown>;
  if ((input.mode !== 'publish' && input.mode !== 'observe') || typeof input.sourceUrl !== 'string'
    || !hash(input.scopeHash) || !hash(input.profileHash) || typeof input.forceFresh !== 'boolean'
    || typeof input.baselineHash !== 'string' || (input.contractHash !== null && !hash(input.contractHash))
    || (input.contract === null) !== (input.contractHash === null)) throw new Error('invalid_engine_task_input');
  const source = new URL(input.sourceUrl);
  if (!['https:', 'http:'].includes(source.protocol) || source.username || source.password
    || source.origin !== input.origin) throw new Error('invalid_engine_task_input');
  const contract = input.contract === null ? null : parseSourceContract(input.contract);
  return { mode: input.mode, sourceUrl: input.sourceUrl, scopeHash: input.scopeHash, profileHash: input.profileHash,
    contractHash: input.contractHash, contract, forceFresh: input.forceFresh, baselineHash: input.baselineHash, origin: source.origin };
}

export function decodeTaskInput(raw: string): TaskInput | null {
  try { return parseTaskInput(JSON.parse(raw)); } catch { return null; }
}

export function requireTaskInput(raw: string): TaskInput {
  const input = decodeTaskInput(raw);
  if (!input) throw new Error('invalid_engine_task_input');
  return input;
}
