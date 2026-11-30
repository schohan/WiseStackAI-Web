import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Short-lived download tokens for files kept in the local data folder, so the execution plane
 * can fetch them over HTTP the way it fetches presigned S3 URLs. The token names the file and
 * its expiry and is signed; it carries no other permission.
 */
export interface SignedFileClaims {
  storageKey: string;
  mimeType: string;
  /** Unix seconds. */
  expiresAt: number;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createFileToken(claims: SignedFileClaims, secret: string): string {
  const payload = Buffer.from(JSON.stringify({ k: claims.storageKey, m: claims.mimeType, e: claims.expiresAt })).toString(
    "base64url",
  );
  return `${payload}.${sign(payload, secret)}`;
}

/** The claims when the token is genuine and unexpired, otherwise null. */
export function verifyFileToken(token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): SignedFileClaims | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { k?: unknown; m?: unknown; e?: unknown };
    if (typeof parsed.k !== "string" || typeof parsed.m !== "string" || typeof parsed.e !== "number") return null;
    if (parsed.e < nowSeconds) return null;
    // Keys are always "<orgId>/<name>"; refuse anything that could leave the data folder.
    if (parsed.k.startsWith("/") || parsed.k.split(/[\\/]/).includes("..")) return null;
    return { storageKey: parsed.k, mimeType: parsed.m, expiresAt: parsed.e };
  } catch {
    return null;
  }
}
