import { prisma } from "../prisma";
import crypto from "crypto";

export interface UserSession {
  userId: string;
  email: string;
  name: string;
  role: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
}

// Secure password hashing with salt using Node crypto
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(":");
  if (!salt || !key) return false;
  try {
    if (!/^[a-f0-9]{32}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(key)) return false;
    const keyBuffer = Buffer.from(key, "hex");
    const derivedKey = crypto.scryptSync(password, salt, 64);
    return crypto.timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

const DEFAULT_ORG_SLUG = "rush-logistics";

/** Never initialize demo identities when real authentication is mandatory. */
export function isStrictAuthRuntime(): boolean {
  return process.env.NODE_ENV === "production" ||
    process.env.STRICT_AUTH_REQUIRED === "true" ||
    process.env.STRICT_STAGING_CONFIG === "true";
}
/** In strict environments never fall back to a predictable signing key. */
function sessionSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.SESSION_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (isStrictAuthRuntime()) {
    throw new Error("Missing or insufficient AUTH_SECRET in strict authentication mode");
  }
  return "local-tests-only-session-signing-key";
}

/**
 * Creates a signed session token containing userId and orgId
 */
export function credentialFingerprint(passwordHash: string): string {
  return crypto.createHmac("sha256", sessionSecret()).update(passwordHash).digest("base64url");
}

export function createSessionToken(userId: string, orgId: string, passwordHash?: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      userId,
      orgId,
      ...(passwordHash ? { pv: credentialFingerprint(passwordHash) } : {}),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days expiration
    })
  ).toString("base64url");
  const signature = crypto.createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

/**
 * Verifies and decodes a signed session token
 */
export function verifySessionToken(token: string): { userId: string; orgId: string; pv?: string } | null {
  try {
    const [payload, signature] = token.split(".");
    if (!payload || !signature) return null;
    const expectedSignature = crypto.createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
    if (signature.length !== expectedSignature.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
      return null;
    }
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!Number.isFinite(data.exp) || data.exp <= Date.now() ||
        typeof data.userId !== "string" || !data.userId ||
        typeof data.orgId !== "string" || !data.orgId) {
      return null;
    }
    return {
      userId: data.userId,
      orgId: data.orgId,
      ...(typeof data.pv === "string" ? { pv: data.pv } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Initializes default organization and system dispatcher user if the database is brand new
 */
export async function ensureDefaultOrganization(): Promise<{
  orgId: string;
  userId: string;
}> {
  if (isStrictAuthRuntime()) {
    throw new Error("Automatic default administrator creation is disabled in staging/production");
  }
  const bootstrapEmail = (process.env.DEV_BOOTSTRAP_EMAIL || "").trim().toLowerCase();
  const bootstrapPassword = process.env.DEV_BOOTSTRAP_PASSWORD;
  if (!bootstrapEmail || !bootstrapPassword || bootstrapPassword.length < 16) {
    throw new Error("Local test bootstrap requires DEV_BOOTSTRAP_EMAIL and DEV_BOOTSTRAP_PASSWORD (16+ characters)");
  }

  let org = await prisma.organization.findUnique({
    where: { slug: DEFAULT_ORG_SLUG },
  });

  if (!org) {
    try {
      org = await prisma.organization.create({
        data: {
          name: "Rush Logistics LLC",
          slug: DEFAULT_ORG_SLUG,
          email: "dispatch@rushlogistics.com",
          phone: "(800) 555-RUSH",
          mcNumber: "MC-984210",
          dotNumber: "USDOT-3948120",
          address: "100 South Wacker Dr, Chicago, IL 60606",
        },
      });
    } catch {
      org = await prisma.organization.findUnique({
        where: { slug: DEFAULT_ORG_SLUG },
      });
    }
  }

  let user = await prisma.user.findUnique({
    where: { email: bootstrapEmail },
  });

  if (!user && org) {
    try {
      user = await prisma.user.create({
        data: {
          email: bootstrapEmail,
          name: "Primary Dispatcher",
          passwordHash: hashPassword(bootstrapPassword),
          role: "DISPATCHER",
          memberships: {
            create: {
              organizationId: org.id,
              role: "ADMIN",
            },
          },
        },
      });
    } catch {
      user = await prisma.user.findUnique({
        where: { email: bootstrapEmail },
      });
    }
  }

  return { orgId: org!.id, userId: user!.id };
}

/**
 * Returns current authenticated session.
 * Checks cookie if in request context, otherwise falls back to default organization context in development.
 */
export async function getCurrentSession(req?: any): Promise<UserSession> {
  let cookieToken: string | undefined;

  // 1. Check req if provided
  if (req) {
    if (typeof req.cookies?.get === 'function') {
      cookieToken = req.cookies.get("rush_session")?.value;
    }
    if (!cookieToken && typeof req.headers?.get === 'function') {
      const authHeader = req.headers.get("authorization");
      if (authHeader && authHeader.startsWith("Bearer ")) {
        cookieToken = authHeader.substring(7).trim();
      }
    }
  }

  // 2. Fallback to next/headers cookies() if in server component / request context
  if (!cookieToken) {
    try {
      const { cookies } = await import("next/headers");
      const cookieStore = cookies();
      cookieToken = cookieStore.get("rush_session")?.value;
    } catch {
      // Outside request scope (e.g. testing or static generation)
    }
  }

  if (cookieToken && cookieToken.trim() !== "" && cookieToken !== "deleted") {
    const parsed = verifySessionToken(cookieToken);
    if (!parsed) {
      throw new Error("Unauthorized: Invalid or expired session token");
    }

    const user = await prisma.user.findUnique({
      where: { id: parsed.userId },
      include: {
        memberships: {
          where: { organizationId: parsed.orgId },
          include: { organization: true },
        },
      },
    });

    if (!user || user.memberships.length === 0) {
      throw new Error("Forbidden: User is not an active member of the claimed organization");
    }

    // Password changes invalidate all previously issued sessions in strict environments.
    // Legacy tokens without a credential fingerprint must not survive this upgrade.
    if (isStrictAuthRuntime()) {
      const expected = credentialFingerprint(user.passwordHash);
      if (!parsed.pv || parsed.pv.length !== expected.length ||
          !crypto.timingSafeEqual(Buffer.from(parsed.pv), Buffer.from(expected))) {
        throw new Error("Unauthorized: Session revoked; please sign in again");
      }
    }

    const membership = user.memberships[0];
    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: membership.role || user.role,
      organizationId: membership.organizationId,
      organizationName: membership.organization.name,
      organizationSlug: membership.organization.slug,
    };
  }

  // In production or staging environments, strictly require explicit session authentication
  if (isStrictAuthRuntime()) {
    throw new Error("Unauthorized: Authentication required");
  }

  // Fallback to default organization for local development and non-authenticated baseline testing
  const { orgId, userId } = await ensureDefaultOrganization();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { memberships: { include: { organization: true } } },
  });

  const membership = user?.memberships.find((m) => m.organizationId === orgId);

  return {
    userId: user?.id || userId,
    email: user?.email || process.env.DEV_BOOTSTRAP_EMAIL || "local-dispatcher@example.invalid",
    name: user?.name || "Primary Dispatcher",
    role: membership?.role || "DISPATCHER",
    organizationId: orgId,
    organizationName: membership?.organization.name || "Rush Logistics LLC",
    organizationSlug: DEFAULT_ORG_SLUG,
  };
}

/**
 * Security boundary: verifies and returns authorized organizationId for API operations.
 * Completely blocks cross-organization data leakage.
 */
export async function getAuthorizedOrgId(req?: any): Promise<string> {
  const session = await getCurrentSession(req);
  if (!session.organizationId) {
    throw new Error("Unauthorized: No organization context available");
  }
  return session.organizationId;
}
