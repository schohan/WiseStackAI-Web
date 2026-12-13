/** Deterministic metric scoring for benchmark runs. Judge metrics are scored in `judge-metrics.ts`. */
import { canonicalJson, type ExpectedToolCall, type NormalizedRecord } from "./dataset-normalizer";
import { FIELD_METRICS, roundTo, scoreFields, summaryScoreKeys, type FieldSpec } from "./field-scoring";
import { JUDGE_METRIC_IDS } from "./metric-ids";
import { RETRIEVAL_METRICS, rankedIdsFromOutput, scoreRetrieval } from "./retrieval-scoring";

export type MatchingMode = "ordered" | "flexible" | "dag";

export const ROUTING_METRICS = new Set([
  "routing_queue_match",
  "routing_topic_match",
  "routing_ticket_pass",
  "routing_valid_output",
]);

/** A requested metric has no evaluator, or none that fits a case. */
export class MetricValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetricValidationError";
  }
}

export interface RecordScore {
  scores: Record<string, number>;
  matchedTools: number;
  expectedTools: number;
}

export const STANDARD_METRICS = ["accuracy", "completeness"];
const TEXT_METRICS = new Set(["accuracy", "completeness", "output_presence"]);
const FORMAT_METRICS = new Set(["formatCompliance"]);
const TOOL_METRICS = new Set(["tool_accuracy", "completion_rate", "task_success_rate"]);
const OPTIONAL_METRICS = new Set(["label_match", "abstention"]);
export const KNOWN_METRICS = new Set([
  ...TEXT_METRICS,
  ...FORMAT_METRICS,
  ...TOOL_METRICS,
  ...ROUTING_METRICS,
  ...RETRIEVAL_METRICS,
  ...JUDGE_METRIC_IDS,
  ...OPTIONAL_METRICS,
  ...FIELD_METRICS,
]);

function tokens(value: string): Set<string> {
  return new Set(value.toLowerCase().match(/[a-z0-9]+/g) ?? []);
}

function textSimilarity(actual: string, expected: string): number {
  if (!expected.trim()) return actual.trim() ? 1 : 0;
  const want = tokens(expected);
  if (want.size === 0) return actual.trim() ? 1 : 0;
  const got = tokens(actual);
  let overlap = 0;
  for (const token of want) if (got.has(token)) overlap += 1;
  return roundTo(overlap / want.size, 4);
}

function parseJson(value: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(value) };
  } catch {
    return { ok: false };
  }
}

function jsonKind(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function jsonFormatCompliance(actual: string, expected: string): number {
  const want = parseJson(expected);
  const got = parseJson(actual);
  if (!want.ok || !got.ok) return 0;
  return jsonKind(want.value) === jsonKind(got.value) ? 1 : 0;
}

/** Keys written at the top level of a JSON object, repeats included (`JSON.parse` keeps only the last). */
function topLevelKeyCount(text: string): number {
  let depth = 0;
  let keys = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      let end = i + 1;
      while (end < text.length && text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
      if (depth === 1 && /^\s*:/.test(text.slice(end + 1))) keys += 1;
      i = end;
    } else if (char === "{" || char === "[") {
      depth += 1;
    } else if (char === "}" || char === "]") {
      depth -= 1;
    }
  }
  return keys;
}

function routingFields(output: string): { topic: string; queue: string } | null {
  const parsed = parseJson(output);
  if (!parsed.ok || jsonKind(parsed.value) !== "object") return null;
  if (topLevelKeyCount(output) !== 2) return null;
  const fields = parsed.value as Record<string, unknown>;
  const keys = Object.keys(fields);
  if (keys.length !== 2 || !keys.includes("topic") || !keys.includes("queue")) return null;
  if (!Object.values(fields).every((value) => typeof value === "string" && value.trim())) return null;
  return fields as { topic: string; queue: string };
}

export function routingScores(actualOutput: string, expectedOutput: string): Record<string, number> {
  const actual = routingFields(actualOutput);
  const expected = routingFields(expectedOutput);
  const topic = Boolean(actual && expected && actual.topic === expected.topic);
  const queue = Boolean(actual && expected && actual.queue === expected.queue);
  return {
    routing_topic_match: topic ? 1 : 0,
    routing_queue_match: queue ? 1 : 0,
    routing_ticket_pass: topic && queue ? 1 : 0,
    routing_valid_output: actual ? 1 : 0,
  };
}

/** An argument as text, so `5` and `"5"` match the way they did in Python's `str()`. */
function argumentText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "number") return String(value);
  return canonicalJson(value);
}

function argumentsMatch(expected: Record<string, unknown>, actual: Record<string, unknown>): number {
  const keys = Object.keys(expected);
  if (keys.length === 0) return 1;
  if (Object.keys(actual).length === 0) return 0;
  let matched = 0;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(actual, key) && argumentText(actual[key]) === argumentText(expected[key])) matched += 1;
  }
  return matched / keys.length;
}

function toolMatches(expected: ExpectedToolCall, actual: ExpectedToolCall): [boolean, number] {
  if (expected.toolName !== actual.toolName) return [false, 0];
  const score = argumentsMatch(expected.arguments, actual.arguments);
  return [score >= 0.999, score];
}

const REFUSAL_MARKERS = [
  "i don't know",
  "i do not know",
  "not enough information",
  "cannot answer",
  "can't answer",
  "insufficient information",
  "no information",
];

function refuses(text: string): boolean {
  const lowered = text.toLowerCase();
  return REFUSAL_MARKERS.some((marker) => lowered.includes(marker));
}

function metricIsApplicable(metric: string, record: NormalizedRecord): boolean {
  if (record.kind === "retrieval") return RETRIEVAL_METRICS.has(metric) || metric === "output_presence";
  if (RETRIEVAL_METRICS.has(metric)) return false;
  if (TOOL_METRICS.has(metric)) return record.expectedTools.length > 0;
  if (TEXT_METRICS.has(metric)) return record.expectedTools.length === 0 && Boolean(record.expectedOutput.trim());
  if (FORMAT_METRICS.has(metric)) return record.expectedTools.length === 0 && parseJson(record.expectedOutput).ok;
  if (ROUTING_METRICS.has(metric)) return record.kind === "structured_output" && routingFields(record.expectedOutput) !== null;
  return false;
}

function inapplicabilityReason(metric: string, record: NormalizedRecord): string {
  if (record.kind === "retrieval") return "retrieval cases are scored with recall_at_5, mrr and ndcg_at_5";
  if (RETRIEVAL_METRICS.has(metric)) return "only retrieval cases have a ranking to score";
  if (TOOL_METRICS.has(metric)) return "the record has no expected tool calls";
  if (FORMAT_METRICS.has(metric)) return "the expected output is not JSON";
  if (ROUTING_METRICS.has(metric)) {
    return 'a structured output case must expect a JSON object with non-empty "topic" and "queue" strings';
  }
  if (record.expectedTools.length > 0) return "the record expects tool calls, not a text output";
  return "the record has no expected text output";
}

function unsupportedError(unsupported: string[]): MetricValidationError {
  return new MetricValidationError(
    `unsupported benchmark metric(s): ${unsupported.join(", ")}; supported metrics: ${[...KNOWN_METRICS].sort().join(", ")}`,
  );
}

/** Every requested metric must have an evaluator that fits every record. */
export function validateMetrics(metrics: string[], records: NormalizedRecord[]): void {
  const unsupported = [...new Set(metrics.filter((metric) => !KNOWN_METRICS.has(metric)))].sort();
  if (unsupported.length > 0) throw unsupportedError(unsupported);
  for (const record of records) {
    for (const metric of metrics) {
      if (JUDGE_METRIC_IDS.has(metric) || OPTIONAL_METRICS.has(metric) || FIELD_METRICS.has(metric)) continue;
      if (!metricIsApplicable(metric, record)) {
        throw new MetricValidationError(
          `metric '${metric}' is inapplicable to record ${record.index}: ${inapplicabilityReason(metric, record)}`,
        );
      }
    }
  }
}

function optionalScore(metric: string, record: NormalizedRecord, actualOutput: string): number | null {
  if (metric === "label_match") {
    const labels = Object.values(record.expectedLabels);
    if (labels.length === 0) return null;
    const haystack = actualOutput.toLowerCase();
    const hits = labels.filter((value) => haystack.includes(value.toLowerCase())).length;
    return roundTo(hits / labels.length, 4);
  }
  if (metric === "abstention") {
    if (record.answerable === null) return null;
    const refused = refuses(actualOutput);
    if (record.answerable === false) return refused ? 1 : 0;
    return refused ? 0 : 1;
  }
  return null;
}

export function scoreTools(expected: ExpectedToolCall[], actual: ExpectedToolCall[], mode: MatchingMode): Record<string, number> {
  if (expected.length === 0) return { tool_accuracy: 1, completion_rate: 1, task_success_rate: 1, _matched: 0 };
  let matched = 0;
  const argScores: number[] = [];
  let completionRate: number;
  if (mode === "ordered") {
    expected.forEach((want, index) => {
      if (index >= actual.length) {
        argScores.push(0);
        return;
      }
      const [ok, score] = toolMatches(want, actual[index]);
      argScores.push(score);
      if (ok) matched += 1;
    });
    completionRate = roundTo(Math.min(1, actual.length / expected.length), 4);
  } else {
    const remaining = [...actual];
    for (const want of expected) {
      let bestScore = 0;
      let bestIndex: number | null = null;
      for (let index = 0; index < remaining.length; index++) {
        const [ok, score] = toolMatches(want, remaining[index]);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = index;
          if (ok) break;
        }
      }
      argScores.push(bestScore);
      if (bestIndex !== null && bestScore >= 0.999) {
        matched += 1;
        remaining.splice(bestIndex, 1);
      }
    }
    completionRate = roundTo(matched / expected.length, 4);
  }
  const toolAccuracy = roundTo(argScores.reduce((a, b) => a + b, 0) / expected.length, 4);
  let taskSuccess = matched === expected.length && completionRate >= 1 ? 1 : 0;
  if (matched === expected.length && toolAccuracy < 1) taskSuccess = roundTo(toolAccuracy, 4);
  return { tool_accuracy: toolAccuracy, completion_rate: completionRate, task_success_rate: taskSuccess, _matched: matched };
}

export function scoreRecord(input: {
  record: NormalizedRecord;
  actualOutput: string;
  actualTools: ExpectedToolCall[];
  metrics: string[];
  matchingMode?: MatchingMode;
  fieldSchema?: FieldSpec[];
}): RecordScore {
  const { record, actualOutput, metrics } = input;
  const mode: MatchingMode = input.matchingMode === "dag" ? "flexible" : input.matchingMode ?? "ordered";
  const strict = metrics.filter((metric) => !JUDGE_METRIC_IDS.has(metric) && !OPTIONAL_METRICS.has(metric) && !FIELD_METRICS.has(metric));
  if (strict.length > 0) validateMetrics(strict, [record]);
  let scores: Record<string, number> = {};
  let matched = 0;
  if (strict.length > 0) {
    let available: Record<string, number>;
    if (record.kind === "retrieval") {
      const ranked = rankedIdsFromOutput(actualOutput);
      available = { ...scoreRetrieval(record.relevantIds, ranked), output_presence: ranked.length > 0 ? 1 : 0 };
    } else if (record.expectedTools.length > 0) {
      available = scoreTools(record.expectedTools, input.actualTools, mode);
    } else {
      const similarity = textSimilarity(actualOutput, record.expectedOutput);
      available = { accuracy: similarity, completeness: similarity, output_presence: actualOutput.trim() ? 1 : 0 };
      if (metrics.includes("formatCompliance")) {
        available.formatCompliance = jsonFormatCompliance(actualOutput, record.expectedOutput);
      }
      if (strict.some((metric) => ROUTING_METRICS.has(metric))) {
        Object.assign(available, routingScores(actualOutput, record.expectedOutput));
      }
    }
    scores = Object.fromEntries(strict.map((metric) => [metric, available[metric]]));
    matched = available._matched ?? 0;
  }
  for (const metric of metrics) {
    if (!OPTIONAL_METRICS.has(metric)) continue;
    const value = optionalScore(metric, record, actualOutput);
    if (value !== null) scores[metric] = value;
  }
  if (input.fieldSchema?.length && metrics.some((metric) => FIELD_METRICS.has(metric))) {
    const rawValue = record.rawExpected.value;
    const expected = rawValue && typeof rawValue === "object" && !Array.isArray(rawValue) ? rawValue : record.expectedOutput;
    for (const [key, value] of Object.entries(scoreFields(input.fieldSchema, expected, actualOutput))) {
      // Per-field keys always ride along; the two summary metrics only when requested.
      if (!FIELD_METRICS.has(key) || metrics.includes(key)) scores[key] = value;
    }
  }
  return { scores, matchedTools: matched, expectedTools: record.expectedTools.length };
}

/** Mean of each metric over the records that have it. */
export function aggregateScores(perRecord: RecordScore[], metrics: string[]): Record<string, number> {
  const unsupported = [...new Set(metrics.filter((metric) => !KNOWN_METRICS.has(metric)))].sort();
  if (unsupported.length > 0) throw unsupportedError(unsupported);
  const totals: Record<string, number> = {};
  const counts: Record<string, number> = {};
  for (const row of perRecord) {
    for (const metric of summaryScoreKeys(metrics, row.scores)) {
      if (!(metric in row.scores)) continue;
      totals[metric] = (totals[metric] ?? 0) + row.scores[metric];
      counts[metric] = (counts[metric] ?? 0) + 1;
    }
  }
  return Object.fromEntries(Object.keys(counts).map((metric) => [metric, roundTo(totals[metric] / counts[metric], 4)]));
}

/** The expected answer as shown in results. Agent cases show their expected tool calls. */
export function serializeExpectedOutput(record: NormalizedRecord): string {
  if (record.expectedTools.length > 0) {
    return JSON.stringify({
      expected_tools: record.expectedTools.map((tool) => ({ tool_name: tool.toolName, arguments: tool.arguments })),
    });
  }
  return record.expectedOutput;
}
