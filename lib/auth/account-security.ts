import type { NextRequest } from "next/server";

/**
 * Account changes use the browser's authenticated HttpOnly cookie. We require
 * an explicit, same-origin Origin (or Referer) even if an Authorization header
 * is present, rather than using the broader CSRF helper's bearer bypass.
 */
export function validateAccountMutationOrigin(req: NextRequest): boolean {
  const candidate = req.headers.get("origin") || req.headers.get("referer");
  if (!candidate) return false;

  try {
    const supplied = new URL(candidate);
    const expected = new URL(req.url);
    return supplied.origin === expected.origin &&
      (process.env.NODE_ENV !== "production" || supplied.protocol === "https:");
  } catch {
    return false;
  }
}

/** Accept long passphrases; reject short or unreasonably large passwords. */
export function isStrongAccountPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= 128 &&
    !/[\u0000-\u001f\u007f]/.test(value);
}

export function normalizeAccountEmail(value: string): string {
  return value.trim().toLowerCase();
}
