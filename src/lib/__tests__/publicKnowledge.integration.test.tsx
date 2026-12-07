import { load } from 'cheerio';
import { PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import GuidesIndex, { generateMetadata as guideIndexMetadata } from '../../app/guides/page';
import Guide, { generateMetadata as guideMetadata } from '../../app/guides/[slug]/page';
import KnowledgeHub from '../../app/knowledge/page';
import KnowledgeCompany, { generateMetadata as companyMetadata } from '../../app/knowledge/companies/[slug]/page';
import KnowledgePolicy, { generateMetadata as policyMetadata } from '../../app/knowledge/companies/[slug]/policies/[id]/page';
import { getPublicKnowledgeCompany, getPublicKnowledgeHub, getPublicKnowledgePolicy } from '../publicKnowledge';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => { exec(sql: string): void; close(): void };
};
let directory: string;
let client: PrismaClient;
vi.mock('../db', () => ({ get db() { return client; } }));

const slug = 'catalog-fixture';
const archiveDate = new Date('2024-02-01T10:00:00Z');
const checkedAt = new Date('2024-05-01T10:00:00Z');
const raw = 'Stored policy body used only for the test fixture';
const digest = createHash('sha256').update(raw).digest('hex');
const companyPage = () => ({ params: Promise.resolve({ slug }) });
const policyPage = (id: string) => ({ params: Promise.resolve({ slug, id }) });

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'pw-public-knowledge-'));
  const path = join(directory, 'catalog.sqlite');
  const sql = new DatabaseSync(path);
  try {
    const root = join(process.cwd(), 'prisma/migrations');
    for (const migration of readdirSync(root).filter(name => /^\d/.test(name)).sort()) {
      sql.exec(readFileSync(join(root, migration, 'migration.sql'), 'utf8'));
    }
  } finally { sql.close(); }
  client = new PrismaClient({ datasources: { db: { url: 'file:' + path } } });
});
beforeEach(async () => {
  vi.stubEnv('ALLOW_SEEDED_PUBLIC_DATA', 'false');
  await client.company.deleteMany();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await client?.$disconnect();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

async function createPolicy(name: string, method: string, status: string, publicSnapshot: boolean) {
  const company = await client.company.upsert({
    where: { slug }, update: {},
    create: { name: 'Catalog Fixture', slug, industry: 'Publishing', website: 'https://catalog.example' },
  });
  return client.policy.create({
    data: {
      companyId: company.id, name, type: 'privacy', jurisdiction: 'EU',
      url: 'https://catalog.example/' + encodeURIComponent(name), currentText: raw, currentHash: digest,
      dataStatus: status, ingestionMethod: method, lastCheckDate: checkedAt,
      snapshots: { create: { version: 1, text: raw, hash: digest, publicEvidence: publicSnapshot, createdAt: archiveDate } },
    },
    include: { snapshots: true },
  });
}

describe('evidence-gated public catalog from SQLite to rendered pages', () => {
  it('keeps seeded, suspended and unpublished policies out of all three catalog surfaces', async () => {
    const hidden = await createPolicy('Seeded preview', 'Seeded', 'Reviewed', true);
    await createPolicy('Suspended source', 'Direct Scrape', 'Needs Review', true);
    await createPolicy('Private snapshot', 'Direct Scrape', 'Available', false);
    const hub = await getPublicKnowledgeHub();
    expect(hub).toMatchObject({ availability: 'empty', counts: { companies: 0, policies: 0, baselines: 0, changes: 0 } });
    expect(await getPublicKnowledgeCompany(slug)).toBeNull();
    expect(await getPublicKnowledgePolicy(slug, hidden.id)).toBeNull();
    const html = renderToStaticMarkup(await KnowledgeHub());
    expect(html).toContain('No records currently pass the publication gate');
    expect(html).not.toContain(hidden.name);
    expect(await policyMetadata(policyPage(hidden.id))).toMatchObject({ robots: { index: false } });
    await expect(KnowledgePolicy(policyPage(hidden.id))).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
    await expect(KnowledgeCompany(companyPage())).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  });

  it('links published evidence, attributes an archive to its capture date and withholds private material', async () => {
    const policy = await createPolicy('Published privacy record', 'Wayback Cache', 'Reviewed', true);
    await client.policyCheckLog.create({ data: {
      policyId: policy.id, status: 'Available', source: 'wayback', checkedAt, archiveTimestamp: archiveDate,
      textHash: digest, reason: 'Internal catalog diagnostic',
    } });
    const unpublished = await client.policySnapshot.create({
      data: { policyId: policy.id, version: 2, hash: 'private-hash', text: raw, publicEvidence: false },
    });
    const [snapshot] = policy.snapshots;
    const candidate = {
      policyId: policy.id, newSnapshotId: snapshot.id, diff: '[]', aiSummaryEn: raw, aiSummaryIt: raw,
      aiTrainingOptOut: 'Not assessed', aiDataScrapingRestricted: 'Not assessed', aiIpLicensing: 'Not assessed',
      aiPromptRetention: 'Not assessed', overallScore: 2, overallRisk: 'Low', remediationsJson: '[]',
      publicEvidence: true, publicPublishedAt: checkedAt,
    };
    const published = await client.policyChange.create({ data: candidate });
    await client.policyChange.createMany({ data: [
      { ...candidate, publicPublishedAt: new Date('2100-01-01T00:00:00Z') },
      { ...candidate, publicPublishedAt: null },
      { ...candidate, newSnapshotId: unpublished.id },
      { ...candidate, publicEvidence: false },
    ] });
    const hub = await getPublicKnowledgeHub();
    expect(hub.counts).toEqual({ companies: 1, policies: 1, baselines: 1, changes: 1 });
    expect(hub.policies[0]).toMatchObject({ lastCheckedAt: checkedAt.toISOString(), lastRetrievedAt: archiveDate.toISOString() });
    const company = await getPublicKnowledgeCompany(slug);
    const record = await getPublicKnowledgePolicy(slug, policy.id);
    expect(company?.recentChanges.map(change => change.id)).toEqual([published.id]);
    expect(record?.changes.map(change => change.id)).toEqual([published.id]);
    expect(record?.baselines).toEqual([{ version: 1, hash: digest, publishedAt: archiveDate.toISOString() }]);
    expect(await getPublicKnowledgePolicy('other-company', policy.id)).toBeNull();
    expect(await companyMetadata(companyPage())).toMatchObject({ alternates: { canonical: expect.stringContaining('/knowledge/companies/' + slug) } });
    expect(await policyMetadata(policyPage(policy.id))).toMatchObject({ alternates: { canonical: expect.stringContaining('/policies/' + policy.id) } });
    const pages = await Promise.all([KnowledgeHub(), KnowledgeCompany(companyPage()), KnowledgePolicy(policyPage(policy.id))]);
    for (const page of pages) {
      const html = renderToStaticMarkup(page);
      expect(html).toContain(policy.name);
      expect(html).toContain(published.id);
      for (const privateValue of [raw, 'private-hash', 'Internal catalog diagnostic']) expect(html).not.toContain(privateValue);
    }
    await client.policy.update({ where: { id: policy.id }, data: { dataStatus: 'Unavailable' } });
    expect((await getPublicKnowledgeHub()).counts.changes).toBe(0);
    expect(await getPublicKnowledgePolicy(slug, policy.id)).toBeNull();
  });

  it.each(['en', 'it'])('links the %s reading guide to current public evidence only', async lang => {
    const published = await createPolicy('Reviewed public notice', 'Direct Scrape', 'Reviewed', true);
    const hidden = await createPolicy('Private working draft', 'Direct Scrape', 'Needs Review', true);
    const guideSlug = 'privacy-policy-changes';
    const searchParams = Promise.resolve({ lang });
    const props = { params: Promise.resolve({ slug: guideSlug }), searchParams };
    const index = renderToStaticMarkup(await GuidesIndex({ searchParams }));
    const guide = renderToStaticMarkup(await Guide(props));
    const indexSchema = JSON.parse(load(index)('script[type="application/ld+json"]').first().text());
    const guideSchema = JSON.parse(load(guide)('script[type="application/ld+json"]').first().text());
    expect(indexSchema).toMatchObject({ '@type': 'CollectionPage', inLanguage: lang });
    expect(guideSchema).toMatchObject({ '@type': 'Article', inLanguage: lang });
    expect(index).toContain('/guides/' + guideSlug);
    expect(guide).toContain('/knowledge/companies/' + slug + '/policies/' + published.id);
    expect(guide).not.toContain(hidden.id);
    const detailMetadata = await guideMetadata(props);
    const indexMetadata = await guideIndexMetadata({ searchParams });
    expect(detailMetadata.alternates?.canonical).toBe(guideSchema.mainEntityOfPage);
    expect(indexMetadata.alternates?.canonical).toBe(indexSchema.url);
    expect(detailMetadata.alternates?.languages).toHaveProperty('it');
  });

  it('renders service unavailability separately from an absent record and hides diagnostic details', async () => {
    const failure = new Error('private storage diagnostic');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(client.company, 'findMany').mockRejectedValue(failure);
    vi.spyOn(client.company, 'findFirst').mockRejectedValue(failure);
    vi.spyOn(client.policy, 'findFirst').mockRejectedValue(failure);
    const props = policyPage(randomUUID());
    const pages = await Promise.all([KnowledgeHub(), KnowledgeCompany(companyPage()), KnowledgePolicy(props)]);
    for (const page of pages) {
      const html = renderToStaticMarkup(page);
      expect(html).toMatch(/temporarily unavailable/i);
      expect(html).not.toContain(failure.message);
    }
    expect(await companyMetadata(companyPage())).toMatchObject({ robots: { index: false } });
    expect(await policyMetadata(props)).toMatchObject({ robots: { index: false } });
  });
});
