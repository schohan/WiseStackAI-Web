/** Provider response metrics kept from a chat completion. */

export interface ProviderUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  costUsd?: number;
  finishReason?: string;
  nativeFinishReason?: string;
  generationId?: string;
  model?: string;
  provider?: string;
}

export interface ProviderUsageWire {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cached_tokens?: number;
  reasoning_tokens?: number;
  cost_usd?: number;
  finish_reason?: string;
  native_finish_reason?: string;
  generation_id?: string;
  model?: string;
  provider?: string;
}

export interface ResponseMetricRow {
  label: string;
  value: string;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function providerUsageFromWire(usage: ProviderUsageWire | undefined): ProviderUsage | undefined {
  if (!usage) return undefined;
  const mapped: ProviderUsage = {
    promptTokens: finiteNumber(usage.prompt_tokens),
    completionTokens: finiteNumber(usage.completion_tokens),
    totalTokens: finiteNumber(usage.total_tokens),
    cachedTokens: finiteNumber(usage.cached_tokens),
    reasoningTokens: finiteNumber(usage.reasoning_tokens),
    costUsd: finiteNumber(usage.cost_usd),
    finishReason: text(usage.finish_reason),
    nativeFinishReason: text(usage.native_finish_reason),
    generationId: text(usage.generation_id),
    model: text(usage.model),
    provider: text(usage.provider),
  };
  return Object.values(mapped).some((value) => value != null) ? mapped : undefined;
}

export function usageFromStoredMetrics(metadata: {
  tokenCount?: number;
  promptTokens?: number;
  completionTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  providerCostUsd?: number;
  finishReason?: string;
  nativeFinishReason?: string;
  generationId?: string;
  servedModel?: string;
  provider?: string;
}): ProviderUsage {
  return {
    promptTokens: metadata.promptTokens,
    completionTokens: metadata.completionTokens,
    totalTokens: metadata.tokenCount,
    cachedTokens: metadata.cachedTokens,
    reasoningTokens: metadata.reasoningTokens,
    costUsd: metadata.providerCostUsd,
    finishReason: metadata.finishReason,
    nativeFinishReason: metadata.nativeFinishReason,
    generationId: metadata.generationId,
    model: metadata.servedModel,
    provider: metadata.provider,
  };
}

export function responseMetricRows(input: {
  latencyMs?: number;
  usage?: ProviderUsage;
  /** Combined count kept on older rows that have no usage split. */
  tokenCount?: number;
  /** Platform cost already stored on a benchmark row. */
  estimatedCostUsd?: number;
}): ResponseMetricRow[] {
  const usage = input.usage;
  const totalTokens = usage?.totalTokens ?? input.tokenCount;
  const rows: ResponseMetricRow[] = [];
  if (input.latencyMs != null) rows.push({ label: "Latency", value: formatLatency(input.latencyMs) });
  if (usage?.promptTokens != null) rows.push({ label: "Input tokens", value: usage.promptTokens.toLocaleString() });
  if (usage?.completionTokens != null) {
    rows.push({ label: "Output tokens", value: usage.completionTokens.toLocaleString() });
  }
  if (totalTokens != null) rows.push({ label: "Total tokens", value: totalTokens.toLocaleString() });
  if (usage?.cachedTokens != null) rows.push({ label: "Cached tokens", value: usage.cachedTokens.toLocaleString() });
  if (usage?.reasoningTokens != null) {
    rows.push({ label: "Reasoning tokens", value: usage.reasoningTokens.toLocaleString() });
  }
  if (usage?.costUsd != null) rows.push({ label: "Provider cost", value: formatUsd(usage.costUsd) });
  if (
    input.estimatedCostUsd != null &&
    (usage?.costUsd == null || Math.abs(input.estimatedCostUsd - usage.costUsd) > 0.0000001)
  ) {
    rows.push({ label: "Estimated cost", value: formatUsd(input.estimatedCostUsd) });
  }
  if (usage?.finishReason) rows.push({ label: "Finish reason", value: usage.finishReason });
  if (usage?.nativeFinishReason && usage.nativeFinishReason !== usage.finishReason) {
    rows.push({ label: "Native finish", value: usage.nativeFinishReason });
  }
  if (usage?.provider) rows.push({ label: "Provider", value: usage.provider });
  if (usage?.model) rows.push({ label: "Served model", value: usage.model });
  if (usage?.generationId) rows.push({ label: "Generation", value: usage.generationId });
  return rows;
}

/** "45 ms" under a second, then "12.3 s". */
export function formatLatency(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Cost of one answer. Under a cent it keeps two significant digits: "$0.00098", "$0.000002". */
export function formatUsd(value: number): string {
  if (value === 0) return "$0";
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  const digits = Math.min(10, 1 - Math.floor(Math.log10(value)));
  return `$${value.toFixed(digits).replace(/0+$/, "")}`;
}
