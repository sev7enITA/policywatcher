import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import WhatChangedPage from '@/app/what-changed/page';
import SubscribeModal from '@/components/SubscribeModal';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('shows subscription unavailability and then acknowledges a retried weekly subscription request', async () => {
  const request = vi.spyOn(window, 'fetch')
    .mockResolvedValueOnce(Response.json({ code: 'EMAIL_UNAVAILABLE' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  renderPage(<SubscribeModal lang="en" isOpen onClose={() => {}} />);
  await page.getByPlaceholder('your@email.com').fill('reader@example.test');
  await page.getByRole('radio', { name: 'Weekly Digest' }).click();
  const subscribe = page.getByRole('button', { name: 'Subscribe', exact: true });
  await subscribe.click();
  await expect.element(page.getByText('Email subscriptions are temporarily unavailable. Please try again later.')).toBeVisible();
  await subscribe.click();
  await expect.element(page.getByText('Request received', { exact: true })).toBeVisible();
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/subscribers', '/api/subscribers']);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject({ email: 'reader@example.test', frequency: 'WEEKLY' });
});

it('reports when an inquiry cannot be registered and sends only projected notice clues', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({
    code: 'POLICY_INQUIRY_STORAGE_UNAVAILABLE', error: 'Offline fixture',
  }, { status: 503 }));
  renderPage(await WhatChangedPage({ searchParams: Promise.resolve({ lang: 'en' }) }));
  const textarea = page.getByLabelText('Email or notification text');
  await textarea.fill('From: Magnolia Press <notice@magnolia.example>\nSubject: Privacy policy update\nPrivate note: customer reference 1234567. Read https://magnolia.example/privacy');
  await page.getByRole('button', { name: 'Check what changed' }).click();
  await expect.element(page.getByRole('heading', { name: 'Request not registered' })).toBeVisible();
  expect(request.mock.calls[0][0]).toBe('/api/policy-inquiries');
  const body = String(request.mock.calls[0][1]?.body);
  expect(JSON.parse(body)).toMatchObject({ senderDomain: 'magnolia.example', sourceUrl: 'https://magnolia.example/privacy', policyTypes: ['privacy'] });
  expect(body).not.toContain('customer reference');
  expect(body).not.toContain('1234567');
});
