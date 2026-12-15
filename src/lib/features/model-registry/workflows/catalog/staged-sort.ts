export interface StagedRowSortFields {
  displayName: string;
  providerName: string;
  inferenceId: string;
  status: string;
  fetchedAt: string;
  hasInferenceModel: boolean;
}

export const STAGED_SORT_KEYS = new Set([
  "displayName",
  "providerName",
  "inferenceId",
  "status",
  "fetchedAt",
  "hasInferenceModel",
]);

export function normalizeStagedSortKey(sort: string | undefined): string {
  if (sort && STAGED_SORT_KEYS.has(sort)) return sort;
  return "displayName";
}

export function compareStagedRows(
  a: StagedRowSortFields,
  b: StagedRowSortFields,
  sort: string,
  order: "asc" | "desc",
): number {
  const dir = order === "desc" ? -1 : 1;
  let cmp = 0;

  switch (sort) {
    case "providerName":
      cmp = a.providerName.localeCompare(b.providerName);
      break;
    case "inferenceId":
      cmp = a.inferenceId.localeCompare(b.inferenceId);
      break;
    case "status":
      cmp = a.status.localeCompare(b.status);
      break;
    case "fetchedAt":
      cmp = new Date(a.fetchedAt).getTime() - new Date(b.fetchedAt).getTime();
      break;
    case "hasInferenceModel":
      cmp = Number(a.hasInferenceModel) - Number(b.hasInferenceModel);
      break;
    case "displayName":
    default:
      cmp = a.displayName.localeCompare(b.displayName);
      break;
  }

  if (cmp === 0) {
    cmp = a.displayName.localeCompare(b.displayName);
  }

  return cmp * dir;
}

export function sortStagedRows<T extends StagedRowSortFields>(
  rows: T[],
  sort: string | undefined,
  order: "asc" | "desc" = "asc",
): T[] {
  const sortKey = normalizeStagedSortKey(sort);
  return [...rows].sort((a, b) => compareStagedRows(a, b, sortKey, order));
}
