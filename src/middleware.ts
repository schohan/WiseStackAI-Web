import { defineMiddleware } from 'astro:middleware';
import { startTelemetry } from './lib/shared/telemetry';
import { withRequestContext } from './lib/request-context';

let initialized = false;

export const onRequest = defineMiddleware(async (_context, next) => {
  if (!initialized) {
    await startTelemetry();
    initialized = true;
  }

  return withRequestContext(() => next());
});