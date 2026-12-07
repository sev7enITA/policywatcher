import { load } from 'cheerio';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  sendMonthlyDigest, sendPolicyChangeAlert, sendPolicyInquiryAdminAlert,
  sendSourceSuspensionAdminAlert, sendSubscriptionConfirmationRequest, sendWeeklyDigest,
} from '../mailer';

type Message = { to: string; from: string; subject: string; html: string; messageId?: string };
const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn<(message: Message) => Promise<void>>() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }));
const reader = 'reader@example.test';
const operator = 'operator@example.test';
const origin = 'https://catalog.example';
const change = { companyName: 'North & South', policyName: 'Privacy policy', overallRisk: 'High', overallScore: 8,
  summaryEn: 'Retention period updated', region: 'EU', industry: 'Publishing' };

beforeEach(() => {
  for (const [key, value] of Object.entries({ APP_URL: origin, SMTP_HOST: 'mail.example.test', SMTP_PORT: '465',
    SMTP_USER: 'mailer@example.test', SMTP_PASS: randomUUID(), ADMIN_ALERT_EMAIL: operator })) vi.stubEnv(key, value);
  sendMail.mockReset().mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
function message() {
  const item = sendMail.mock.lastCall?.[0];
  expect(item).toBeDefined();
  return { ...item!, body: load(item!.html) };
}

it('addresses confirmation to the subscriber and puts the redemption token in the URL fragment', async () => {
  const token = randomUUID();
  expect(await sendSubscriptionConfirmationRequest(reader, 'A & B', 'EU', 'Publishing', 'weekly', token)).toBe(true);
  const { to, body } = message();
  expect(to).toBe(reader);
  const link = new URL(body('a[href*="confirm-subscription"]').first().attr('href')!);
  expect(link.origin).toBe(origin);
  expect(link.search).toBe('');
  expect(new URLSearchParams(link.hash.slice(1)).get('token')).toBe(token);
  expect(new URLSearchParams(link.hash.slice(1)).get('email')).toBe(reader);
  expect(body('a[href*="unsubscribe"]').attr('href')).toBe(origin + '/unsubscribe');
});

it.each([['weekly', sendWeeklyDigest], ['monthly', sendMonthlyDigest]] as const)(
  'renders the %s digest and its subscriber-specific preferences', async (_label, send) => {
    const token = randomUUID();
    expect(await send(reader, 'A & B', [change], token)).toBe(true);
    const { to, body } = message();
    expect(to).toBe(reader);
    expect(body.text()).toContain('North & South');
    expect(body.text()).toContain('A & B');
    const link = new URL(body('a[href*="unsubscribe"]').first().attr('href')!);
    expect(link.searchParams.get('token')).toBe(token);
    expect(link.searchParams.get('email')).toBe(reader);
  });

it('preserves the message identifier on a change alert and returns delivery failures to its caller', async () => {
  const id = randomUUID() + '@example.test';
  expect(await sendPolicyChangeAlert(reader, undefined, [], undefined, id)).toBe(false);
  expect(sendMail).not.toHaveBeenCalled();
  expect(await sendPolicyChangeAlert(reader, undefined, [change], undefined, id)).toBe(true);
  expect(message().messageId).toBe(id);
  expect(message().body.text()).toContain(change.policyName);
  expect(message().body.text()).toContain(change.companyName);
  sendMail.mockRejectedValueOnce(new Error('fixture delivery unavailable'));
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await sendPolicyChangeAlert(reader, undefined, [change])).toBe(false);
  expect(JSON.stringify(logged.mock.calls)).not.toContain(reader);
});

it('links internal notices to the matching review queues without adding a subscriber action', async () => {
  const alert = { companyName: change.companyName, policyName: change.policyName, jurisdiction: 'EU', status: 'Needs Review',
    source: 'manual', httpStatus: 503, officialUrl: origin + '/privacy', checkedAt: '2026-12-01T10:00:00Z' };
  expect(await sendSourceSuspensionAdminAlert([alert, alert], 'manual')).toBe(true);
  expect(message().to).toBe(operator);
  expect(message().body('a[href$="/admin/dataset-quality"]')).toHaveLength(1);
  expect(await sendPolicyInquiryAdminAlert({ reference: 'inquiry-7', companyHint: change.companyName, policyTypes: ['privacy'],
    kind: 'unknown_company', normalizedDomain: 'example.test', noticeDate: alert.checkedAt })).toBe(true);
  const { body, subject, to } = message();
  expect(to).toBe(operator);
  expect(subject).toContain('inquiry-7');
  expect(body('a[href$="/admin/inquiries"]')).toHaveLength(1);
  expect(body('a[href*="unsubscribe"]')).toHaveLength(0);
});
