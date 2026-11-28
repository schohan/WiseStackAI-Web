import type { EvalRunRequest } from "@contracts";
import { parseTicketRoutingOutput, TICKET_ROUTING_METRIC_IDS } from "../../../../apps/control-plane/src/lib/features/evaluations/workflows/runs/ticket-routing";

export interface ModelMeta {
  model_id: string;
  display_name: string;
  provider_id: string;
  pricing?: {
    input1kTokens: number;
    output1kTokens: number;
  };
  latency_p50_ms?: number;
  api_base_url?: string;
  api_key?: string;
  adapter?: string;
}

export interface EvalSubmitPayload extends EvalRunRequest {
  model_ids: string[];
  runs_per_sample: number;
  models?: ModelMeta[];
}

export interface BackendResultRow {
  model_id: string;
  sample_index: number;
  run_index: number;
  input: string;
  expected_output: string;
  actual_output: string;
  scores: Record<string, number>;
  metadata: {
    latency_ms: number;
    token_count: number;
    cost: number;
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

export interface BackendModelSummary {
  model_id: string;
  scores: Record<string, number>;
  rank: number;
}

export interface StoredJobResults {
  summary: { model_results: BackendModelSummary[] };
  results: BackendResultRow[];
}

interface SampleRow {
  input: string;
  expected_output: string;
}

function samplesFromDataset(dataset: EvalRunRequest["dataset"]): SampleRow[] {
  const raw = dataset as { samples?: Array<{
    input?: unknown;
    expected_output?: string;
    expectedOutput?: string;
    expected?: { type: string; value?: unknown };
  }> };
  if (!Array.isArray(raw.samples)) return [];
  return raw.samples.map((s) => ({
    input: typeof s.input === "string" ? s.input : JSON.stringify(s.input) ?? "",
    expected_output: s.expected_output ?? s.expectedOutput ?? (s.expected?.type === "equals"
      ? typeof s.expected.value === "string" ? s.expected.value : JSON.stringify(s.expected.value) ?? ""
      : ""),
  }));
}

function mockScore(metric: string): number {
  const baseRanges: Record<string, [number, number]> = {
    accuracy: [0.6, 0.98],
    completeness: [0.55, 0.95],
    relevance: [0.65, 0.99],
    coherence: [0.7, 0.99],
    hallucinationRate: [0.01, 0.3],
    formatCompliance: [0.7, 1.0],
    latency: [0.5, 0.95],
    tool_accuracy: [0.85, 0.98],
    completion_rate: [0.9, 0.99],
    task_success_rate: [0.75, 0.95],
  };
  const range = baseRanges[metric] ?? [0.5, 0.95];
  return parseFloat((range[0] + Math.random() * (range[1] - range[0])).toFixed(4));
}

function mockOutput(expected: string, modelName: string): string {
  const words = expected.split(" ");
  const keepRatio = 0.7 + Math.random() * 0.3;
  const kept = words.slice(0, Math.ceil(words.length * keepRatio));
  return `[Mock response from ${modelName}] ${kept.join(" ")}`;
}

function mockLatency(meta: ModelMeta): number {
  const base = meta.latency_p50_ms ?? 200;
  return Math.round(base * (0.8 + Math.random() * 0.6));
}

function mockCost(meta: ModelMeta, input: string, expected: string): number {
  const tokens = Math.round((input.length + expected.length) / 4);
  const pricing = meta.pricing ?? { input1kTokens: 0.001, output1kTokens: 0.002 };
  const cost =
    (tokens / 1000) * pricing.input1kTokens + (tokens / 1000) * pricing.output1kTokens;
  return parseFloat(cost.toFixed(6));
}

function compositeScore(scores: Record<string, number>): number {
  const entries = Object.entries(scores);
  if (entries.length === 0) return 0;
  let sum = 0;
  for (const [metric, value] of entries) {
    sum += metric === "hallucinationRate" ? 1 - value : value;
  }
  return sum / entries.length;
}

export function generateJobResults(payload: EvalSubmitPayload): StoredJobResults {
  const samples = samplesFromDataset(payload.dataset);
  const metrics =
    (payload.eval_config?.metrics as string[] | undefined) ??
    ["accuracy", "completeness"];
  const runsPerSample = payload.runs_per_sample ?? 1;
  const modelIds = payload.model_ids?.length
    ? payload.model_ids
    : [payload.agent_config.model_id];
  const metaById = new Map(
    (payload.models ?? []).map((m) => [m.model_id, m]),
  );

  const results: BackendResultRow[] = [];
  const routingMetrics = new Set<string>(TICKET_ROUTING_METRIC_IDS);
  const routing = metrics.some((metric) => routingMetrics.has(metric));

  for (let si = 0; si < samples.length; si++) {
    const sample = samples[si];
    const validRouting = routing && parseTicketRoutingOutput(sample.expected_output) !== null;
    for (const modelId of modelIds) {
      const meta: ModelMeta = metaById.get(modelId) ?? {
        model_id: modelId,
        display_name: modelId.slice(-6),
        provider_id: payload.agent_config.provider_id,
      };
      for (let ri = 0; ri < runsPerSample; ri++) {
        const scores: Record<string, number> = {};
        for (const metric of metrics) {
          scores[metric] = routingMetrics.has(metric) ? Number(validRouting) : mockScore(metric);
        }
        const promptTokens = Math.round(sample.input.length / 4);
        const completionTokens = Math.round(sample.expected_output.length / 4);
        results.push({
          model_id: modelId,
          sample_index: si,
          run_index: ri,
          input: sample.input,
          expected_output: sample.expected_output,
          actual_output: routing ? sample.expected_output : mockOutput(sample.expected_output, meta.display_name),
          scores,
          metadata: {
            latency_ms: mockLatency(meta),
            token_count: promptTokens + completionTokens,
            cost: mockCost(meta, sample.input, sample.expected_output),
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
          },
        });
      }
    }
  }

  const modelTotals = new Map<string, { totals: Record<string, number>; count: number }>();
  for (const modelId of modelIds) {
    modelTotals.set(modelId, {
      totals: Object.fromEntries(metrics.map((m) => [m, 0])),
      count: 0,
    });
  }
  for (const row of results) {
    const entry = modelTotals.get(row.model_id);
    if (!entry) continue;
    for (const metric of metrics) {
      if (row.scores[metric] !== undefined) {
        entry.totals[metric] += row.scores[metric];
      }
    }
    entry.count++;
  }

  const modelResults: BackendModelSummary[] = [];
  for (const modelId of modelIds) {
    const entry = modelTotals.get(modelId);
    if (!entry || entry.count === 0) continue;
    const scores: Record<string, number> = {};
    for (const metric of metrics) {
      scores[metric] = parseFloat((entry.totals[metric] / entry.count).toFixed(4));
    }
    modelResults.push({ model_id: modelId, scores, rank: 0 });
  }

  modelResults.sort((a, b) => compositeScore(b.scores) - compositeScore(a.scores));
  modelResults.forEach((m, i) => {
    m.rank = i + 1;
  });

  return { summary: { model_results: modelResults }, results };
}
