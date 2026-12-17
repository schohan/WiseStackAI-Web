import { defineMiddleware } from 'astro:middleware';
import { ObjectId } from 'mongodb';
import { startTelemetry } from './lib/shared/telemetry';
import { randomUUID } from 'node:crypto';
import { getApiRateLimitState, requestIdFromHeader, withRequestContext } from './lib/request-context';
import { rateLimitHeaders, type ApiRateLimitState } from './lib/modules/api-key/api-rate-limit';
import { AGENT_CARD_LINK } from './lib/agent-access/capability-document';
import {
  ensureMongoConnected,
  getMongoDb,
  startMongoConnection,
} from './lib/db-config';
import { requireAuth, resolveTenantContext } from './lib/middleware';
import { guardBenchmarksApi } from './lib/features/benchmarks/workflows/runs/benchmark-access';
import { assertNoLegacyEnv } from './lib/legacy-env';
import { PUBLIC_HEALTH_PATHS } from './lib/health/health';
import { getAuth } from './lib/auth';
import { guardSuspendedOrgs } from './lib/modules/organization/org-suspension';

let initialized = false;

export const onRequest = defineMiddleware(async (context, next) => {
  if (!initialized) {
    // Fail on renamed environment variables rather than run with their settings silently lost.
    assertNoLegacyEnv();
    await startTelemetry();
    startMongoConnection();
    initialized = true;
  }

  const requestId =
    requestIdFromHeader(context.request.headers.get('x-request-id')) ?? randomUUID();

  // Set when an API-key request was counted, so the response can carry the X-RateLimit headers.
  let rateLimit: ApiRateLimitState | null | undefined;
  const response = await withRequestContext(async () => {
    try {
      return await handle();
    } finally {
      rateLimit = getApiRateLimitState();
    }
  }, requestId);

  async function handle(): Promise<Response> {
    // Health probes answer for themselves; readiness reports the database itself.
    if (PUBLIC_HEALTH_PATHS.has(context.url.pathname)) return next();
    if (context.url.pathname.startsWith('/api/')) {
      try {
        await ensureMongoConnected();
      } catch {
        return new Response(
          JSON.stringify({
            error: 'Database unavailable',
            code: 'DB_UNAVAILABLE',
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
    }

    const suspensionGuard = await guardSuspendedOrgs(getMongoDb(), context.url.pathname, context.request, {
      requireAuth,
      getSession: (request) => getAuth().api.getSession({ headers: request.headers }).catch(() => null),
    });
    if (suspensionGuard) return suspensionGuard;

    const benchmarksGuard = await guardTenantBenchmarks(context.url.pathname, context.request);
    if (benchmarksGuard) return benchmarksGuard;

    return next();
  }
  const headers = new Headers(response.headers);
  if (rateLimit && !response.headers.has('X-RateLimit-Limit')) {
    for (const [name, value] of Object.entries(rateLimitHeaders(rateLimit))) headers.set(name, value);
  }
  const existing = headers.get('Link');
  headers.set('Link', existing ? `${existing}, ${AGENT_CARD_LINK}` : AGENT_CARD_LINK);
  headers.set('x-request-id', requestId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});

/** Hide benchmark APIs when the tenant release flag is off. The access route stays open so nav can ask. */
async function guardTenantBenchmarks(pathname: string, request: Request): Promise<Response | null> {
  const match = pathname.match(/^\/api\/orgs\/([^/]+)\/benchmarks(\/.*)?$/);
  if (!match || match[2] === '/access') return null;
  if (!ObjectId.isValid(match[1])) return null;

  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, { orgId: match[1] }, session);
  if (orgId instanceof Response) return orgId;
  return guardBenchmarksApi(db, orgId);
}
