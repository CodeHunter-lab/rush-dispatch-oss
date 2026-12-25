import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { syncEmailAccount } from '@/lib/email/sync';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json().catch(() => ({}));
    const { accountId } = body;

    // Find accounts to sync
    const where: any = { organizationId: orgId, status: 'CONNECTED' };
    if (accountId) {
      where.id = accountId;
    }

    const accounts = await prisma.emailAccount.findMany({ where });

    if (accounts.length === 0) {
      return NextResponse.json({
        success: false,
        message: 'No connected email accounts found for synchronization',
        results: [],
      });
    }

    const results = [];
    for (const acc of accounts) {
      const summary = await syncEmailAccount({
        accountId: acc.id,
        organizationId: orgId,
        limit: 25,
      });
      results.push(summary);
    }

    const totalNew = results.reduce((acc, r) => acc + (r.newSynced || 0), 0);

    return NextResponse.json({
      success: true,
      totalNewSynced: totalNew,
      results,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Email synchronization failed' },
      { status: 500 }
    );
  }
}
