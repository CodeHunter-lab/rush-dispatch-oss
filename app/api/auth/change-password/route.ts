import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, getCurrentSession, hashPassword, verifyPassword } from "@/lib/auth/session";
import { isStrongAccountPassword, validateAccountMutationOrigin } from "@/lib/auth/account-security";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/audit/logger";

export const dynamic = "force-dynamic";

const schema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(16).max(128),
}).strict();

export async function PATCH(req: NextRequest) {
  if (!validateAccountMutationOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const limited = enforceRateLimit(req, { maxRequests: 5, windowMs: 15 * 60 * 1000, endpointName: "account-change-password" });
  if (limited) return limited;

  try {
    const session = await getCurrentSession(req);
    const { currentPassword, newPassword } = schema.parse(await req.json());
    if (!isStrongAccountPassword(newPassword)) {
      return NextResponse.json({ error: "Password must be 16–128 printable characters" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, passwordHash: true },
    });
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 401 });
    }
    if (verifyPassword(newPassword, user.passwordHash)) {
      return NextResponse.json({ error: "New password must differ from the current one" }, { status: 400 });
    }

    const newHash = hashPassword(newPassword);
    const updated = await prisma.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash: newHash },
    });
    if (updated.count !== 1) {
      return NextResponse.json({ error: "Credentials changed during request. Please sign in again" }, { status: 409 });
    }

    // All old sessions lose access: strict sessions are bound to the password hash.
    const response = NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set("rush_session", createSessionToken(user.id, session.organizationId, newHash), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });

    await logAuditEvent({
      organizationId: session.organizationId,
      userId: user.id,
      entityType: "USER",
      entityId: user.id,
      action: "UPDATE",
      details: { field: "password", sessionsRevoked: true },
    });
    return response;
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message || "Invalid input" }, { status: 400 });
    }
    if (error?.message?.startsWith("Unauthorized")) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (error?.message?.startsWith("Forbidden")) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    return NextResponse.json({ error: "Unable to change password" }, { status: 500 });
  }
}
