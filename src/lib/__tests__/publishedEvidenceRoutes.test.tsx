import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import Collections from '@/app/collections/page';
import { buildEvidencePacket } from '@/lib/evidencePacket';
import { getPublicEvidencePacket, listPublicEvidencePacketSummaries } from '@/lib/evidencePacketData';
import { makeInput } from './fixtures/evidencePacketInput';

vi.mock('@/lib/evidencePacketData', () => ({ getPublicEvidencePacket: vi.fn(), listPublicEvidencePacketSummaries: vi.fn() }));
afterEach(() => vi.resetAllMocks());

it('resolves an older packet outside the recent register and flags a partially unavailable exact collection', async () => {
  const input = makeInput();
  const packet = buildEvidencePacket(input);
  vi.mocked(listPublicEvidencePacketSummaries).mockResolvedValue([]);
  vi.mocked(getPublicEvidencePacket).mockImplementation(async id => id === packet.changeId ? packet : null);
  const render = async (changes: string) => load(renderToStaticMarkup(await Collections({ searchParams: Promise.resolve({ changes }) })));
  const single = await render(packet.changeId);
  expect(single('a[href="/change/' + packet.changeId + '"]').text()).toContain('Original change');
  const partial = await render([packet.changeId, input.previousChange.id].join(','));
  expect(partial('main').text()).toContain('1 shared ID did not resolve to a currently available public record. None were loaded');
  expect(getPublicEvidencePacket).toHaveBeenCalledWith(input.previousChange.id);
});
