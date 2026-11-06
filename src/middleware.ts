import { defineMiddleware } from 'astro:middleware';
import { ObjectId } from 'mongodb';
import { startTelemetry } from './lib/shared/telemetry';
import { withRequestContext } from './lib/request-context';
import { AGENT_CARD_LINK } from './lib/agent-access/capability-document';
import {
  ensureMongoConnected,
  getMongoDb,
  startMongoConnection,
} from './lib/db-config';
import { requireAuth, resolveTenantContext } from './lib/middleware';
import { guardEvaluationsApi } from './lib/features/evaluations/workflows/runs/evaluation-access';

let initialized = false;

export const onRequest = defineMiddleware(async (context, next) => {
  if (!initialized) {
    await startTelemetry();
    startMongoConnection();
    initialized = true;
  }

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

  const evaluationsGuard = await guardTenantEvaluations(context.url.pathname, context.request);
  if (evaluationsGuard) return evaluationsGuard;

  const response = await withRequestContext(() => next());
  const headers = new Headers(response.headers);
  const existing = headers.get('Link');
  headers.set('Link', existing ? `${existing}, ${AGENT_CARD_LINK}` : AGENT_CARD_LINK);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});

/** Hide evaluation APIs when the tenant release flag is off. The access route stays open so nav can ask. */
async function guardTenantEvaluations(pathname: string, request: Request): Promise<Response | null> {
  const match = pathname.match(/^\/api\/orgs\/([^/]+)\/evaluations(\/.*)?$/);
  if (!match || match[2] === '/access') return null;
  if (!ObjectId.isValid(match[1])) return null;

  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, { orgId: match[1] }, session);
  if (orgId instanceof Response) return orgId;
  return guardEvaluationsApi(db, orgId);
}