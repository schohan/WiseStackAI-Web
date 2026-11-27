import type { ModelFilters } from "../features/model-registry/workflows/catalog/model-registry.schema";

export interface BulkPromoteFilters {
  search?: string;
  capabilities?: string[];
  /** Provider slug, or a provider document id. */
  provider?: string;
  sourceId?: string;
  runId?: string;
  review?: string;
  fetchedFrom?: string;
  fetchedTo?: string;
  status?: ModelFilters["status"];
}

export interface StagedProviderOption {
  slug: string;
  name: string;
  count: number;
}

export interface StagedProviderRow {
  providerSlug: string;
  providerName: string;
}

/** Map a filter value to a provider slug. 24-char hex ids resolve through the provider map. */
export function resolveStagedProviderSlug(
  provider: string | undefined,
  providersById: ReadonlyMap<string, { slug: string }>,
): string {
  const value = provider?.trim() ?? "";
  if (!value) return "";
  if (/^[a-f0-9]{24}$/i.test(value)) {
    return providersById.get(value)?.slug ?? value;
  }
  return value;
}

export function stagedRowMatchesProvider(
  row: StagedProviderRow,
  providerSlug: string,
): boolean {
  if (!providerSlug) return true;
  return row.providerSlug === providerSlug;
}

/** Provider facet counts. Pass `selected` so a chosen provider stays visible at count 0. */
export function summarizeStagedProviders(
  rows: readonly StagedProviderRow[],
  selected?: { slug: string; name?: string },
): StagedProviderOption[] {
  const counts = new Map<string, StagedProviderOption>();
  for (const row of rows) {
    const existing = counts.get(row.providerSlug);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(row.providerSlug, {
        slug: row.providerSlug,
        name: row.providerName,
        count: 1,
      });
    }
  }

  if (selected?.slug && !counts.has(selected.slug)) {
    counts.set(selected.slug, {
      slug: selected.slug,
      name: selected.name?.trim() || selected.slug,
      count: 0,
    });
  }

  return [...counts.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug),
  );
}

const MODEL_STATUSES = new Set([
  "active",
  "deprecated",
  "preview",
  "inactive",
]);

export function parseStagedModelFiltersFromSearchParams(
  url: URL,
): ModelFilters {
  const filters: ModelFilters = {};

  const search = url.searchParams.get("search");
  if (search) filters.search = search;

  const status = url.searchParams.get("status");
  if (status && MODEL_STATUSES.has(status)) {
    filters.status = status as ModelFilters["status"];
  }

  const provider = url.searchParams.get("provider");
  if (provider) filters.provider = provider;

  for (const key of ["sourceId", "runId", "review"] as const) {
    const value = url.searchParams.get(key)?.trim();
    if (value) filters[key] = value;
  }

  const limit = url.searchParams.get("limit");
  if (limit) filters.limit = Number(limit);

  const offset = url.searchParams.get("offset");
  if (offset) filters.offset = Number(offset);

  const capabilities = url.searchParams.getAll("capability");
  if (capabilities.length) filters.capabilities = capabilities;

  const sort = url.searchParams.get("sort");
  if (sort) filters.sort = sort;

  const order = url.searchParams.get("order");
  if (order === "asc" || order === "desc") filters.order = order;

  const fetchedFrom = url.searchParams.get("fetchedFrom");
  if (fetchedFrom) filters.fetchedFrom = fetchedFrom;

  const fetchedTo = url.searchParams.get("fetchedTo");
  if (fetchedTo) filters.fetchedTo = fetchedTo;

  return filters;
}

export function parseBulkPromoteFiltersFromBody(
  body: Record<string, unknown>,
): BulkPromoteFilters {
  const filters: BulkPromoteFilters = {};

  for (const key of ["sourceId", "runId", "review", "fetchedFrom", "fetchedTo"] as const) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) filters[key] = value.trim();
  }

  if (typeof body.search === "string" && body.search.trim()) {
    filters.search = body.search.trim();
  }

  if (Array.isArray(body.capabilities)) {
    const caps = body.capabilities.filter((c): c is string => typeof c === "string");
    if (caps.length) filters.capabilities = caps;
  }

  if (typeof body.provider === "string" && body.provider.trim()) {
    filters.provider = body.provider.trim();
  }

  if (
    typeof body.status === "string" &&
    MODEL_STATUSES.has(body.status)
  ) {
    filters.status = body.status as BulkPromoteFilters["status"];
  }

  return filters;
}
