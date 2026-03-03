import { NodeSDK, tracing } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';

let started = false;

/**
 * Span limits reduce how much data each span can hold (and thus console verbosity).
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

/** Off in dev unless OTEL_ENABLED=true; on in prod unless OTEL_ENABLED=false. */
const isDev = import.meta.env?.DEV ?? process.env.NODE_ENV === 'development';
const telemetryEnabled =
  process.env.OTEL_ENABLED === 'true' || (!isDev && process.env.OTEL_ENABLED !== 'false');

export async function startTelemetry() {
  if (started) return;
  if (!telemetryEnabled) return;

  const consoleTraceExporter = new tracing.ConsoleSpanExporter();
  const sdk = new NodeSDK({
    instrumentations: [getNodeAutoInstrumentations()],
    spanProcessors: [new tracing.SimpleSpanProcessor(consoleTraceExporter)],
    spanLimits,
  });

  sdk.start();
  started = true;
}