export type ExecutionPlaneErrorBody = {
  code?: string;
  issues?: unknown;
  contract?: string;
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

/**
 * Error JSON from the Python service is `{ detail: { error, ... } }`.
 * The Node mock sends the same fields at the top level.
 */
export function executionPlaneError(body: unknown): ExecutionPlaneErrorBody {
  const top = asRecord(body) ?? {};
  const detail = asRecord(top.detail);
  const source = detail ?? top;
  const code = typeof source.error === "string" ? source.error : undefined;
  const contract = typeof source.contract === "string" ? source.contract : undefined;
  const issues =
    source.issues !== undefined ? source.issues : Array.isArray(top.detail) ? top.detail : undefined;
  return { code, issues, contract };
}
