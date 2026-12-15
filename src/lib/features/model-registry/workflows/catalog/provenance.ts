/**
 * Derived catalog provenance. Nothing here is stored; callers pass staged-model fields.
 * Freshness windows are fixed durations so the API aggregation and these helpers stay aligned.
 */

export const PROVENANCE_PRIMARY_SOURCES = ["openrouter", "direct", "unrecorded"] as const;
export type ProvenancePrimarySource = (typeof PROVENANCE_PRIMARY_SOURCES)[number];

export const PROVENANCE_DATA_QUALITIES = ["complete", "partial", "unverified"] as const;
export type ProvenanceDataQuality = (typeof PROVENANCE_DATA_QUALITIES)[number];

export const PROVENANCE_REFRESH_OUTCOMES = [
  "created",
  "updated",
  "skipped",
  "error",
  "never",
] as const;
export type ProvenanceRefreshOutcome = (typeof PROVENANCE_REFRESH_OUTCOMES)[number];

export const PROVENANCE_FRESHNESS = ["24h", "7d", "30d", "older", "never"] as const;
export type ProvenanceFreshness = (typeof PROVENANCE_FRESHNESS)[number];

export const FRESHNESS_MS = {
  h24: 24 * 60 * 60 * 1000,
  d7: 7 * 24 * 60 * 60 * 1000,
  d30: 30 * 24 * 60 * 60 * 1000,
} as const;

export const PRIMARY_SOURCE_LABELS: Record<ProvenancePrimarySource, string> = {
  openrouter: "OpenRouter",
  direct: "Direct",
  unrecorded: "Unrecorded",
};

export const DATA_QUALITY_LABELS: Record<ProvenanceDataQuality, string> = {
  complete: "Complete",
  partial: "Partial",
  unverified: "Unverified",
};

export const REFRESH_OUTCOME_LABELS: Record<ProvenanceRefreshOutcome, string> = {
  created: "Created",
  updated: "Updated",
  skipped: "Not updated",
  error: "Error",
  never: "Never",
};

export const FRESHNESS_LABELS: Record<ProvenanceFreshness, string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  older: "Older than 30 days",
  never: "Never refreshed",
};

export interface ProvenanceDirectAlias {
  connectionSlug: string;
  nativeId: string;
  fetchedAt: string | null;
}

export interface ProvenanceOpenRouterInput {
  canonicalSlug?: string | null;
  endpoints?: readonly unknown[] | null;
  endpointsFetchedAt?: Date | string | null;
}

export interface ProvenanceAnalysisInput {
  modelSlug?: string | null;
  modelDetailSourceUrl?: string | null;
  modelDetailSourceUrls?: readonly string[] | null;
  modelDetailCrawledAt?: Date | string | null;
}

export interface ProvenanceModelInput {
  primarySource?: string | null;
  identifier?: string | null;
  modelSlug?: string | null;
  openRouter?: ProvenanceOpenRouterInput | null;
  sourceAliases?: {
    direct?: {
      connectionSlug?: string | null;
      nativeId?: string | null;
      fetchedAt?: Date | string | null;
    } | null;
  } | null;
  artificialAnalysis?: ProvenanceAnalysisInput | null;
  lastRefresh?: {
    at?: Date | string | null;
    outcome?: string | null;
  } | null;
  updatedAt?: Date | string | null;
  /** When set, the live-inference row says whether a promoted copy exists. */
  promoted?: boolean;
  /** Used when the caller counted endpoints without sending the array. */
  endpointCount?: number;
}

export interface ProvenanceField {
  group: string;
  source: string;
  evidence: string;
  fetchedAt: string | null;
}

export interface ModelProvenanceSummary {
  primarySource: ProvenancePrimarySource;
  directAlias: ProvenanceDirectAlias | null;
  hasArtificialAnalysis: boolean;
  fields: ProvenanceField[];
}

export interface ProvenanceChartBar<K extends string = string> {
  key: K;
  label: string;
  count: number;
}

export interface ProvenanceListQuery {
  search?: string;
  primarySource?: ProvenancePrimarySource;
  dataQuality?: ProvenanceDataQuality;
  refreshOutcome?: ProvenanceRefreshOutcome;
  limit: number;
  offset: number;
}

const SEARCH_MAX = 200;

export function provenanceTimestamp(value: Date | string | null | undefined): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

export function classifyPrimarySource(input: ProvenanceModelInput): ProvenancePrimarySource {
  if (input.primarySource === "openrouter" || input.primarySource === "direct") {
    return input.primarySource;
  }
  return "unrecorded";
}

export function directAliasOf(input: ProvenanceModelInput): ProvenanceDirectAlias | null {
  const direct = input.sourceAliases?.direct;
  const connectionSlug = direct?.connectionSlug?.trim() ?? "";
  const nativeId = direct?.nativeId?.trim() ?? "";
  if (!connectionSlug || !nativeId) return null;
  return {
    connectionSlug,
    nativeId,
    fetchedAt: provenanceTimestamp(direct?.fetchedAt),
  };
}

export function hasArtificialAnalysis(input: ProvenanceModelInput): boolean {
  const analysis = input.artificialAnalysis;
  if (!analysis) return false;
  if (analysis.modelSlug?.trim()) return true;
  if (analysis.modelDetailSourceUrl?.trim()) return true;
  return (analysis.modelDetailSourceUrls ?? []).some((url) => url.trim().length > 0);
}

export function freshnessBucket(
  at: Date | string | null | undefined,
  now = new Date(),
): ProvenanceFreshness {
  const iso = provenanceTimestamp(at);
  if (!iso) return "never";
  const age = now.getTime() - new Date(iso).getTime();
  if (age <= FRESHNESS_MS.h24) return "24h";
  if (age <= FRESHNESS_MS.d7) return "7d";
  if (age <= FRESHNESS_MS.d30) return "30d";
  return "older";
}

export function refreshOutcomeBucket(
  outcome: string | null | undefined,
): ProvenanceRefreshOutcome {
  if (
    outcome === "created" ||
    outcome === "updated" ||
    outcome === "skipped" ||
    outcome === "error"
  ) {
    return outcome;
  }
  return "never";
}

function canonicalSourceLabel(input: ProvenanceModelInput): string {
  const primary = classifyPrimarySource(input);
  const openRouterPresent = input.openRouter != null;
  if (primary === "openrouter" || openRouterPresent) return "OpenRouter";
  const alias = directAliasOf(input);
  if (alias) return alias.connectionSlug;
  if (primary === "direct") return "Direct host";
  return "Unrecorded";
}

function identityEvidence(input: ProvenanceModelInput): string {
  return (
    input.openRouter?.canonicalSlug?.trim() ||
    input.modelSlug?.trim() ||
    input.identifier?.trim() ||
    "—"
  );
}

function endpointCountOf(input: ProvenanceModelInput): number {
  if (Array.isArray(input.openRouter?.endpoints)) return input.openRouter.endpoints.length;
  if (typeof input.endpointCount === "number" && input.endpointCount > 0) {
    return input.endpointCount;
  }
  return 0;
}

export function buildProvenanceFields(input: ProvenanceModelInput): ProvenanceField[] {
  const alias = directAliasOf(input);
  const fields: ProvenanceField[] = [
    {
      group: "Canonical identity, context, and list pricing",
      source: canonicalSourceLabel(input),
      evidence: identityEvidence(input),
      fetchedAt: provenanceTimestamp(input.lastRefresh?.at) ?? provenanceTimestamp(input.updatedAt),
    },
  ];

  if (alias) {
    fields.push({
      group: "Native host id",
      source: alias.connectionSlug,
      evidence: alias.nativeId,
      fetchedAt: alias.fetchedAt,
    });
  }

  if (hasArtificialAnalysis(input)) {
    const analysis = input.artificialAnalysis;
    const slug = analysis?.modelSlug?.trim() ?? "";
    const urls = [
      analysis?.modelDetailSourceUrl?.trim() ?? "",
      ...(analysis?.modelDetailSourceUrls ?? []).map((url) => url.trim()),
    ].filter((url) => url.length > 0);
    const uniqueUrls = [...new Set(urls)];
    fields.push({
      group: "Leaderboard scores, speed, and pricing summary",
      source: "Artificial Analysis",
      evidence: [slug, uniqueUrls[0]].filter(Boolean).join(" · ") || "Enrichment present",
      fetchedAt: provenanceTimestamp(analysis?.modelDetailCrawledAt),
    });
  }

  const endpoints = endpointCountOf(input);
  if (endpoints > 0) {
    fields.push({
      group: "Endpoint and hosting quotes",
      source: "OpenRouter",
      evidence: endpoints === 1 ? "1 endpoint" : `${endpoints} endpoints`,
      fetchedAt: provenanceTimestamp(input.openRouter?.endpointsFetchedAt),
    });
  }

  fields.push({
    group: "Live inference copy",
    source: input.promoted ? "Inference catalog" : "Not promoted",
    evidence: input.promoted ? "Promoted" : "No inference row",
    fetchedAt: null,
  });

  return fields;
}

export function summarizeModelProvenance(input: ProvenanceModelInput): ModelProvenanceSummary {
  return {
    primarySource: classifyPrimarySource(input),
    directAlias: directAliasOf(input),
    hasArtificialAnalysis: hasArtificialAnalysis(input),
    fields: buildProvenanceFields(input),
  };
}

export function chartBars<K extends string>(
  keys: readonly K[],
  labels: Record<K, string>,
  counts: Partial<Record<K, number>>,
): ProvenanceChartBar<K>[] {
  return keys.map((key) => ({
    key,
    label: labels[key],
    count: counts[key] ?? 0,
  }));
}

export function isProvenancePrimarySource(value: string): value is ProvenancePrimarySource {
  return (PROVENANCE_PRIMARY_SOURCES as readonly string[]).includes(value);
}

export function isProvenanceDataQuality(value: string): value is ProvenanceDataQuality {
  return (PROVENANCE_DATA_QUALITIES as readonly string[]).includes(value);
}

export function isProvenanceRefreshOutcome(value: string): value is ProvenanceRefreshOutcome {
  return (PROVENANCE_REFRESH_OUTCOMES as readonly string[]).includes(value);
}

export function parseProvenanceListQuery(params: URLSearchParams): ProvenanceListQuery {
  const limitRaw = Number(params.get("limit") ?? 20);
  const offsetRaw = Number(params.get("offset") ?? 0);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 100) : 20;
  const offset = Number.isFinite(offsetRaw) ? Math.max(Math.trunc(offsetRaw), 0) : 0;
  const search = (params.get("search") ?? "").trim().slice(0, SEARCH_MAX);
  const primarySource = params.get("primarySource") ?? "";
  const dataQuality = params.get("dataQuality") ?? "";
  const refreshOutcome = params.get("refreshOutcome") ?? "";

  return {
    ...(search ? { search } : {}),
    ...(isProvenancePrimarySource(primarySource) ? { primarySource } : {}),
    ...(isProvenanceDataQuality(dataQuality) ? { dataQuality } : {}),
    ...(isProvenanceRefreshOutcome(refreshOutcome) ? { refreshOutcome } : {}),
    limit,
    offset,
  };
}

export function escapeProvenanceSearch(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
