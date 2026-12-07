import { newestTimestampedRecord } from '@/lib/datasetQuality';
/**
 * Admin Companies Management API
 *
 * GET    /api/admin/companies - List all companies with policy counts
 * POST   /api/admin/companies - Create a new company (admin only)
 * DELETE /api/admin/companies?id=<uuid> - Delete a company (admin only, cascade)
 */

import { after, NextRequest, NextResponse } from 'next/server';
import { readAdminFields } from '@/lib/adminMutationInput';
import { getSession } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { readBoundedJsonObject } from '@/lib/requestBody';
import {
  createCompanyAndStartDiscovery, parseCompanyCreation,
} from '@/lib/companyOnboardingService';
import { deleteCanonicalEntityForLegacyCompany } from '@/lib/documentEvidenceSync';

export async function GET(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const companies = await db.company.findMany({
      include: {
        policies: {
          select: {
            id: true,
            name: true,
            type: true,
            url: true,
            retrievalUrl: true,
            sourceMigrationPending: true,
            sourceMigrationRequestedAt: true,
            jurisdiction: true,
            currentHash: true,
            dataStatus: true,
            checkLogs: { select: { status: true, checkedAt: true, reason: true } },
            ingestionMethod: true,
            lastCheckDate: true,
            lastSuccessfulCheckDate: true,
            updatedAt: true,
            snapshots: {
              where: { publicEvidence: true },
              take: 1,
              select: { id: true },
            },
            _count: { select: { changes: true, snapshots: true } },
          },
        },
        _count: { select: { policies: true } },
      },
      orderBy: { name: 'asc' },
    });

    return NextResponse.json({ companies: companies.map(company => ({ ...company, policies: company.policies.map(({ checkLogs, ...policy }) => ({ ...policy, latestCheck: newestTimestampedRecord(checkLogs) || null })) })), role: session.role });
  } catch (error) {
    console.error('[Admin Companies] GET error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  try {
    const parsed = await readBoundedJsonObject(request, 32 * 1024);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.reason }, { status: parsed.reason === 'body_too_large' ? 413 : 400 });
    }
    const input = parseCompanyCreation(parsed.value);
    if (!input) return NextResponse.json({ error: 'Invalid company fields.' }, { status: 400 });

    const result = await createCompanyAndStartDiscovery(
      input,
      (task) => after(task)
    );
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'INVALID_WEBSITE') {
      return NextResponse.json({ error: 'website must be a valid http(s) URL.' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'COMPANY_EXISTS') {
      return NextResponse.json({ error: 'A company with this name or slug already exists.' }, { status: 409 });
    }
    console.error('[Admin Companies] POST error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (!id?.trim() || id.length > 128 || url.searchParams.getAll('id').length !== 1) {
    return NextResponse.json({ error: 'id query param required' }, { status: 400 });
  }

  try {
    const input = await readAdminFields(request, ['confirmName', 'confirmToken']);
    if (!input.ok) return input.response;
    const confirmation = input.value;
    if (typeof confirmation.confirmName !== 'string' || typeof confirmation.confirmToken !== 'string') {
      return NextResponse.json({ error: 'Destructive confirmation required.' }, { status: 409 });
    }
    const company = await db.company.findUnique({ where: { id } });
    if (!company) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    }

    if (
      confirmation.confirmName !== company.name ||
      confirmation.confirmToken !== 'DELETE_COMPANY'
    ) {
      return NextResponse.json(
        {
          error:
            'Destructive confirmation required. Provide confirmName equal to the company name and confirmToken=DELETE_COMPANY.',
        },
        { status: 409 }
      );
    }

    await db.$transaction(async (tx) => {
      await deleteCanonicalEntityForLegacyCompany(tx, id);
      // Legacy and canonical descendants both cascade within this transaction.
      await tx.company.delete({ where: { id } });
    });

    return NextResponse.json({ success: true, deleted: company.name });
  } catch (error) {
    console.error('[Admin Companies] DELETE error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
