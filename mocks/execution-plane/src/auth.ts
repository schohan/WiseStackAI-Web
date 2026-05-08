import type { IncomingMessage } from "node:http";

/**
 * Verifies the bearer token on inbound /internal/* requests.
 * Mirrors the auth scheme used by the real Python Execution Plane
 * (`Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}`).
 */
export function checkBearer(
  req: IncomingMessage,
  expectedToken: string,
): { ok: true } | { ok: false; reason: string } {
  const header = req.headers["authorization"];
  if (typeof header !== "string") {
    return { ok: false, reason: "missing Authorization header" };
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, reason: "Authorization header is not Bearer scheme" };
  }
  if (match[1] !== expectedToken) {
    return { ok: false, reason: "invalid bearer token" };
  }
  return { ok: true };
}
