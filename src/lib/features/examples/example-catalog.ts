import type { GoldenDatasetSample } from "../golden-datasets/workflows/datasets/golden-dataset.schema";
import { loadSampleRows } from "../golden-datasets/workflows/datasets/sample-catalog";
import { TICKET_ROUTING_METRIC_IDS, TICKET_ROUTING_SCENARIO_ID } from "../evaluations/workflows/runs/ticket-routing";

export type ExampleKind = "evaluation" | "model-match";

export const EXAMPLE_ROW_COUNT = 3;
export const EXAMPLE_MODEL_COUNT = 3;

const ROUTING_INSTRUCTIONS = [
  'Route the support ticket. Return only a JSON object with string keys "topic" and "queue".',
  "Plan changes and subscription questions: billing / subscriptions.",
  "Mobile app crashes and defects: technical_bug / mobile.",
  "Privacy and personal data requests: privacy / dsar.",
].join("\n");

export const IMAGE_EXAMPLE_PROMPT =
  "A product photo of a matte black ceramic coffee mug on a white table, soft daylight, no text.";

export interface ExampleJob {
  key: string;
  kind: ExampleKind;
  scenarioId: string;
  title: string;
  description: string;
  /** Catalog sample the rows are copied from. Image generation has none. */
  sampleId?: string;
  /** Dataset id stored on the caller's organization. */
  sliceSampleId?: string;
  rowCount: number;
  metrics?: string[];
  needsJudge?: boolean;
  categoryId: string;
}

function job(partial: Omit<ExampleJob, "key" | "rowCount"> & { rowCount?: number }): ExampleJob {
  return {
    ...partial,
    rowCount: partial.rowCount ?? (partial.sampleId ? EXAMPLE_ROW_COUNT : 1),
    key: `${partial.kind}:${partial.scenarioId}`,
  };
}

const topic = {
  scenarioId: TICKET_ROUTING_SCENARIO_ID,
  title: "Support ticket routing",
  description: "Check whether each ticket lands in the right support queue.",
  sampleId: "TOPIC_CLASSIFICATION",
  sliceSampleId: "example:TOPIC_CLASSIFICATION:routing",
  categoryId: "structured-outputs",
};

const legal = {
  scenarioId: "LEGAL_SUMMARIZATION",
  title: "Legal Summarization",
  description: "Summarize a contract clause in one or two sentences.",
  sampleId: "LEGAL_SUMMARIZATION",
  sliceSampleId: "example:LEGAL_SUMMARIZATION",
  categoryId: "text-generation",
};

const documentQa = {
  scenarioId: "DOC_QA",
  title: "Document Q&A",
  description: "Answer a question from the passages that were retrieved for it.",
  sampleId: "DOC_QA",
  sliceSampleId: "example:DOC_QA",
  categoryId: "text-generation",
};

export const EXAMPLE_JOBS: ExampleJob[] = [
  job({
    ...topic,
    kind: "evaluation",
    metrics: [...TICKET_ROUTING_METRIC_IDS],
  }),
  job({ ...topic, kind: "model-match" }),
  job({
    ...legal,
    kind: "evaluation",
    metrics: ["accuracy", "completeness"],
  }),
  job({ ...legal, kind: "model-match" }),
  job({
    ...documentQa,
    kind: "evaluation",
    metrics: ["accuracy", "completeness", "faithfulness"],
    needsJudge: true,
  }),
  job({ ...documentQa, kind: "model-match" }),
  job({
    kind: "model-match",
    scenarioId: "IMAGE_GENERATION",
    title: "Image generation",
    description: "Compare text-to-image models on one product photo prompt.",
    categoryId: "text-to-image",
    rowCount: 1,
  }),
];

export function exampleJob(kind: string, scenarioId: string): ExampleJob | null {
  return EXAMPLE_JOBS.find((item) => item.kind === kind && item.scenarioId === scenarioId) ?? null;
}

export function evaluationExampleJobs(): ExampleJob[] {
  return EXAMPLE_JOBS.filter((item) => item.kind === "evaluation");
}

export function matchExampleJobs(): ExampleJob[] {
  return EXAMPLE_JOBS.filter((item) => item.kind === "model-match");
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function field(row: GoldenDatasetSample | undefined, key: string): string {
  const input = record(row?.input);
  const value = input?.[key];
  return typeof value === "string" ? value.trim() : "";
}

function passages(row: GoldenDatasetSample | undefined): string {
  const input = record(row?.input);
  const chunks = input?.retrieved_contexts;
  if (!Array.isArray(chunks)) return "";
  return chunks
    .map((chunk) => {
      const item = record(chunk);
      if (!item) return "";
      const id = typeof item.id === "string" ? item.id : "";
      const content = typeof item.content === "string" ? item.content : "";
      if (!content) return "";
      return id ? `- ${id}: ${content}` : `- ${content}`;
    })
    .filter(Boolean)
    .join("\n");
}

/** Prompt and optional context for the model-match half of an example. */
export function matchPromptForJob(
  job: ExampleJob,
  row?: GoldenDatasetSample,
): { prompt: string; context?: string } {
  if (job.scenarioId === "IMAGE_GENERATION") {
    return { prompt: IMAGE_EXAMPLE_PROMPT };
  }
  if (job.scenarioId === TICKET_ROUTING_SCENARIO_ID) {
    const text = field(row, "text");
    return {
      prompt: `${ROUTING_INSTRUCTIONS}\n\n${text}`,
    };
  }
  if (job.scenarioId === "LEGAL_SUMMARIZATION") {
    const document = field(row, "document");
    return {
      prompt: `Summarize this clause in one or two sentences.\n\n${document}`,
    };
  }
  const question = field(row, "query");
  const context = passages(row);
  return {
    prompt: `Answer the question using only the passages. Name the passage ids you used.\n\nQuestion: ${question}${
      context ? `\n\nPassages:\n${context}` : ""
    }`,
  };
}

export async function rowsForJob(job: ExampleJob): Promise<GoldenDatasetSample[]> {
  if (!job.sampleId) return [];
  const rows = (await loadSampleRows(job.sampleId)).slice(0, job.rowCount);
  return job.scenarioId === TICKET_ROUTING_SCENARIO_ID && job.kind === "evaluation"
    ? rows.map((row) => ({ ...row, context: ROUTING_INSTRUCTIONS }))
    : rows;
}

export function pickCandidates<T extends { inferenceId: string }>(
  ranked: T[],
  count = EXAMPLE_MODEL_COUNT,
): T[] {
  return ranked.slice(0, count);
}

/** A judge that is not one of the models being scored. */
export function pickJudge<T extends { inferenceId: string }>(
  ranked: T[],
  candidates: T[],
): T | null {
  const used = new Set(candidates.map((row) => row.inferenceId));
  return ranked.find((row) => !used.has(row.inferenceId)) ?? null;
}
