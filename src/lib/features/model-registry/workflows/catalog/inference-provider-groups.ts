import { INFERENCE_SYNTHETIC_ID_PREFIX } from "./inference-model.schema";
import {
  computeRegistryCapabilityCounts,
  registryCapabilityMatchesFilter,
} from "./registry-capabilities";

export interface InferenceProviderCapabilityCount {
  label: string;
  count: number;
}

export interface InferenceProviderGroup {
  providerPrefix: string;
  providerLabel: string;
  count: number;
  capabilities: InferenceProviderCapabilityCount[];
}

export interface InferenceProviderGroupInput {
  inferenceId: string;
  providerLabel: string;
  capabilities: string[];
}

/** OpenRouter provider slug (`openai` in `openai/gpt-4o`), used as the group key. */
export function providerPrefixFromInferenceId(inferenceId: string): string {
  if (inferenceId.startsWith(INFERENCE_SYNTHETIC_ID_PREFIX)) {
    return INFERENCE_SYNTHETIC_ID_PREFIX.slice(0, -1);
  }
  const slash = inferenceId.indexOf("/");
  if (slash > 0) return inferenceId.slice(0, slash);
  return inferenceId.trim() || "unknown";
}

/**
 * Faceted capability counts stay on the unfiltered set (search already applied).
 * Selected capabilities then narrow the rows with AND matching.
 */
export function applyInferenceCapabilityFilters<T extends { capabilities: string[] }>(
  rows: ReadonlyArray<T>,
  capabilityFilters: readonly string[] = [],
): { rows: T[]; capabilityCounts: Record<string, number> } {
  const capabilityCounts = computeRegistryCapabilityCounts(rows);
  if (!capabilityFilters.length) {
    return { rows: [...rows], capabilityCounts };
  }
  return {
    rows: rows.filter((row) =>
      registryCapabilityMatchesFilter(row.capabilities, [...capabilityFilters]),
    ),
    capabilityCounts,
  };
}

/**
 * Group inference models by provider. Provider `count` is distinct models.
 * Capability counts can sum higher because one model may match several capabilities.
 */
export function summarizeInferenceProviders(
  rows: ReadonlyArray<InferenceProviderGroupInput>,
): InferenceProviderGroup[] {
  const groups = new Map<
    string,
    { providerLabel: string; rows: InferenceProviderGroupInput[] }
  >();

  for (const row of rows) {
    const providerPrefix = providerPrefixFromInferenceId(row.inferenceId);
    const existing = groups.get(providerPrefix);
    if (existing) {
      existing.rows.push(row);
    } else {
      groups.set(providerPrefix, { providerLabel: row.providerLabel, rows: [row] });
    }
  }

  const providers: InferenceProviderGroup[] = [];
  for (const [providerPrefix, group] of groups) {
    const counts = computeRegistryCapabilityCounts(
      group.rows.map((row) => ({ capabilities: row.capabilities })),
    );
    const capabilities = Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    providers.push({
      providerPrefix,
      providerLabel: group.providerLabel,
      count: group.rows.length,
      capabilities,
    });
  }

  providers.sort(
    (a, b) => b.count - a.count || a.providerLabel.localeCompare(b.providerLabel),
  );
  return providers;
}

export interface AdminInferenceSortable {
  name: string;
  updatedAt?: string;
  firstPromotedAt?: string;
}

export function sortAdminInferenceRows<T extends AdminInferenceSortable>(
  rows: T[],
  sort: string | undefined,
  order: "asc" | "desc" = "asc",
): T[] {
  const dir = order === "desc" ? -1 : 1;
  const sortKey = sort === "updatedAt" || sort === "firstPromotedAt" ? sort : "name";

  return [...rows].sort((a, b) => {
    let cmp = 0;
    if (sortKey === "updatedAt" || sortKey === "firstPromotedAt") {
      cmp = compareOptionalIso(a[sortKey], b[sortKey], dir);
    } else {
      cmp = a.name.localeCompare(b.name) * dir;
    }
    if (cmp === 0) cmp = a.name.localeCompare(b.name);
    return cmp;
  });
}

function compareOptionalIso(
  a: string | undefined,
  b: string | undefined,
  dir: number,
): number {
  const at = a ? Date.parse(a) : Number.NaN;
  const bt = b ? Date.parse(b) : Number.NaN;
  const aOk = Number.isFinite(at);
  const bOk = Number.isFinite(bt);
  if (!aOk && !bOk) return 0;
  if (!aOk) return 1;
  if (!bOk) return -1;
  return (at - bt) * dir;
}
