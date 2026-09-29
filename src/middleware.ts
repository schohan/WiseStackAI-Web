import { defineMiddleware } from 'astro:middleware';
import { startTelemetry } from './lib/shared/telemetry';
import { withRequestContext } from './lib/request-context';
import { AGENT_CARD_LINK } from './lib/agent-access/capability-document';
import {
  ensureMongoConnected,
  startMongoConnection,
} from './lib/db-config';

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