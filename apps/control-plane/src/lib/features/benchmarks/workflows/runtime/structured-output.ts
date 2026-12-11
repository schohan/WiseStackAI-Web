/** A small JSON Schema subset, enough to check structured-output answers without a dependency. */
import { InferenceError } from "./inference-error";

type Schema = Record<string, unknown>;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const TYPE_CHECKS: Record<string, (value: unknown) => boolean> = {
  object: isObject,
  array: Array.isArray,
  string: (value) => typeof value === "string",
  number: (value) => typeof value === "number",
  integer: (value) => typeof value === "number" && Number.isInteger(value),
  boolean: (value) => typeof value === "boolean",
  null: (value) => value === null,
};

/** Throws a permanent `InferenceError` when the answer is not JSON or breaks the schema. */
export function validateStructuredOutput(text: string, schema: Schema): void {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new InferenceError("structured output is not valid JSON", true);
  }
  validate(value, schema, "$");
}

function validate(value: unknown, spec: Schema, path: string): void {
  const kind = spec.type;
  const check = typeof kind === "string" ? TYPE_CHECKS[kind] : undefined;
  if (check && !check(value)) throw new InferenceError(`structured output ${path} must be ${kind}`, true);
  if (isObject(value)) {
    if (Array.isArray(spec.required)) {
      const missing = spec.required.filter((key): key is string => typeof key === "string" && !(key in value));
      if (missing.length > 0) {
        throw new InferenceError(`structured output ${path} missing required field(s): ${missing.join(", ")}`, true);
      }
    }
    if (isObject(spec.properties)) {
      for (const [key, child] of Object.entries(spec.properties)) {
        if (key in value && isObject(child)) validate(value[key], child, `${path}.${key}`);
      }
    }
  }
  if (Array.isArray(value) && isObject(spec.items)) {
    value.forEach((child, index) => validate(child, spec.items as Schema, `${path}[${index}]`));
  }
}

/** The emptiest value that fits a schema: the mock model's answer to a structured-output case. */
export function structuredFixture(schema: Schema): unknown {
  switch (schema.type) {
    case "array":
      return [];
    case "string":
      return "";
    case "number":
    case "integer":
      return 0;
    case "boolean":
      return false;
    default:
      if (!isObject(schema.properties)) return {};
      return Object.fromEntries(
        Object.entries(schema.properties).flatMap(([name, child]) => (isObject(child) ? [[name, structuredFixture(child)]] : [])),
      );
  }
}
