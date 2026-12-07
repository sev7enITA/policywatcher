import { TERMS_STORAGE_KEY } from '@/lib/termsOfUse';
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

it('scopes the catalog by document type and shares the selected view with public filters', async () => {
  localStorage.setItem(TERMS_STORAGE_KEY, String(Date.now()));
  localStorage.setItem(WORKSPACE_ONBOARDING_COMPLETED_KEY, JSON.stringify({ completed: true }));
  localStorage.setItem('pw_workspace_profile', JSON.stringify({ intent: 'research', depth: 'forensic' }));
  const companies = ['Magnolia Press', 'River Maps'].map((name, index) => {
    const id = 'org-' + index;
    return { id, name, slug: id, industry: 'Publishing', website: 'https://' + id + '.example', logo: '',
      policies: [{ id: 'policy-' + index, companyId: id, name: name + ' policy', type: index ? 'terms' : 'privacy',
        url: 'https://' + id + '.example/policy', jurisdiction: 'EU', currentText: 'Published policy.', currentHash: 'published',
        dataStatus: 'Available', updatedAt: '2026-10-12T10:00:00Z', changes: [] }] };
  });
  const request = vi.spyOn(window, 'fetch').mockImplementation(async input => {
    const path = new URL(String(input), location.origin).pathname;
    if (path === '/api/companies') return Response.json(companies);
    if (path === '/api/source-suspensions') return Response.json({ sources: [], total: 0 });
    if (path === '/api/changes') return Response.json({ changes: [] });
    return Response.json({}, { status: 404 });
  });
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  try {
    renderPage(<Dashboard lang="en" setLang={() => undefined} />);
    const scope = page.getByRole('region', { name: 'Document types' });
    await scope.getByRole('button', { name: 'Privacy only' }).click();
    await expect.element(scope.getByRole('button', { name: 'Privacy only' })).toHaveAttribute('aria-pressed', 'true');
    const search = page.getByPlaceholder('Search company, policy or terms...');
    await search.fill('Magnolia');
    await page.getByRole('button', { name: 'Show advanced filters' }).click();
    const advanced = page.elementLocator(document.getElementById('dashboard-advanced-filters')!);
    await advanced.getByRole('button', { name: 'High', exact: true }).click();
    await advanced.getByRole('button', { name: '30d' }).click();
    await advanced.getByRole('combobox').selectOptions('name-asc');
    await page.getByRole('button', { name: 'Copy view', exact: true }).click();
    const shared = new URL(copy.mock.calls[0][0]);
    expect(shared.origin).toBe(location.origin);
    expect(shared.searchParams.get('documents')).toBe('privacy');
    expect(shared.searchParams.get('q')).toBe('Magnolia');
    expect(shared.searchParams.get('risk')).toBe('High');
    expect(shared.searchParams.get('range')).toBe('30d');
    expect(shared.searchParams.get('sort')).toBe('name-asc');
    await advanced.getByRole('button', { name: /Clear Filters/ }).click();
    await expect.element(search).toHaveValue('');
    await scope.getByRole('button', { name: 'All', exact: true }).click();
    await expect.element(scope.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(request.mock.calls.some(([input]) => new URL(String(input), location.origin).pathname === '/api/companies')).toBe(true);
  } finally { copy.mockRestore(); request.mockRestore(); }
});
