import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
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
