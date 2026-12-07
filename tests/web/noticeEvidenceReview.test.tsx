import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import WhatChangedClient from '@/app/what-changed/WhatChangedClient';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('decodes an email locally, requires a human choice on an ambiguous match and separates related evidence', async () => {
  const company = { name: 'Atlas Publisher' };
  const policy = { id: 'local-policy', name: 'Atlas privacy notice', type: 'privacy', url: 'https://atlas.example/privacy' };
  const change = { id: 'local-comparison', createdAt: '2026-03-01T10:00:00Z', overallRisk: 'Medium', overallScore: 4, tldrEn: 'New retention schedule.',
    tldrIt: null, aiSummaryEn: '', aiSummaryIt: '', keyPointsJson: JSON.stringify([{ textEn: 'Retention is now stated.' }]), policy };
  const fetch = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ state: 'ambiguous', candidates: [{ id: 'atlas', slug: 'atlas', ...company }] }))
    .mockResolvedValueOnce(Response.json({ state: 'matched', relationship: 'direct_policy_source', company,
      notificationClues: { noticeDate: null, effectiveDate: null, policyTypes: ['privacy'] }, portfolio: { totalMonitoredSources: 2, policyTypesReviewed: ['privacy', 'terms'],
        startingPolicyTypes: ['privacy'], startingEvidenceCount: 1, otherEvidenceCount: 1 }, startingEvidence: [change],
      otherEvidence: [{ ...change, id: 'related', policy: { ...policy, name: 'Atlas terms', type: 'terms', url: 'https://atlas.example/terms' }, tldrEn: 'Separate terms update.' }], changes: [change] }));
  renderPage(<WhatChangedClient />);
  await page.getByText('Upload an .eml file or read text limitations').click();
  const input = page.getByLabelText('Choose .eml file');
  await input.upload(new File([], 'empty.eml', { type: 'message/rfc822' }));
  await expect.element(page.getByText('The .eml file must be between 1 byte and 256 KB.')).toBeVisible();
  const mail = 'From: Atlas <notice@atlas.example>\r\nTo: private-reader@example.test\r\nSubject: Privacy policy update\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nPrivate case reference 395113. Review the revised policy at https://atlas.example/privacy';
  await input.upload(new File([mail], 'notice.eml', { type: 'message/rfc822' }));
  await expect.element(page.getByText('Email read locally:', { exact: true })).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Check what changed' }).click();
  await expect.element(page.getByRole('heading', { name: 'Which company did you mean?' })).toBeVisible();
  await page.getByRole('button', { name: /Atlas Publisher/ }).click();
  await expect.element(page.getByText('New retention schedule.', { exact: true })).toBeVisible();
  await expect.element(page.getByText('Separate terms update.')).toBeVisible();
  expect(document.querySelector('a[href="/change/local-comparison?lang=en"]')).toBeTruthy();
  for (const [url, opts] of fetch.mock.calls) {
    expect(url).toBe('/api/policy-inquiries');
    const body = String(opts?.body);
    expect(body).not.toContain('private-reader');
    expect(body).not.toContain('395113');
  }
  expect(JSON.parse(String(fetch.mock.calls[1][1]?.body)).companyName).toBe(company.name);
});
