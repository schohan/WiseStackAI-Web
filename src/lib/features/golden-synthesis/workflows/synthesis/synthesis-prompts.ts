import { createHash } from "node:crypto";
import { criteriaList, type DatasetField } from "../../../../dataset-task-types";
import type { SynthesisDraft } from "./synthesis-draft";

/** Prompts for each drafting mode, the parsers for the model's JSON reply, and mock replies. */

export const MIN_CRITERIA = 3;
export const MAX_DRAFTED_CRITERIA = 10;
export const DEFAULT_EXTRACTION_PROMPT = "Extract the fields below from this document.";

/** Bad model output. The runner asks again, up to its attempt limit. */
export class ModelReplyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelReplyError";
  }
}

function stripFences(text: string): string {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) cleaned = cleaned.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
  return cleaned;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ModelReplyError("model response was not JSON");
  }
}

/** The first `{` to the last `}` of the reply, parsed. */
function jsonObject(text: string): unknown {
  const cleaned = stripFences(text);
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new ModelReplyError("model response was not JSON");
  return parseJson(cleaned.slice(start, end + 1));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

// Goldens from contexts and documents.

export function contextPrompt(context: string[], max: number): string {
  return (
    "Create benchmark goldens from the context. " +
    `Return a JSON array of at most ${max} objects ` +
    'with string keys "input" and "expected_output". ' +
    "Use only the context.\n\nContext:\n" +
    context.join("\n")
  );
}

export function parseGoldens(reply: string, limit: number): Array<{ input: string; expectedOutput: string }> {
  const parsed = parseJson(stripFences(reply));
  const rows = isRecord(parsed) ? parsed.goldens : parsed;
  if (!Array.isArray(rows)) throw new ModelReplyError("model response was not a JSON list");
  const goldens: Array<{ input: string; expectedOutput: string }> = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const input = text(row.input);
    if (input && typeof row.expected_output === "string") {
      goldens.push({ input, expectedOutput: row.expected_output.trim() });
    }
    if (goldens.length >= limit) break;
  }
  if (goldens.length === 0) throw new ModelReplyError("model response contained no goldens");
  return goldens;
}

/**
 * One entry per task, in task order: null where the model left a question out. Each reply names its
 * task, so a missing question never hands its passages to the next one; unnumbered replies go by place.
 */
export function parseTaskGoldens(reply: string, count: number): Array<{ input: string; expectedOutput: string } | null> {
  const parsed = parseJson(stripFences(reply));
  const rows = isRecord(parsed) ? parsed.goldens : parsed;
  if (!Array.isArray(rows)) throw new ModelReplyError("model response was not a JSON list");
  const goldens = new Array<{ input: string; expectedOutput: string } | null>(count).fill(null);
  const numbered = rows.some((row) => isRecord(row) && row.task !== undefined);
  rows.forEach((row, index) => {
    if (!isRecord(row)) return;
    const place = numbered ? Number(row.task) - 1 : index;
    const input = text(row.input);
    if (!Number.isInteger(place) || place < 0 || place >= count || goldens[place]) return;
    if (input && typeof row.expected_output === "string") goldens[place] = { input, expectedOutput: row.expected_output.trim() };
  });
  if (goldens.every((golden) => golden === null)) throw new ModelReplyError("model response contained no goldens");
  return goldens;
}

// Starter cases from one example prompt.

export function casePrompt(
  prompt: string,
  context: string | undefined,
  taskLabel: string | undefined,
  count: number,
  existing: readonly string[] = [],
): string {
  const task = taskLabel ? `The task type is: ${taskLabel}.\n` : "";
  const shared = context ? `\nContext every case shares:\n${context}\n` : "";
  const written = existing.length > 0 ? `\nInputs already written, not to be repeated or reworded:\n${existing.map((text) => `- ${text}`).join("\n")}\n` : "";
  return (
    "You write test cases for comparing AI models on one task.\n" +
    task +
    `Here is an example input the user sends to the model. Write ${count} NEW inputs for the same task: ` +
    "vary the topic, difficulty and edge cases, and keep the same style and format as the example. " +
    "Do not repeat the example.\n" +
    "For each input, write the answer a careful expert would give. It is the reference a grader compares " +
    "model answers against, so make it correct and complete, without filler.\n" +
    'Return JSON {"cases": [{"input": "...", "expected": "..."}]} and nothing else.\n\n' +
    `Example input:\n${prompt}\n${shared}${written}`
  );
}

export function parseCases(reply: string, limit: number): SynthesisDraft[] {
  const parsed = jsonObject(reply);
  const rows = isRecord(parsed) ? parsed.cases : undefined;
  if (!Array.isArray(rows)) throw new ModelReplyError("model response held no cases");
  const cases: SynthesisDraft[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const input = text(row.input);
    const expected = text(row.expected);
    if (input && expected) cases.push({ input, expectedOutput: expected });
    if (cases.length >= limit) break;
  }
  if (cases.length === 0) throw new ModelReplyError("model response held no usable cases");
  return cases;
}

export function mockCases(prompt: string, count: number): SynthesisDraft[] {
  const firstLine = (prompt.trim().split(/\r?\n/)[0] ?? "").slice(0, 120);
  return Array.from({ length: count }, (_, i) => ({
    input: `Variation ${i + 1} of: ${firstLine}`,
    expectedOutput: `Reference answer for variation ${i + 1}.`,
  }));
}

// Pass/fail criteria from a description of a good answer.

export function criteriaPrompt(description: string, taskLabel: string | undefined): string {
  const task = taskLabel ? `The answers come from: ${taskLabel}.\n` : "";
  return (
    "You write grading criteria for an AI evaluation.\n" +
    task +
    "Turn the user's description of a good answer into 5 to 10 pass/fail criteria.\n" +
    "Each criterion is one short sentence a grader can check by reading only the answer, " +
    "starts with a verb (for example 'Names', 'Cites', 'Stays under'), and tests one thing.\n" +
    "Keep the user's own requirements; add only what any good answer to this task needs.\n" +
    'Return JSON {"criteria": ["..."]} and nothing else.\n\n' +
    `Description of a good answer:\n${description}`
  );
}

export function parseCriteria(reply: string): string[] {
  const parsed = jsonObject(reply);
  const criteria = criteriaList(isRecord(parsed) ? parsed.criteria : undefined).slice(0, MAX_DRAFTED_CRITERIA);
  if (criteria.length < MIN_CRITERIA) throw new ModelReplyError("model response held too few criteria");
  return criteria;
}

/** One criterion per sentence of the description, plus two any answer needs. */
export function mockCriteria(description: string): string[] {
  const sentences = description.split(/[.;\n]+/).map((part) => part.trim()).filter(Boolean);
  return criteriaList([
    ...sentences.map((sentence) => `Meets this requirement: ${sentence}`),
    "Answers the question that was asked",
    "Contains no claims that contradict the sources it gives",
  ]).slice(0, MAX_DRAFTED_CRITERIA);
}

// Field values read from document images.

const FIELD_HINTS: Record<string, string> = {
  text: "text",
  number: "a number",
  money: "an amount as printed, e.g. $12.50",
  date: "a date as YYYY-MM-DD",
  list: 'a list; use objects for line items, e.g. {"name": ..., "price": ...}',
};

export function prefillPrompt(extractionPrompt: string | undefined, fields: DatasetField[]): string {
  const keys = fields.map((field) => `- ${field.name}: ${FIELD_HINTS[field.type] ?? "text"}`).join("\n");
  return (
    `${(extractionPrompt || DEFAULT_EXTRACTION_PROMPT).trim()}\n\n` +
    "Return only a JSON object with these keys. Use null for a field the document does not show.\n" +
    keys
  );
}

/**
 * The schema's fields from the model's JSON reply; other keys are dropped. `null` is kept: the model
 * says the document doesn't show the field, so a benchmark answer that invents one is wrong.
 */
export function parseFields(reply: string, fields: DatasetField[]): Record<string, unknown> {
  const parsed = jsonObject(reply);
  if (!isRecord(parsed)) throw new ModelReplyError("model reply was not a JSON object");
  const values: Record<string, unknown> = {};
  for (const field of fields) {
    if (parsed[field.name] !== undefined) values[field.name] = parsed[field.name];
  }
  return values;
}

/** Stable placeholder values so the labelling flow can be tried without a model. */
export function mockFields(fields: DatasetField[], seed: string): Record<string, unknown> {
  const n = parseInt(createHash("sha256").update(seed).digest("hex").slice(0, 6), 16);
  const pad = (value: number) => String(value).padStart(2, "0");
  const values: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === "number") values[field.name] = n % 100;
    else if (field.type === "money") values[field.name] = `$${(n % 90) + 10}.${pad(n % 100)}`;
    else if (field.type === "date") values[field.name] = `2026-${pad((n % 12) + 1)}-${pad((n % 28) + 1)}`;
    else if (field.type === "list") {
      values[field.name] = [0, 1].map((i) => ({ name: `Item ${i + 1}`, price: `${((n >> i) % 20) + 1}.00` }));
    } else values[field.name] = `Mock ${field.name}`;
  }
  return values;
}
