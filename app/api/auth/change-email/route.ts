import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentSession, verifyPassword } from "@/lib/auth/session";
import { normalizeAccountEmail, validateAccountMutationOrigin } from "@/lib/auth/account-security";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/audit/logger";

export const dynamic = "force-dynamic";

const schema = z.object({
  currentPassword: z.string().min(1).max(256),
  newEmail: z.string().trim().email().max(254),
}).strict();

export async function PATCH(req: NextRequest) {
  if (!validateAccountMutationOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const limited = enforceRateLimit(req, { maxRequests: 5, windowMs: 15 * 60 * 1000, endpointName: "account-change-email" });
  if (limited) return limited;

  try {
    const session = await getCurrentSession(req);
    const { currentPassword, newEmail } = schema.parse(await req.json());
    const normalizedEmail = normalizeAccountEmail(newEmail);
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, email: true, passwordHash: true },
    });

    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 401 });
    }
    if (user.email === normalizedEmail) {
      return NextResponse.json({ error: "Enter a different email address" }, { status: 400 });
    }

    // Conditional update prevents an email change after concurrent credential rotation.
    const updated = await prisma.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash, email: user.email },
      data: { email: normalizedEmail },
    });
    if (updated.count !== 1) {
      return NextResponse.json({ error: "Account changed during request. Please try again" }, { status: 409 });
    }

    await logAuditEvent({
      organizationId: session.organizationId,
      userId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "UPDATE",
      details: { field: "email" },
    });

    return NextResponse.json(
      { success: true, email: normalizedEmail },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message || "Invalid input" }, { status: 400 });
    }
    if (error?.code === "P2002") {
      return NextResponse.json({ error: "Email address is already registered" }, { status: 409 });
    }
    if (error?.message?.startsWith("Unauthorized")) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (error?.message?.startsWith("Forbidden")) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    return NextResponse.json({ error: "Unable to change email" }, { status: 500 });
  }
}
