import { NodeSDK, tracing } from '@opentelemetry/sdk-node';
import { DnsInstrumentation } from '@opentelemetry/instrumentation-dns';
import { FsInstrumentation } from '@opentelemetry/instrumentation-fs';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { MongoDBInstrumentation } from '@opentelemetry/instrumentation-mongodb';
import { NetInstrumentation } from '@opentelemetry/instrumentation-net';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { logger } from './logger';
import { isDevelopmentEnv } from './node-env';

let started = false;

/**
 * Span limits reduce how much data each span can hold.
 * To reduce the *number* of spans, set OTEL_NODE_ENABLED_INSTRUMENTATIONS (e.g. "http")
 * or OTEL_NODE_DISABLED_INSTRUMENTATIONS (e.g. "fs,dns,net") in the environment.
 */
const spanLimits: tracing.SpanLimits = {
  attributeCountLimit: Number(process.env.OTEL_SPAN_ATTRIBUTE_COUNT_LIMIT) || 32,
  attributeValueLengthLimit:
    Number(process.env.OTEL_SPAN_ATTRIBUTE_VALUE_LENGTH_LIMIT) || 256,
  eventCountLimit: Number(process.env.OTEL_SPAN_EVENT_COUNT_LIMIT) || 8,
  linkCountLimit: Number(process.env.OTEL_SPAN_LINK_COUNT_LIMIT) || 4,
};

/** Spans as single debug log lines, so they carry the request id and never break up the JSON output. */
class LogSpanExporter implements tracing.SpanExporter {
  export(spans: tracing.ReadableSpan[], done: Parameters<tracing.SpanExporter['export']>[1]): void {
    for (const span of spans) {
      const { traceId, spanId } = span.spanContext();
      const durationMs = Math.round(span.duration[0] * 1_000 + span.duration[1] / 1e6);
      logger.debug(
        { span: { name: span.name, traceId, spanId, parentSpanId: span.parentSpanContext?.spanId, status: span.status.code }, durationMs },
        'span',
      );
    }
    done({ code: 0 });
  }

  async shutdown(): Promise<void> {}
}

/** Off in dev unless OTEL_ENABLED=true; on in prod unless OTEL_ENABLED=false. */
const isDev = import.meta.env?.DEV ?? isDevelopmentEnv(process.env.NODE_ENV);
const telemetryEnabled =
  process.env.OTEL_ENABLED === 'true' || (!isDev && process.env.OTEL_ENABLED !== 'false');

export async function startTelemetry() {
  if (started) return;
  if (!telemetryEnabled) return;

  const enabled = process.env.OTEL_NODE_ENABLED_INSTRUMENTATIONS?.split(',').map((name) => name.trim());
  const disabled = new Set(
    process.env.OTEL_NODE_DISABLED_INSTRUMENTATIONS?.split(',').map((name) => name.trim()),
  );
  const instrumentations = [
    ['dns', DnsInstrumentation],
    ['fs', FsInstrumentation],
    ['http', HttpInstrumentation],
    ['mongodb', MongoDBInstrumentation],
    ['net', NetInstrumentation],
    ['undici', UndiciInstrumentation],
  ] as const;

  const sdk = new NodeSDK({
    instrumentations: instrumentations
      .filter(([name]) => (enabled ? enabled.includes(name) : name !== 'fs') && !disabled.has(name))
      .map(([, Instrumentation]) => new Instrumentation()),
    spanProcessors: [new tracing.SimpleSpanProcessor(new LogSpanExporter())],
    spanLimits,
  });

  sdk.start();
  started = true;
}