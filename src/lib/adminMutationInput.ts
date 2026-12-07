import { NextResponse } from 'next/server';
import { readBoundedJsonObject } from './requestBody';

/** Admin forms carry small metadata except the explicitly bounded backup verifier. */
export async function readAdminFields(request: Request, allowed: readonly string[], maxBytes = 32 * 1024) {
  const parsed = await readBoundedJsonObject(request, maxBytes);
  if (!parsed.ok) {
    return { ok: false as const, response: NextResponse.json({ error: parsed.reason }, {
      status: parsed.reason === 'body_too_large' ? 413 : 400,
    }) };
  }
  if (Object.keys(parsed.value).some(key => !allowed.includes(key))) {
    return { ok: false as const, response: NextResponse.json({ error: 'Unexpected field.' }, { status: 400 }) };
  }
  return parsed;
}
