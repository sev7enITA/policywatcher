import { expect, it, vi } from 'vitest';
import { digest, structureDocument } from '../engine/document';
import { readCaptureArtifact, readDocumentArtifact } from '../engine/storedArtifacts';
import type { Tx } from '../engine/store';

const doc = structureDocument('# Title\n\nText of a public source.');
function fixture(value: unknown) {
  const bodyJson = JSON.stringify(value);
  const id = digest(bodyJson);
  const row = { byteCount: Buffer.byteLength(bodyJson), bodyJson };
  const lookup = vi.fn(async () => row);
  return { id, reader: { engineArtifact: { findUniqueOrThrow: lookup } } as unknown as Pick<Tx, 'engineArtifact'>, lookup };
}

it('accepts frozen documents and captures without newer extraction metadata', async () => {
  const stored = fixture(doc);
  await expect(readDocumentArtifact(stored.id, stored.reader)).resolves.toEqual(doc);
  const capture = fixture({ html: '<main>Example</main>', document: doc });
  await expect(readCaptureArtifact(capture.id, capture.reader)).resolves.toMatchObject({ document: doc });
});

it.each([
  { ...doc, hash: digest('other') }, { ...doc, blocks: [] },
  { ...doc, blocks: [{ ...doc.blocks[0], kind: 'unknown' }, doc.blocks[1]] },
  { ...doc, blocks: [{ ...doc.blocks[0], text: 'Different clause' }, doc.blocks[1]] },
  { ...doc, blocks: [doc.blocks[1], doc.blocks[0]] },
])('rejects inconsistent stored documents even if their outer digest matches', async value => {
  const entry = fixture(value);
  await expect(readDocumentArtifact(entry.id, entry.reader)).rejects.toThrow('artifact_document_invalid');
});

it('rejects incompatible capture and extraction shapes', async () => {
  const entry = fixture({ document: doc, html: '<main></main>', extraction: { issues: 'unavailable' } });
  await expect(readCaptureArtifact(entry.id, entry.reader)).rejects.toThrow('artifact_capture_invalid');
});

it('rejects invalid lookup keys before reading persisted data', async () => {
  const entry = fixture(doc);
  await expect(readDocumentArtifact('unknown-id', entry.reader)).rejects.toThrow('artifact_integrity_failure');
  expect(entry.lookup).not.toHaveBeenCalled();
});

it('accepts completed stored observations and rejects an invalid observation field', async () => {
  const { isStoredObservation } = await import('../engine/storedObservation');
  const sample = { observedAt: '2026-10-01T10:00:00.000Z', artifactId: digest('sample'), source: 'direct',
    httpStatus: 200, finalUrl: 'https://example.test/terms', notModified: false, eligible: true, reasons: [], diagnostics: [] };
  expect(isStoredObservation(sample)).toBe(true);
  for (const change of [{ observedAt: 'tomorrow' }, { httpStatus: 800 }, { eligible: 'yes' }, { artifactId: null },
    { reasons: [false] }, { cache: { key: 'missing' } }, { diagnostics: [null] }]) {
    expect(isStoredObservation({ ...sample, ...change })).toBe(false);
  }
  expect(isStoredObservation({ ...sample, source: 'none', eligible: false, httpStatus: 0, artifactId: null })).toBe(true);
});

it('treats a timestamp as fresh only inside the actual past review window', async () => {
  const { evidenceIsFresh } = await import('../engine/storedObservation');
  const now = Date.parse('2026-12-01T10:00:00.000Z');
  expect(evidenceIsFresh(new Date(now - 1000).toISOString(), 1000, now)).toBe(true);
  for (const value of ['invalid', '2026-11-31T10:00:00.000Z', new Date(now + 1).toISOString(), new Date(now - 1001).toISOString()]) {
    expect(evidenceIsFresh(value, 1000, now)).toBe(false);
  }
});

it('validates optional checkpoint provenance and model receipts when present', async () => {
  const { validCheckpointEnvelope } = await import('../engine/storedObservation');
  const observation = { observedAt: '2026-10-01T10:00:00.000Z', artifactId: digest('sample'), source: 'direct',
    httpStatus: 200, finalUrl: 'https://example.test/terms', notModified: false, eligible: true, reasons: [], diagnostics: [] };
  const entry = { oldArtifactId: digest('old'), observation };
  expect(validCheckpointEnvelope(entry)).toBe(true);
  for (const extra of [{ confirmation: {} }, { assessmentKey: 'not-a-digest' },
    { verification: { value: {}, receipt: { model: 'missing-fields' } } }]) {
    expect(validCheckpointEnvelope({ ...entry, ...extra })).toBe(false);
  }
});

it('accepts stored typed work for a legacy baseline and rejects inconsistent field domains', async () => {
  const { decodeTaskInput, parseTaskInput } = await import('../engine/taskInput');
  const input = { mode: 'observe', sourceUrl: 'https://example.test/terms', scopeHash: digest('scope'),
    profileHash: digest('profile'), contractHash: null, contract: null, forceFresh: true, baselineHash: '', origin: 'https://example.test' };
  expect(parseTaskInput(input)).toEqual(input);
  for (const change of [{ mode: 'other' }, { origin: 'https://other.example' }, { forceFresh: 'yes' },
    { contractHash: digest('unmatched') }, { scopeHash: '' }, { sourceUrl: 'missing' }]) {
    expect(decodeTaskInput(JSON.stringify({ ...input, ...change }))).toBeNull();
  }
});
