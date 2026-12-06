import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GET } from '@/app/llms.txt/route';

describe('public discovery links', () => {
  it('sends readers without a change selection to the evidence collections page', async () => {
    const response = await GET();
    const directory = await response.text();
    const entry = directory.match(/^- \[Evidence collections[^\]]*\]\(([^)]+)\)$/m);
    expect(entry).not.toBeNull();
    const destination = new URL(entry![1]);
    expect(destination.pathname).toBe('/collections');
    expect(destination.search).toBe('');
  });

  it('ships the English and Italian mobile privacy notice at the Play listing URL', async () => {
    const notice = await readFile(join(process.cwd(), 'public/mobile/privacy.html'), 'utf8');
    for (const language of ['en', 'it']) {
      expect(notice).toMatch(new RegExp(`<article[^>]*lang="${language}"`));
    }
  });
});
