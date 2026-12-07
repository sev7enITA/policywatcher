import { parseAuditLogLimit } from '@/lib/queryFields';
/**
 * Admin Access Log API
 *
 * GET /api/admin/access-logs
 *
 * Returns authentication and session events for audit/debug purposes.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/adminAuth';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const limit = parseAuditLogLimit(searchParams);
  if (limit === null) return NextResponse.json({ error: 'Invalid log limit.' }, { status: 400 });

  try {
    const logs = await db.adminAccessLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        event: true,
        username: true,
        actorRole: true,
        ipAddress: true,
        userAgent: true,
        path: true,
        method: true,
        detail: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      role: session.role,
      generatedAt: new Date().toISOString(),
      count: logs.length,
      logs: logs.map((log) => ({
        ...log,
        createdAt: log.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('[Admin Access Log] Error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
