import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import ShareComparison from '@/app/briefing/ShareComparison';
import BriefingPage from '@/app/briefing/page';
import { BRIEFING_STORAGE_KEY } from '../../shared/policyBriefing';
import { publicCitizenFeed } from './fixtures';
import { renderPage } from './render';

it.each([
  { lang: 'en', summary: 'Shorter retention period.', review: 'Review status', save: 'Save plan on this device', saved: 'Plan saved on this device.' },
  { lang: 'it', summary: 'Periodo di conservazione ridotto.', review: 'Stato revisione', save: 'Salva il piano sul dispositivo', saved: 'Piano salvato su questo dispositivo.' },
])('shows the publication in $lang and persists the review only on explicit save', async ({ lang, summary, review, save, saved }) => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json(publicCitizenFeed()));
  try {
    renderPage(await BriefingPage({ searchParams: Promise.resolve({ lang }) }));
    await expect.element(page.getByText(summary, { exact: true })).toBeVisible();
    await page.getByLabelText(review).selectOptions('reviewed');
    expect(localStorage.getItem(BRIEFING_STORAGE_KEY)).toBeNull();
    await page.getByRole('button', { name: save }).click();
    await expect.element(page.getByText(saved, { exact: true })).toBeVisible();
    const stored = JSON.parse(localStorage.getItem(BRIEFING_STORAGE_KEY) || '{}');
    expect(stored.reviews).toMatchObject([{ changeId: 'change-1', status: 'reviewed' }]);
    expect(JSON.stringify(stored)).not.toContain(summary);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    request.mockRestore();
  }
});

it('includes local roles and reminder dates in exported files only after the reader opts in', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json(publicCitizenFeed()));
  const files: Blob[] = [];
  const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(value => { files.push(value as Blob); return 'blob:local-brief'; });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  try {
    renderPage(await BriefingPage({ searchParams: Promise.resolve({ lang: 'en' }) }));
    const role = 'Local archives reviewer';
    await page.getByLabelText('Responsible role (optional)').fill(role);
    await page.getByLabelText('Review date (optional)').fill('2026-12-20');
    const json = page.getByRole('button', { name: 'Download briefing .json' });
    const calendar = page.getByRole('button', { name: 'Download reminders .ics' });
    await expect.element(calendar).toBeDisabled();
    await json.click();
    const publicText = await files[0].text();
    expect(JSON.parse(publicText).localReviewsIncluded).toBe(false);
    expect(publicText).not.toContain(role);
    await page.getByRole('checkbox', { name: /Include local roles/ }).click();
    await json.click();
    const privateText = await files[1].text();
    expect(JSON.parse(privateText).localReviewsIncluded).toBe(true);
    expect(privateText).toContain(role);
    await calendar.click();
    const appointment = await files[2].text();
    expect(appointment).toContain('BEGIN:VCALENDAR');
    expect(appointment).toContain('DTSTART;VALUE=DATE:20261220');
    expect(request).toHaveBeenCalledOnce();
  } finally { request.mockRestore(); create.mockRestore(); click.mockRestore(); }
});

it('shares a public comparison without its local note unless the reader opts in', async () => {
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const path = '/briefing/comparison/notice-public-1';
  const review = 'Internal reviewer choice.';
  try {
    renderPage(<ShareComparison path={path} lang="en" review={review} />);
    await page.getByText('Share comparison', { exact: true }).click();
    await page.getByRole('button', { name: 'Copy link', exact: true }).click();
    expect(write.mock.calls[0][0]).toBe(location.origin + path);
    await page.getByRole('checkbox').click();
    write.mockRejectedValueOnce(new Error('Clipboard unavailable'));
    await page.getByRole('button', { name: 'Copy link and note' }).click();
    await expect.element(page.getByRole('textbox')).toHaveValue(location.origin + path + '\n' + review);
  } finally { write.mockRestore(); }
});
