import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import Dashboard from '@/app/DashboardClient';
import { WORKSPACE_ONBOARDING_COMPLETED_KEY } from '@/lib/workspaceNavigation';
import { renderPage } from './render';

it('requires agreement, completes first-use setup and retains the chosen workspace locally', async () => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input), location.origin).pathname;
    if (path === '/api/companies') return Response.json([
      { id: 'one', name: 'Paper Mill', slug: 'paper-mill', logo: '', industry: 'Publishing', website: 'https://publisher.example', policies: [] },
    ]);
    if (path === '/api/source-suspensions') return Response.json({ sources: [], total: 0 });
    if (path === '/api/changes') return Response.json({ changes: [] });
    return Response.json({ error: 'Fixture has no published records for this source' }, { status: 404 });
  });
  try {
    renderPage(<Dashboard lang="en" setLang={() => {}} />);
    await expect.element(page.getByRole('heading', { name: 'Workspace access' })).toBeVisible();
    await page.getByRole('button', { name: 'Review use terms' }).click();
    const accept = page.getByRole('button', { name: 'Accept & Continue' });
    await expect.element(accept).toBeDisabled();
    await page.getByRole('checkbox').click();
    await accept.click();
    await expect.element(page.getByRole('heading', { name: 'Workspace configuration' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Use essential workspace' }).click();
    await expect.element(page.getByRole('heading', { name: 'Workspace configuration' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(WORKSPACE_ONBOARDING_COMPLETED_KEY) || '{}')).toEqual({ completed: true });
    expect(request.mock.calls.some(([url]) => String(url).includes('/api/companies'))).toBe(true);
  } finally {
    request.mockRestore();
  }
});
