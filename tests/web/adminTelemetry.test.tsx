import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { AdminDashboardTelemetryClient } from '@/app/admin/AdminDashboardTelemetryClient';
import { OperationalActionCenter } from '@/app/admin/OperationalActionCenter';
import { DashboardMeasurement } from '@/app/admin/DashboardMeasurement';
import { buildUnavailableAdminActionCenter } from '@/lib/adminActionCenter';
import { aggregateAdminDashboardTelemetry, type AdminDashboardTelemetryRow } from '@/lib/adminDashboardTelemetry';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
const actionCenter = buildUnavailableAdminActionCenter(date);

function DashboardNavigation() {
  const [path, setPath] = useState('/admin');
  return <PathnameContext.Provider value={path}>
    <AdminDashboardTelemetryClient />
    {path === '/admin' ? <div onClick={event => {
      const anchor = (event.target as Element).closest('a');
      if (anchor) { event.preventDefault(); setPath(anchor.pathname); }
    }}><OperationalActionCenter result={actionCenter} role="admin" /></div> : <h1>Destination reached</h1>}
  </PathnameContext.Provider>;
}

afterEach(async () => { vi.restoreAllMocks(); sessionStorage.clear(); await page.viewport(1280, 900); });

it('records mobile priority distance, the first action and a retried canonical route arrival for the same visit', async () => {
  await page.viewport(390, 844);
  const events: Array<Record<string, unknown>> = [];
  let arrivals = 0;
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    expect(url).toBe('/api/admin/dashboard-telemetry');
    const event = JSON.parse(String(opts?.body));
    events.push(event);
    if (event.eventType === 'canonical-route-arrival' && ++arrivals === 1) return Response.json({}, { status: 409 });
    return Response.json({ accepted: true });
  });
  renderPage(<DashboardNavigation />);
  await expect.poll(() => events.map(event => event.eventType)).toEqual(['mobile-priority-distance']);
  await page.getByRole('link', { name: 'Open Database Readiness' }).click();
  await expect.element(page.getByRole('heading', { name: 'Destination reached' })).toBeVisible();
  await expect.poll(() => events.map(event => event.eventType)).toEqual(['mobile-priority-distance', 'first-action-elapsed', 'action-center-cta-attempt', 'canonical-route-arrival', 'canonical-route-arrival']);
  const visitId = events[0].visitId;
  expect(typeof visitId).toBe('string');
  expect(events.every(event => event.visitId === visitId && event.viewportClass === 'mobile')).toBe(true);
  expect(events[2]).toMatchObject({ destination: '/admin/database', priorityId: 'database-metrics-unavailable' });
  await expect.poll(() => sessionStorage.getItem('pw.adminDashboard.pendingRoute')).toBeNull();
});

it('keeps state counts visible when event observations are down and only displays measured averages after refresh', async () => {
  const rows: AdminDashboardTelemetryRow[] = Array.from({ length: 10 }, (_, index) => ({
    eventType: 'first-action-elapsed', visitId: 'visit' + index, numericValue: 1500, viewportClass: 'desktop',
    priorityId: null, destination: null, createdAt: date,
  }));
  const measured = aggregateAdminDashboardTelemetry(rows, date);
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 503 })).mockResolvedValueOnce(Response.json({ telemetry: measured }));
  renderPage(<DashboardMeasurement actionCenter={actionCenter} />);
  await expect.element(page.getByRole('status')).toHaveTextContent('Dashboard measurement is unavailable.');
  await expect.element(page.getByText('C 1 · H 0 · M 0 · U 0')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh evidence' }).click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Dashboard measurement refreshed.');
  await expect.element(page.getByText('1.5 s average')).toBeVisible();
  await expect.element(page.getByRole('region', { name: 'Dashboard measurement' })).toHaveFocus();
});
