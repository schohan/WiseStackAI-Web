/**
 * Changes a person makes to generated questions before they are saved. Pure, and free of Node
 * imports, so the review screen and the server share one set of rules.
 */
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";

/** What a model should say when its passages don't hold the answer. */
export const UNANSWERABLE_REFERENCE = "The provided context does not contain the answer.";

/** Longest question or answer the review accepts. */
export const REVIEW_TEXT_MAX = 20_000;
export const REVIEW_NAME_MAX = 200;
export const REVIEW_DESCRIPTION_MAX = 2_000;

/** What changed in one question. Absent parts stay as they are. */
export interface ReviewEdit {
  id: string;
  question?: string;
  answer?: string;
  answerable?: boolean;
  removed?: boolean;
}

export interface ReviewPatch {
  edits: ReviewEdit[];
  name?: string;
  description?: string;
}

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

/** A patch from a request body, or why it can't be used. */
export function parseReviewPatch(body: Record<string, unknown>): ReviewPatch | { error: string } {
  if (body.name !== undefined && !isText(body.name, REVIEW_NAME_MAX)) return { error: `Keep the name under ${REVIEW_NAME_MAX} characters` };
  if (body.description !== undefined && !isText(body.description, REVIEW_DESCRIPTION_MAX)) {
    return { error: `Keep the description under ${REVIEW_DESCRIPTION_MAX.toLocaleString()} characters` };
  }
  const raw = body.edits ?? [];
  if (!Array.isArray(raw)) return { error: "edits must be an array" };
  const edits: ReviewEdit[] = [];
  for (const item of raw as Array<Record<string, unknown> | null>) {
    if (!item || typeof item !== "object" || typeof item.id !== "string") return { error: "each edit needs the question's id" };
    const { id, question, answer, answerable, removed } = item;
    for (const value of [question, answer]) {
      if (value !== undefined && !isText(value, REVIEW_TEXT_MAX)) {
        return { error: `Keep each question and answer under ${REVIEW_TEXT_MAX.toLocaleString()} characters` };
      }
    }
    for (const value of [answerable, removed]) {
      if (value !== undefined && typeof value !== "boolean") return { error: "answerable and removed must be true or false" };
    }
    edits.push({
      id,
      ...(question !== undefined ? { question: question as string } : {}),
      ...(answer !== undefined ? { answer: answer as string } : {}),
      ...(answerable !== undefined ? { answerable: answerable as boolean } : {}),
      ...(removed !== undefined ? { removed: removed as boolean } : {}),
    });
  }
  return {
    edits,
    ...(body.name !== undefined ? { name: body.name as string } : {}),
    ...(body.description !== undefined ? { description: body.description as string } : {}),
  };
}

/** The drafts with `edits` made to them. Edits to questions that aren't there are ignored. */
export function applyReviewEdits(
  samples: GoldenDatasetSample[],
  removedIds: readonly string[],
  edits: readonly ReviewEdit[],
): { samples: GoldenDatasetSample[]; removedIds: string[] } {
  const byId = new Map(samples.map((sample) => [sample.id, sample]));
  const removed = new Set(removedIds);
  for (const edit of edits) {
    const sample = byId.get(edit.id);
    if (!sample) continue;
    byId.set(edit.id, {
      ...sample,
      ...(edit.question !== undefined ? { input: edit.question } : {}),
      ...(edit.answer !== undefined ? { expected: { type: "equals" as const, value: edit.answer } } : {}),
      ...(edit.answerable !== undefined ? { answerable: edit.answerable } : {}),
    });
    if (edit.removed === true) removed.add(edit.id);
    if (edit.removed === false) removed.delete(edit.id);
  }
  return { samples: samples.map((sample) => byId.get(sample.id)!), removedIds: [...removed] };
}

/**
 * A reviewed question as its dataset stores it. `reference` is what the judges compare with, so it
 * always repeats the expected answer; a blank answer expects nothing, so those scores are skipped.
 */
export function finishReviewed(sample: GoldenDatasetSample): GoldenDatasetSample {
  const { reference, referenceContexts, ...rest } = sample;
  const finished: GoldenDatasetSample = {
    ...rest,
    ...(typeof sample.input === "string" ? { input: sample.input.trim() } : {}),
  };
  const { expected } = sample;
  if (expected.type === "equals" && typeof expected.value === "string") {
    const answer = expected.value.trim();
    if (!answer) finished.expected = { type: "contains", value: [] };
    else {
      finished.expected = { type: "equals", value: answer };
      if (sample.kind === "rag" || reference !== undefined) finished.reference = answer;
    }
  } else if (reference !== undefined) {
    finished.reference = reference;
  }
  // No passage holds the answer to a question that can't be answered.
  if (sample.answerable === false) finished.questionType = "unanswerable";
  else {
    if (referenceContexts) finished.referenceContexts = referenceContexts;
    if (sample.answerable === true && sample.questionType === "unanswerable") finished.questionType = "lookup";
  }
  return finished;
}
