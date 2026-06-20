import { defineMiddleware } from 'astro:middleware';
import { startTelemetry } from './lib/shared/telemetry';
import { withRequestContext } from './lib/request-context';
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

  return withRequestContext(() => next());
});