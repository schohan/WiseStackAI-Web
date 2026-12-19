import type { GoldenDatasetSample } from "./golden-dataset.schema";

function strings(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object") return Object.values(value).flatMap(strings);
  return [String(value)];
}

/** True when the case's id, input, context, expected answer or tags contain `query`, ignoring case. */
export function caseMatches(sample: GoldenDatasetSample, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return strings([
    sample.id,
    sample.input,
    sample.context,
    sample.expected,
    sample.reference,
    sample.referenceContexts,
    sample.tags,
  ]).some((text) => text.toLowerCase().includes(needle));
}
