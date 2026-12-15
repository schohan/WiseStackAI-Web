/**
 * Public health checks for load balancers and orchestrators. They reveal nothing about the
 * deployment: no versions, hosts, tenants or error detail.
 */

const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

/** Paths that must answer without a database connection or a session. */
export const PUBLIC_HEALTH_PATHS = new Set(["/api/healthz", "/api/readyz"]);

/** Liveness: the process is up and serving requests. Never touches dependencies. */
export function livenessResponse(): Response {
  return new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: JSON_HEADERS });
}

/** Readiness: the app can serve traffic, which needs MongoDB. */
export async function readinessResponse(pingDatabase: () => Promise<unknown>, timeoutMs = 2_000): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pingDatabase(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
    return new Response(JSON.stringify({ status: "ready" }), { status: 200, headers: JSON_HEADERS });
  } catch {
    return new Response(JSON.stringify({ status: "unavailable" }), { status: 503, headers: JSON_HEADERS });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
