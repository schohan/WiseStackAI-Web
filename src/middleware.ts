import { defineMiddleware } from 'astro:middleware';
import { ObjectId } from 'mongodb';
import { startTelemetry } from './lib/shared/telemetry';
import { randomUUID } from 'node:crypto';
import { getApiRateLimitState, requestIdFromHeader, withRequestContext } from './lib/request-context';
import { rateLimitHeaders, type ApiRateLimitState } from './lib/modules/api-key/api-rate-limit';
import { AGENT_CARD_LINK } from './lib/agent-access/capability-document';
import {
  getDatabaseProblem,
  getMongoDb,
  isDatabaseReachable,
  startMongoConnection,
} from './lib/db-config';
import { requireAuth, resolveTenantContext } from './lib/middleware';
import { guardBenchmarksApi } from './lib/features/benchmarks/workflows/runs/benchmark-access';
import { assertNoLegacyEnv } from './lib/legacy-env';
import { PUBLIC_HEALTH_PATHS } from './lib/health/health';
import { getAuth } from './lib/auth';
import { watchOutgoingCalls } from './lib/shared/dependency-log';
import { logger } from './lib/shared/logger';
import { logRequest } from './lib/shared/request-log';
import { guardSuspendedOrgs } from './lib/modules/organization/org-suspension';

let initialized = false;

/**
 * Ids of requests already handled once. Astro runs the middleware again, with the same Request, to
 * draw the 404 or 500 page: that page must show the id that was logged.
 */
const handledRequests = new WeakMap<Request, string>();

/** The organization a request is about, when its address says so: its own API and the platform admin's. */
const ORG_IN_PATH =
  /^\/(?:api\/orgs|api\/admin\/(?:billing|(?:spend\/)?organizations)|app\/admin\/tenants)\/([a-f0-9]{24})(?:\/|$)/i;

/** Pages that can't be shown without the database. Public pages load without it, as if signed out. */
const DATABASE_PAGES = /^\/(?:app|login|register|reset-password|invites)(?:\/|$)/;

export const onRequest = defineMiddleware(async (context, next) => {
  if (!initialized) {
    // Fail on renamed environment variables rather than run with their settings silently lost.
    assertNoLegacyEnv();
    await startTelemetry();
    watchOutgoingCalls();
    startMongoConnection();
    initialized = true;
  }

  const startedAt = performance.now();
  const { pathname } = context.url;
  // Probes run every few seconds, and prerendered pages have no visitor.
  const errorPageFor = handledRequests.get(context.request);
  const logged = !errorPageFor && !PUBLIC_HEALTH_PATHS.has(pathname) && !context.isPrerendered;
  const line = { method: context.request.method, path: pathname, route: context.routePattern };
  const requestId =
    errorPageFor ?? requestIdFromHeader(context.request.headers.get('x-request-id')) ?? randomUUID();
  handledRequests.set(context.request, requestId);

  // Set when an API-key request was counted, so the response can carry the X-RateLimit headers.
  let rateLimit: ApiRateLimitState | null | undefined;
  const response = await withRequestContext(async () => {
    try {
      const answer = await handle();
      if (logged) await logRequest(line, answer, startedAt);
      return answer;
    } catch (err) {
      logger.error({ err }, 'request failed');
      if (!errorPageFor && getDatabaseProblem()) {
        const unavailable = await databaseUnavailable();
        if (logged) await logRequest(line, unavailable, startedAt);
        return unavailable;
      }
      const failed = Response.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, { status: 500 });
      if (logged) await logRequest(line, failed, startedAt);
      // Answering here, not in Astro, keeps the x-request-id header the caller quotes to support.
      if (pathname.startsWith('/api/')) return failed;
      throw err;
    } finally {
      rateLimit = getApiRateLimitState();
    }
  }, requestId, { orgId: ORG_IN_PATH.exec(pathname)?.[1] });

  async function handle(): Promise<Response> {
    // The checks below ran the first time, and may be what failed.
    if (errorPageFor) return complete(await next());
    // Health probes answer for themselves; readiness reports the database itself.
    if (PUBLIC_HEALTH_PATHS.has(context.url.pathname)) return next();
    const needsDatabase = pathname.startsWith('/api/') || DATABASE_PAGES.test(pathname);
    if (needsDatabase && !(await isDatabaseReachable())) return databaseUnavailable();

    const suspensionGuard = await guardSuspendedOrgs(getMongoDb(), context.url.pathname, context.request, {
      requireAuth,
      getSession: (request) => getAuth().api.getSession({ headers: request.headers }).catch(() => null),
    });
    if (suspensionGuard) return suspensionGuard;

    const benchmarksGuard = await guardTenantBenchmarks(context.url.pathname, context.request);
    if (benchmarksGuard) return benchmarksGuard;

    return complete(await next());
  }

  /** What a visitor gets while the database is down: never the driver's or the sign-in library's error. */
  async function databaseUnavailable(): Promise<Response> {
    if (!pathname.startsWith('/api/')) return complete(await next('/503'));
    return Response.json(
      { error: 'WiseStackAI is temporarily unavailable. Try again in a moment.', code: 'DB_UNAVAILABLE' },
      { status: 503, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } },
    );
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

/**
 * A page renders while it is sent, so a component that fails halfway would leave a cut-off page after a
 * 200 (in dev, Astro's own error screen). Render all of it first: the failure then gets the error page.
 */
async function complete(response: Response): Promise<Response> {
  if (!response.body || !response.headers.get('content-type')?.includes('text/html')) return response;
  return new Response(await response.arrayBuffer(), response);
}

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
