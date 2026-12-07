'use strict';

const API_URL = 'https://policywatcher.online/api/policy-inquiries';
const ALLOWED_KEYS = new Set([
  'companyName', 'senderDomain', 'sourceUrl', 'noticeDate', 'effectiveDate',
  'policyTypes', 'lang', 'honeypot'
]);
const ALLOWED_TYPES = new Set(['privacy', 'terms', 'cookies', 'ai', 'acceptable-use']);

function optionalText(value, max) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max) throw new Error('INVALID_PAYLOAD');
  return value.trim();
}

function dateField(value) {
  const text = optionalText(value, 10);
  if (!text) return '';
  const millis = Date.parse(text);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(millis)
    || new Date(millis).toISOString().slice(0, 10) !== text) throw new Error('INVALID_PAYLOAD');
  return text;
}

function sanitizePayload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_PAYLOAD');
  if (Object.keys(input).some((key) => !ALLOWED_KEYS.has(key))) throw new Error('INVALID_PAYLOAD');
  const companyName = optionalText(input.companyName, 160);
  const senderDomain = optionalText(input.senderDomain, 253);
  const sourceUrl = optionalText(input.sourceUrl, 2000);
  if (!companyName && !senderDomain && !sourceUrl) throw new Error('INVALID_PAYLOAD');
  if (senderDomain && (!senderDomain.includes('.') || !senderDomain.split('.').every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) throw new Error('INVALID_PAYLOAD');
  if (sourceUrl) {
    const url = new URL(sourceUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('INVALID_PAYLOAD');
  }
  const policyTypes = input.policyTypes === undefined ? [] : input.policyTypes;
  if (!Array.isArray(policyTypes) || policyTypes.length > 32 || !policyTypes.every(type => ALLOWED_TYPES.has(type))) throw new Error('INVALID_PAYLOAD');
  if (input.lang !== undefined && !['en', 'it'].includes(input.lang)) throw new Error('INVALID_PAYLOAD');
  if (input.honeypot !== undefined && input.honeypot !== '') throw new Error('INVALID_PAYLOAD');
  return { companyName, senderDomain, sourceUrl, noticeDate: dateField(input.noticeDate),
    effectiveDate: dateField(input.effectiveDate), policyTypes: [...new Set(policyTypes)], lang: input.lang || 'it', honeypot: '' };
}

async function postInquiry(input) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const payload = sanitizePayload(input);
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal
    });
    let responsePayload = null;
    try { responsePayload = await response.json(); } catch { responsePayload = null; }
    return { ok: response.ok, status: response.status, payload: responsePayload };
  } catch {
    return { ok: false, status: 0, payload: null, networkError: true };
  } finally { clearTimeout(timeout); }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'POLICYWATCHER_QUERY') return false;
  if (Object.keys(message).length !== 2 || !Object.hasOwn(message, 'payload')) {
    sendResponse({ ok: false, status: 400, payload: null });
    return false;
  }
  postInquiry(message.payload).then(sendResponse, () => sendResponse({ ok: false, status: 0, payload: null, networkError: true }));
  return true;
});
