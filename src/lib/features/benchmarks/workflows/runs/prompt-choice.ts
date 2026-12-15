import { ObjectId } from "mongodb";
import type { BenchmarkPromptChoice } from "./benchmark.schema";

/** The chosen prompt is not one this benchmark can send: another project's, deleted, or a missing version. */
export class BenchmarkPromptChoiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BenchmarkPromptChoiceError";
  }
}

/**
 * `promptChoice` from a request body. Undefined when absent (leave as is), null for "no prompt",
 * or "invalid" for anything else that isn't `{ templateId, version }`.
 */
export function readPromptChoice(raw: unknown): BenchmarkPromptChoice | null | undefined | "invalid" {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return "invalid";
  const { templateId, version } = raw as Record<string, unknown>;
  if (typeof templateId !== "string" || !ObjectId.isValid(templateId)) return "invalid";
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return "invalid";
  return { templateId, version };
}

/** True when the two choices name the same prompt version (null and undefined both mean none). */
export function samePromptChoice(
  a: BenchmarkPromptChoice | null | undefined,
  b: BenchmarkPromptChoice | null | undefined,
): boolean {
  if (!a || !b) return !a && !b;
  return a.templateId === b.templateId && a.version === b.version;
}
