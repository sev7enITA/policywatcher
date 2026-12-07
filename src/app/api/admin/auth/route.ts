import { hasExactKeys } from '@/lib/objectKeys';
/**
 * Admin Authentication API
 *
 * POST /api/admin/auth - Login with username/password, returns session cookie.
 * DELETE /api/admin/auth - Logout, clears session cookie.
 *
 * Security:
 *  - Rate limited: 5 attempts per minute per IP (brute force protection)
 *  - Constant-time password comparison (timing attack prevention)
 *  - Intentional delay on failed login (enumeration prevention)
 *  - HTTP-only signed cookie (XSS prevention)
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  getSession,
  hasSessionSigningSecret,
  validateCredentials,
  setSessionCookie,
  clearSessionCookie,
} from '@/lib/adminAuth';
import { rateLimit } from '@/lib/rateLimit';
import { readBoundedJsonObject } from '@/lib/requestBody';
import { AdminAccessEvent, recordAdminAccess } from '@/lib/adminAccessLog';

function trackAccess(input: {
  event: AdminAccessEvent;
  request: NextRequest;
  username?: string;
  actorRole?: string;
  detail?: string;
}) {
  void recordAdminAccess(input);
}

/**
 * Verifies an existing admin session without depending on database health.
 *
 * The admin shell must remain reachable when a database metric or an optional
 * telemetry table is temporarily unavailable; individual pages can then show
 * their own scoped diagnostics instead of trapping the operator at login.
 */
export async function GET(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.json({ valid: true, role: session.role });
}

/**
 * Authenticates admin/auditor credentials and sets a signed session cookie.
 * Rate limited to 5 attempts per minute to prevent brute force attacks.
 */
export async function POST(request: NextRequest) {
  // Strict rate limit on login: 5 attempts per minute per IP
  const limited = rateLimit(request, { intervalMs: 60_000, max: 5, name: 'admin-login' });
  if (limited) return limited;

  try {
    const parsed = await readBoundedJsonObject(request, 32 * 1024);
    if (!parsed.ok) {
      const status = parsed.reason === 'body_too_large' ? 413 : 400;
      return NextResponse.json({ error: 'Invalid login request.' }, { status });
    }
    if (!hasExactKeys(parsed.value, ['username', 'password'])) {
      return NextResponse.json({ error: 'Invalid login request.' }, { status: 400 });
    }
    const { username, password } = parsed.value;
    if (typeof username !== 'string' || typeof password !== 'string' ||
        !username.trim() || !password) {
      trackAccess({
        event: 'login_failed',
        request,
        username: typeof username === 'string' ? username : undefined,
        detail: 'missing_username_or_password',
      });
      return NextResponse.json(
        { error: 'Username and password are required.' },
        { status: 400 }
      );
    }

    const role = await validateCredentials(username, password);
    if (!role) {
      // Intentional delay on failed login to slow down brute force attempts
      await new Promise(resolve => setTimeout(resolve, 1000));
      // The durable access log records the bounded username. Keep console logs
      // free of attacker-controlled fields so CR/LF cannot forge log entries.
      console.warn('[Admin Auth] Failed login attempt.');
      trackAccess({
        event: 'login_failed',
        request,
        username,
        detail: 'invalid_credentials',
      });
      return NextResponse.json(
        { error: 'Invalid credentials.' },
        { status: 401 }
      );
    }

    if (!hasSessionSigningSecret()) {
      trackAccess({
        event: 'config_error',
        request,
        username,
        actorRole: role,
        detail: 'admin_session_configuration_missing',
      });
      return NextResponse.json(
        { error: 'Admin session signing is not configured. Set the dedicated signing secret and revocation version, then redeploy.' },
        { status: 503 }
      );
    }

    console.log('[Admin Auth] Successful login.');
    trackAccess({
      event: 'login_success',
      request,
      username,
      actorRole: role,
    });
    const response = NextResponse.json({ success: true, role });
    return setSessionCookie(response, role);
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 }
    );
  }
}

/**
 * Clears the admin session cookie (logout).
 */
export async function DELETE(request: NextRequest) {
  trackAccess({
    event: 'logout',
    request,
    detail: 'logout_requested',
  });
  const response = NextResponse.json({ success: true });
  return clearSessionCookie(response);
}
