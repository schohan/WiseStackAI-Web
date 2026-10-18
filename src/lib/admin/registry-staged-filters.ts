import type { ModelFilters } from "../features/model-registry/workflows/catalog/model-registry.schema";

export interface BulkPromoteFilters {
  search?: string;
  capabilities?: string[];
  status?: ModelFilters["status"];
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

  if (typeof body.search === "string" && body.search.trim()) {
    filters.search = body.search.trim();
  }

  if (Array.isArray(body.capabilities)) {
    const caps = body.capabilities.filter((c): c is string => typeof c === "string");
    if (caps.length) filters.capabilities = caps;
  }

  if (
    typeof body.status === "string" &&
    MODEL_STATUSES.has(body.status)
  ) {
    filters.status = body.status as BulkPromoteFilters["status"];
  }

  return filters;
}
