export function formatPromoteAuditSummary(input: {
  mode: "create" | "update" | "unchanged";
  inferenceId: string;
  changedFields?: string[];
}): string {
  if (input.mode === "create") return `Created ${input.inferenceId}`;
  if (input.mode === "update") {
    const fields = input.changedFields?.filter(Boolean) ?? [];
    if (fields.length === 0) return `Updated ${input.inferenceId}`;
    return `Updated ${input.inferenceId} (${fields.join(", ")})`;
  }
  return `Unchanged ${input.inferenceId}`;
}

export function formatBulkPromoteAuditSummary(input: {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  failed: number;
}): string {
  return [
    `${input.created} created`,
    `${input.updated} updated`,
    `${input.unchanged} unchanged`,
    `${input.skipped} skipped`,
    `${input.failed} failed`,
  ].join(", ");
}
