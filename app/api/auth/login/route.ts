import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword, createSessionToken } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: NextRequest) {
  // Apply brute-force rate limit protection (10 attempts/min per IP)
  // Security boundary: External request headers can NEVER bypass or relax rate limits in staging or production.
  // Rate limits may only be relaxed in local test environments where the server process itself
  // is launched with explicit server-level environment variable (process.env.E2E_TEST_RATE_LIMIT_OVERRIDE === "true").
  const isInternalTestServer =
    process.env.NODE_ENV === "test" &&
    process.env.E2E_TEST_RATE_LIMIT_OVERRIDE === "true";

  const rateLimitResponse = enforceRateLimit(req, {
    maxRequests: isInternalTestServer ? 500 : 10,
    windowMs: 60 * 1000,
    endpointName: "auth-login",
  });
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const body = await req.json();
    const { email, password } = loginSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        memberships: {
          include: { organization: true },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const isValid = verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const activeMembership = user.memberships[0];
    if (!activeMembership) {
      return NextResponse.json({ error: "User has no active organization membership" }, { status: 403 });
    }

    const token = createSessionToken(user.id, activeMembership.organizationId, user.passwordHash);

    await logAuditEvent({
      organizationId: activeMembership.organizationId,
      userId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "LOGIN",
      details: { email: user.email },
    });

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: activeMembership.role || user.role,
      },
      organization: {
        id: activeMembership.organization.id,
        name: activeMembership.organization.name,
        slug: activeMembership.organization.slug,
      },
    });

    // Set HTTP-only session cookie
    response.cookies.set({
      name: "rush_session",
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60, // 7 days
      path: "/",
    });

    return response;
  } catch (error: any) {
    console.error("Login error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}
