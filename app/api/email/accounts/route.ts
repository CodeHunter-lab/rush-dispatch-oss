import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();

    const accounts = await prisma.emailAccount.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        emailAddress: true,
        displayName: true,
        provider: true,
        status: true,
        lastSyncAt: true,
        errorMessage: true,
        createdAt: true,
        _count: {
          select: { messages: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(accounts);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to list email accounts' },
      { status: 500 }
    );
  }
}
