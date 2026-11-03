import type { ExpectedAssertion } from "../golden-dataset.schema";

/** Render a JSON value as a single preview cell. */
export function jsonPreviewText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value == null) return "";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Render a typed expected assertion as the reference answer shown in previews. */
export function expectedPreviewText(expected: ExpectedAssertion | null | undefined): string {
  if (!expected) return "";
  if (expected.type === "matches") return expected.pattern;
  if (expected.type === "json_schema") return jsonPreviewText(expected.schema);
  return jsonPreviewText(expected.value);
}
