/** Common Crawl publishes each collection's identifier and its canonical CDX endpoint. */
export function collectionEndpoint(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('id' in value) || !('cdx-api' in value)) return null;
  if (typeof value.id !== 'string' || !/^CC-MAIN-[A-Za-z0-9-]{1,60}$/.test(value.id)) return null;
  const endpoint = 'https://index.commoncrawl.org/' + value.id + '-index';
  return value['cdx-api'] === endpoint ? endpoint : null;
}

function readOffset(value: unknown): number | null {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d{1,16}$/.test(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

export function readArchiveRecord(value: unknown, maxBytes: number) {
  if (!value || typeof value !== 'object') return null;
  const { url, filename, length, offset, timestamp } = value as Record<string, unknown>;
  if (typeof filename !== 'string' || filename.length > 1024 || !filename.endsWith('.warc.gz')
      || !filename.split('/').every(part => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..')) return null;
  if (typeof url !== 'string' || url.length > 4096) return null;
  try {
    const source = new URL(url);
    if (!['http:', 'https:'].includes(source.protocol) || source.username || source.password) return null;
  } catch { return null; }
  if (timestamp !== undefined && (typeof timestamp !== 'string' || !/^\d{14}$/.test(timestamp))) return null;
  const start = readOffset(offset);
  const bytes = readOffset(length);
  if (start === null || bytes === null || bytes < 1 || bytes > maxBytes || !Number.isSafeInteger(start + bytes - 1)) return null;
  return { url, filename, offset: start, length: bytes, timestamp };
}
