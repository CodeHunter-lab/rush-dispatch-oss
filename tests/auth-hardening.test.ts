import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "node:fs";
import { createSessionToken, credentialFingerprint, ensureDefaultOrganization, isStrictAuthRuntime, verifySessionToken } from "@/lib/auth/session";
import { isStrongAccountPassword, normalizeAccountEmail, validateAccountMutationOrigin } from "@/lib/auth/account-security";
import { PATCH as changeEmail } from "@/app/api/auth/change-email/route";
import { PATCH as changePassword } from "@/app/api/auth/change-password/route";

const originalNodeEnv = process.env.NODE_ENV;
const originalStrictAuth = process.env.STRICT_AUTH_REQUIRED;
const originalStrictStaging = process.env.STRICT_STAGING_CONFIG;

afterEach(() => {
  (process.env as any).NODE_ENV = originalNodeEnv;
  if (originalStrictAuth === undefined) delete process.env.STRICT_AUTH_REQUIRED;
  else process.env.STRICT_AUTH_REQUIRED = originalStrictAuth;
  if (originalStrictStaging === undefined) delete process.env.STRICT_STAGING_CONFIG;
  else process.env.STRICT_STAGING_CONFIG = originalStrictStaging;
});

describe("Staging authentication hardening", () => {
  it("does not render any default login credentials or autofill", () => {
    const loginSource = readFileSync("app/login/page.tsx", "utf8");
    expect(loginSource).not.toContain("RushDispatch2026!");
    expect(loginSource).not.toContain("Quick Demo Credentials Autofill");
    expect(loginSource).toContain('useState("")');
  });

  it("disables automatic default administrator creation in production before a DB query", async () => {
    (process.env as any).NODE_ENV = "production";
    expect(isStrictAuthRuntime()).toBe(true);
    await expect(ensureDefaultOrganization()).rejects.toThrow(/disabled in staging\/production/i);
  });

  it("also disables auto admin when a staging-only strict flag is used", async () => {
    (process.env as any).NODE_ENV = "test";
    process.env.STRICT_AUTH_REQUIRED = "true";
    expect(isStrictAuthRuntime()).toBe(true);
    await expect(ensureDefaultOrganization()).rejects.toThrow(/disabled/);
  });

  it("signs session tokens to the current credential hash", () => {
    const hash1 = "salt:hash-1";
    const hash2 = "salt:hash-2";
    const token = createSessionToken("test-user", "test-org", hash1);
    const decoded = verifySessionToken(token);
    expect(decoded?.pv).toBe(credentialFingerprint(hash1));
    expect(decoded?.pv).not.toBe(credentialFingerprint(hash2));
    expect(verifySessionToken(token + "tampered")).toBeNull();
    expect(verifySessionToken(createSessionToken("test-user", "test-org"))?.pv).toBeUndefined();
  });

  it("requires strict same-origin metadata even when Authorization is present", () => {
    const target = "https://rush-dispatch.vercel.app/api/auth/change-password";
    const good = new NextRequest(target, {
      method: "PATCH",
      headers: { origin: "https://rush-dispatch.vercel.app" },
    });
    const attack = new NextRequest(target, {
      method: "PATCH",
      headers: { origin: "https://evil.example", authorization: "Bearer anything" },
    });
    const noOrigin = new NextRequest(target, { method: "PATCH" });
    expect(validateAccountMutationOrigin(good)).toBe(true);
    expect(validateAccountMutationOrigin(attack)).toBe(false);
    expect(validateAccountMutationOrigin(noOrigin)).toBe(false);
  });

  it("validates passphrase length and canonicalizes email", () => {
    expect(isStrongAccountPassword("long memorable passphrase 2026")).toBe(true);
    expect(isStrongAccountPassword("short")).toBe(false);
    expect(isStrongAccountPassword("x".repeat(129))).toBe(false);
    expect(isStrongAccountPassword("x".repeat(16) + "\n")).toBe(false);
    expect(normalizeAccountEmail("  Admin+Test@Example.COM ")).toBe("admin+test@example.com");
  });

  it("rejects CSRF requests before touching any account records", async () => {
    const url = "https://rush-dispatch.vercel.app/api/auth/";
    const headers = { origin: "https://evil.example", "Content-Type": "application/json" };
    const emailReq = new NextRequest(url + "change-email", {
      method: "PATCH", headers,
      body: JSON.stringify({ currentPassword: "bad", newEmail: "attacker@example.com" }),
    });
    const passReq = new NextRequest(url + "change-password", {
      method: "PATCH", headers,
      body: JSON.stringify({ currentPassword: "bad", newPassword: "a long replacement password" }),
    });
    expect((await changeEmail(emailReq)).status).toBe(403);
    expect((await changePassword(passReq)).status).toBe(403);
  });

  it("rejects unauthenticated changes when strict authentication is required", async () => {
    process.env.STRICT_AUTH_REQUIRED = "true";
    const url = "http://localhost:3000/api/auth/change-email";
    const req = new NextRequest(url, {
      method: "PATCH",
      headers: { origin: "http://localhost:3000", "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: "anything", newEmail: "new@example.com" }),
    });
    expect((await changeEmail(req)).status).toBe(401);
  });
});
