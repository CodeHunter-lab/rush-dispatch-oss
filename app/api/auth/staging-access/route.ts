import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const stagingPassword = process.env.STAGING_ACCESS_PASSWORD;

  // If no staging password configured, bypass
  if (!stagingPassword) {
    return NextResponse.json({ success: true, message: 'Staging access gate is disabled' });
  }

  try {
    const body = await req.json();
    const { password } = body;

    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: 'Password is required' }, { status: 400 });
    }

    // Constant-time comparison to prevent timing attacks
    const bufferA = Buffer.from(password);
    const bufferB = Buffer.from(stagingPassword);

    let isMatch = false;
    if (bufferA.length === bufferB.length) {
      isMatch = crypto.timingSafeEqual(bufferA, bufferB);
    }

    if (!isMatch) {
      return NextResponse.json({ error: 'Invalid staging access password' }, { status: 401 });
    }

    // Create signed token using SHA-256 of staging password and AUTH_SECRET
    const secret = process.env.AUTH_SECRET || 'rush-staging-gatekeeper-secret';
    const signature = crypto.createHash('sha256').update(`${stagingPassword}:${secret}`).digest('hex');
    const token = `granted:${signature}`;

    const res = NextResponse.json({ success: true });
    // Set 7-day secure HttpOnly cookie
    res.cookies.set('rush_staging_access', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    return res;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Authentication failed' }, { status: 500 });
  }
}
