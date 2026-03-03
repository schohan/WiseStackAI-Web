import pino from 'pino';
import { context, trace } from '@opentelemetry/api';
import { getRequestId } from '../request-context';

const isProd = import.meta.env.PROD;

export const logger = pino({
  level: process.env.LOG_LEVEL || (isProd ? 'info' : 'debug'),

  formatters: {
    log(object) {
      const span = trace.getSpan(context.active());
      const requestId = getRequestId();
  
      const base = {
        ...object,
        requestId,
      };
  
      if (!span) return base;
  
      const spanContext = span.spanContext();
  
      return {
        ...base,
        traceId: spanContext.traceId,
        spanId: spanContext.spanId,
      };
    },
  },

  transport: !isProd
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
        },
      }
    : undefined,
});