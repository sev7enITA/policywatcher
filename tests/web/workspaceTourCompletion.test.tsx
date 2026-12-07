import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import HowToModal from '@/components/HowToModal';
import { renderPage } from './render';

afterEach(() => { sessionStorage.removeItem('policywatcher_onboarding_session_seen'); });

it('keeps focus in the tour, supports keyboard progress and remembers a completed tour', async () => {
  const close = vi.fn();
  renderPage(<HowToModal lang="en" onClose={close} />);
  const dialog = page.getByRole('dialog');
  const first = dialog.getByRole('button').first();
  await expect.element(first).toHaveFocus();
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  await expect.element(dialog.getByRole('button', { name: 'Next', exact: true })).toHaveFocus();
  await userEvent.keyboard('{Tab}');
  await expect.element(first).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}');
  await expect.element(dialog.getByRole('heading', { name: 'Interface density' })).toBeVisible();
  await userEvent.keyboard('{ArrowLeft}');
  await expect.element(dialog.getByRole('heading', { name: 'Dashboard sections' })).toBeVisible();
  await dialog.getByRole('checkbox').click();
  expect(localStorage.getItem('policywatcher_onboarding_skip_permanently')).toBe('true');
  await dialog.getByRole('button', { name: /^Step \d+:/ }).last().click();
  await dialog.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => close.mock.calls).toHaveLength(1);
  expect(sessionStorage.getItem('policywatcher_onboarding_session_seen')).toBe('true');
});
