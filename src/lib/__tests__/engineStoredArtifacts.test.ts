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
