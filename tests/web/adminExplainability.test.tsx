import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import ExplainabilityPage from '@/app/admin/explainability/page';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('loads aggregate model telemetry when the operator opens the AI section and closes it again', async () => {
  const source = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({
    windowDays: 30, attempts: 4, traces: 3, successRate: 75, fallbackRate: 25, structuredOutputFailureRate: 0,
    models: [{ modelId: 'local-assessment', attempts: 4, successRate: 75, structuredOutputFailures: 0, averageDurationMs: 125 }],
    privacyBoundary: 'Aggregate fixture without prompts.',
  }));
  renderPage(<ExplainabilityPage />);
  const section = page.getByRole('button', { name: 'AI Analysis Engine' });
  await expect.element(section).toBeVisible();
  expect(source).not.toHaveBeenCalled();
  await section.click();
  await expect.element(page.getByText(/4 attempts across 3 traces/)).toHaveTextContent('fallback 25.0%');
  const model = page.getByRole('row').filter({ hasText: 'local-assessment' });
  await expect.element(model.getByRole('cell', { name: '125 ms' })).toBeVisible();
  expect(source).toHaveBeenCalledExactlyOnceWith('/api/admin/ai-telemetry', expect.objectContaining({ cache: 'no-store' }));
  await section.click();
  await expect.element(model).not.toBeInTheDocument();
});

it('reports unavailable telemetry and differentiates a subsequent empty measurement window', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ boundary: 'Window could not be read.' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ windowDays: 30, attempts: 0, traces: 0, successRate: null, fallbackRate: null,
      structuredOutputFailureRate: null, models: [], privacyBoundary: 'Aggregate fixture.' }));
  renderPage(<ExplainabilityPage />);
  const section = page.getByRole('button', { name: 'AI Analysis Engine' });
  await section.click();
  await expect.element(page.getByText('Telemetry unavailable. Window could not be read.')).toBeVisible();
  await section.click();
  await section.click();
  await expect.element(page.getByText(/no invocation has been recorded/)).toBeVisible();
  await expect.element(page.getByText(/0 attempts across 0 traces/)).toHaveTextContent('Success Baseline pending');
});
