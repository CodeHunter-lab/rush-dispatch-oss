import { describe, it, expect } from "vitest";
import {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
} from "../lib/auth/session";

describe("Phase 2 Authentication & Security Tests", () => {
  it("should securely hash and verify passwords using scrypt", () => {
    const rawPassword = "RushDispatch2026!";
    const hash = hashPassword(rawPassword);

    expect(hash).toContain(":");
    const parts = hash.split(":");
    expect(parts.length).toBe(2);
    expect(parts[0].length).toBe(32); // 16 bytes hex salt

    // Verify matching password succeeds
    expect(verifyPassword(rawPassword, hash)).toBe(true);

    // Verify incorrect password fails
    expect(verifyPassword("WrongPassword123!", hash)).toBe(false);
  });

  it("should generate and verify valid signed session tokens", () => {
    const userId = "usr-test-123";
    const orgId = "org-rush-456";

    const token = createSessionToken(userId, orgId);
    expect(typeof token).toBe("string");
    expect(token.includes(".")).toBe(true);

    const verified = verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe(userId);
    expect(verified?.orgId).toBe(orgId);
  });

  it("should reject tampered or corrupted session tokens", () => {
    const userId = "usr-test-123";
    const orgId = "org-rush-456";
    const token = createSessionToken(userId, orgId);

    // Tamper with payload
    const [payload, signature] = token.split(".");
    const tamperedPayload = payload.substring(0, payload.length - 2) + "AB";
    const tamperedToken = `${tamperedPayload}.${signature}`;

    expect(verifySessionToken(tamperedToken)).toBeNull();
    expect(verifySessionToken("invalid.token.structure")).toBeNull();
    expect(verifySessionToken("not-even-a-token")).toBeNull();
  });
});
