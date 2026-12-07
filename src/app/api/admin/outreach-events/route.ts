import { readBoundedJsonObject } from '@/lib/requestBody';
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { parseOutreachOperationPayload } from '@/lib/editorialCampaigns';
import { ensurePressMetricStorage, nextPressMetricEventDate } from '@/lib/pressMetricStorage';
import { rateLimit } from '@/lib/rateLimit';

const MAX_BODY_BYTES = 256;

function noStoreJson(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function POST(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid) return noStoreJson({ error: 'Unauthorized' }, 401);
  if (session.role !== 'admin') return noStoreJson({ error: 'Admin access required' }, 403);

  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') return noStoreJson({ error: 'Expected application/json.' }, 415);
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) return noStoreJson({ error: 'Payload too large.' }, 413);

  const limited = rateLimit(request, { intervalMs: 60_000, max: 60, name: 'admin-outreach-events', logClientIp: false });
  if (limited) {
    limited.headers.set('Cache-Control', 'no-store, max-age=0');
    return limited;
  }

  const parsed = await readBoundedJsonObject(request, MAX_BODY_BYTES);
  if (!parsed.ok) return noStoreJson({ error: parsed.reason }, parsed.reason === 'body_too_large' ? 413 : 400);
  const payload = parseOutreachOperationPayload(parsed.value);
  if (!payload) return noStoreJson({ error: 'Invalid outreach operation payload.' }, 400);

  try {
    await ensurePressMetricStorage();
    await db.pressMetricEvent.create({
      data: { ...payload, createdAt: nextPressMetricEventDate() },
    });
  } catch {
    console.error('[Admin Outreach] Aggregate event write failed.');
    return noStoreJson({ error: 'Event storage unavailable.' }, 503);
  }

  return noStoreJson({ accepted: true }, 202);
}
