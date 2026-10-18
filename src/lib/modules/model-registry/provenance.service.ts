import { type Db, type Document, ObjectId } from "mongodb";
import { ProviderConnectionRepository } from "../../features/model-ingestion/workflows/source-management/provider-connection.repository";
import { toProviderConnectionView } from "../../features/model-ingestion/workflows/source-management/provider-connection.view";
import type { ProviderConnectionAdapter } from "../../features/model-ingestion/workflows/source-management/provider-connection.schema";
import { REGISTRY_REFRESH_JOBS_COLLECTION } from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema";
import type { RegistryRefreshJobDocument } from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema";
import { INFERENCE_MODELS_COLLECTION } from "./inference-model.schema";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
} from "./model-registry.schema";
import {
  chartBars,
  DATA_QUALITY_LABELS,
  escapeProvenanceSearch,
  FRESHNESS_LABELS,
  FRESHNESS_MS,
  PRIMARY_SOURCE_LABELS,
  PROVENANCE_DATA_QUALITIES,
  PROVENANCE_FRESHNESS,
  PROVENANCE_PRIMARY_SOURCES,
  PROVENANCE_REFRESH_OUTCOMES,
  REFRESH_OUTCOME_LABELS,
  provenanceTimestamp,
  refreshOutcomeBucket,
  summarizeModelProvenance,
  type ModelProvenanceSummary,
  type ProvenanceChartBar,
  type ProvenanceDataQuality,
  type ProvenanceDirectAlias,
  type ProvenanceFreshness,
  type ProvenanceListQuery,
  type ProvenancePrimarySource,
  type ProvenanceRefreshOutcome,
} from "./provenance";

export interface ProvenanceTotals {
  staged: number;
  openrouter: number;
  direct: number;
  unrecorded: number;
  withArtificialAnalysis: number;
  withDirectAlias: number;
  promoted: number;
}

export interface ProvenanceOverview {
  totals: ProvenanceTotals;
  charts: {
    primarySource: ProvenanceChartBar<ProvenancePrimarySource>[];
    dataQuality: ProvenanceChartBar<ProvenanceDataQuality | "other">[];
    refreshOutcome: ProvenanceChartBar<ProvenanceRefreshOutcome>[];
    freshness: ProvenanceChartBar<ProvenanceFreshness>[];
  };
}

export interface ProvenanceSourceJob {
  id: string;
  status: string;
  modelsCreated: number;
  modelsUpdated: number;
  modelsSkipped: number;
  errorCount: number;
}

export interface ProvenanceSourceRow {
  id: string;
  name: string;
  slug: string;
  adapter: ProviderConnectionAdapter;
  status: string;
  credentialSource: string;
  lastRefreshAt: string | null;
  lastRefreshJobId: string | null;
  modelsOwned: number;
  modelsAliased: number;
  artificialAnalysisMatches: number | null;
  lastJob: ProvenanceSourceJob | null;
}

export interface ProvenanceModelRow {
  id: string;
  displayName: string;
  identifier: string;
  providerName: string;
  providerSlug: string;
  primarySource: ProvenancePrimarySource;
  directAlias: ProvenanceDirectAlias | null;
  dataQuality: string;
  lastRefresh: {
    at: string;
    outcome: string;
  } | null;
  hasArtificialAnalysis: boolean;
  promoted: boolean;
  fields: ModelProvenanceSummary["fields"];
}

export interface ProvenancePage {
  overview: ProvenanceOverview;
  sources: ProvenanceSourceRow[];
  models: ProvenanceModelRow[];
  total: number;
  limit: number;
  offset: number;
}

interface TotalsDoc {
  staged: number;
  openrouter: number;
  direct: number;
  unrecorded: number;
  withArtificialAnalysis: number;
  withDirectAlias: number;
  qualityComplete: number;
  qualityPartial: number;
  qualityUnverified: number;
  qualityOther: number;
  outcomeCreated: number;
  outcomeUpdated: number;
  outcomeSkipped: number;
  outcomeError: number;
  outcomeNever: number;
  fresh24h: number;
  fresh7d: number;
  fresh30d: number;
  freshOlder: number;
  freshNever: number;
}

interface SourceGroup {
  _id: { primary: string; alias: string };
  count: number;
}

interface ListedModel {
  _id: ObjectId;
  displayName?: string;
  identifier?: string;
  modelSlug?: string | null;
  primarySource?: string | null;
  dataQuality?: string | null;
  updatedAt?: Date | string | null;
  hasOpenRouter?: boolean;
  canonicalSlug?: string | null;
  endpointCount?: number;
  endpointsFetchedAt?: Date | string | null;
  sourceAliases?: {
    direct?: {
      connectionSlug?: string | null;
      nativeId?: string | null;
      fetchedAt?: Date | string | null;
    } | null;
  } | null;
  artificialAnalysis?: {
    modelSlug?: string | null;
    modelDetailSourceUrl?: string | null;
    modelDetailSourceUrls?: string[] | null;
    modelDetailCrawledAt?: Date | string | null;
  } | null;
  lastRefresh?: { at?: Date | string | null; outcome?: string | null } | null;
  provider?: { name?: string; slug?: string } | null;
}

function countWhen(field: string, value: string): Document {
  return { $sum: { $cond: [{ $eq: [`$${field}`, value] }, 1, 0] } };
}

function primaryKeyExpr(): Document {
  return {
    $cond: [
      { $in: ["$primarySource", ["openrouter", "direct"]] },
      "$primarySource",
      "unrecorded",
    ],
  };
}

function qualityKeyExpr(): Document {
  return {
    $switch: {
      branches: [
        { case: { $eq: ["$dataQuality", "complete"] }, then: "complete" },
        { case: { $eq: ["$dataQuality", "partial"] }, then: "partial" },
        { case: { $in: ["$dataQuality", [null, "", "unverified"]] }, then: "unverified" },
      ],
      default: "other",
    },
  };
}

function outcomeKeyExpr(): Document {
  return {
    $switch: {
      branches: [
        { case: { $eq: ["$lastRefresh.outcome", "created"] }, then: "created" },
        { case: { $eq: ["$lastRefresh.outcome", "updated"] }, then: "updated" },
        { case: { $eq: ["$lastRefresh.outcome", "skipped"] }, then: "skipped" },
        { case: { $eq: ["$lastRefresh.outcome", "error"] }, then: "error" },
      ],
      default: "never",
    },
  };
}

/** Same windows as `freshnessBucket` in provenance.ts. */
function freshnessKeyExpr(): Document {
  const age = { $subtract: ["$$NOW", "$lastRefresh.at"] };
  return {
    $cond: [
      { $not: [{ $ifNull: ["$lastRefresh.at", false] }] },
      "never",
      {
        $switch: {
          branches: [
            { case: { $lte: [age, FRESHNESS_MS.h24] }, then: "24h" },
            { case: { $lte: [age, FRESHNESS_MS.d7] }, then: "7d" },
            { case: { $lte: [age, FRESHNESS_MS.d30] }, then: "30d" },
          ],
          default: "older",
        },
      },
    ],
  };
}

function trimmed(path: string): Document {
  return { $trim: { input: { $ifNull: [path, ""] } } };
}

function hasAliasExpr(): Document {
  return {
    $and: [
      { $gt: [{ $strLenCP: trimmed("$sourceAliases.direct.connectionSlug") }, 0] },
      { $gt: [{ $strLenCP: trimmed("$sourceAliases.direct.nativeId") }, 0] },
    ],
  };
}

function hasAnalysisExpr(): Document {
  return {
    $or: [
      { $gt: [{ $strLenCP: trimmed("$artificialAnalysis.modelSlug") }, 0] },
      { $gt: [{ $strLenCP: trimmed("$artificialAnalysis.modelDetailSourceUrl") }, 0] },
      {
        $gt: [
          {
            $size: {
              $filter: {
                input: {
                  $cond: [
                    { $isArray: "$artificialAnalysis.modelDetailSourceUrls" },
                    "$artificialAnalysis.modelDetailSourceUrls",
                    [],
                  ],
                },
                as: "url",
                cond: {
                  $gt: [
                    {
                      $strLenCP: {
                        $trim: {
                          input: {
                            $convert: { input: "$$url", to: "string", onError: "", onNull: "" },
                          },
                        },
                      },
                    },
                    0,
                  ],
                },
              },
            },
          },
          0,
        ],
      },
    ],
  };
}

function emptyTotals(): TotalsDoc {
  return {
    staged: 0,
    openrouter: 0,
    direct: 0,
    unrecorded: 0,
    withArtificialAnalysis: 0,
    withDirectAlias: 0,
    qualityComplete: 0,
    qualityPartial: 0,
    qualityUnverified: 0,
    qualityOther: 0,
    outcomeCreated: 0,
    outcomeUpdated: 0,
    outcomeSkipped: 0,
    outcomeError: 0,
    outcomeNever: 0,
    fresh24h: 0,
    fresh7d: 0,
    fresh30d: 0,
    freshOlder: 0,
    freshNever: 0,
  };
}

function sumGroups(
  groups: SourceGroup[],
  predicate: (group: SourceGroup) => boolean,
): number {
  return groups.reduce((total, group) => (predicate(group) ? total + group.count : total), 0);
}

function sourceCoverage(
  adapter: ProviderConnectionAdapter,
  slug: string,
  groups: SourceGroup[],
  analysisMatches: number,
): Pick<ProvenanceSourceRow, "modelsOwned" | "modelsAliased" | "artificialAnalysisMatches"> {
  if (adapter === "artificial-analysis") {
    return { modelsOwned: 0, modelsAliased: 0, artificialAnalysisMatches: analysisMatches };
  }
  if (adapter === "openrouter") {
    return {
      modelsOwned: sumGroups(groups, (group) => group._id.primary === "openrouter"),
      modelsAliased: 0,
      artificialAnalysisMatches: null,
    };
  }
  const alias = slug.trim();
  return {
    modelsOwned: sumGroups(
      groups,
      (group) => group._id.primary === "direct" && group._id.alias === alias,
    ),
    modelsAliased: sumGroups(
      groups,
      (group) => group._id.primary !== "direct" && group._id.alias === alias && alias.length > 0,
    ),
    artificialAnalysisMatches: null,
  };
}

function jobSummary(job: RegistryRefreshJobDocument): ProvenanceSourceJob {
  return {
    id: job._id.toString(),
    status: job.status,
    modelsCreated: job.stats?.modelsCreated ?? 0,
    modelsUpdated: job.stats?.modelsUpdated ?? 0,
    modelsSkipped: job.stats?.modelsSkipped ?? 0,
    errorCount: Array.isArray(job.stats?.errors) ? job.stats.errors.length : 0,
  };
}

function listMatch(query: ProvenanceListQuery): Document {
  const clauses: Document[] = [];
  if (query.primarySource === "unrecorded") {
    clauses.push({ primarySource: { $nin: ["openrouter", "direct"] } });
  } else if (query.primarySource) {
    clauses.push({ primarySource: query.primarySource });
  }
  if (query.dataQuality) clauses.push({ dataQuality: query.dataQuality });
  if (query.refreshOutcome === "never") {
    clauses.push({
      "lastRefresh.outcome": { $nin: ["created", "updated", "skipped", "error"] },
    });
  } else if (query.refreshOutcome) {
    clauses.push({ "lastRefresh.outcome": query.refreshOutcome });
  }
  if (query.search) {
    const regex = { $regex: escapeProvenanceSearch(query.search), $options: "i" };
    clauses.push({
      $or: [
        { displayName: regex },
        { identifier: regex },
        { "sourceAliases.direct.nativeId": regex },
        { "sourceAliases.direct.connectionSlug": regex },
        { "provider.name": regex },
        { "provider.slug": regex },
      ],
    });
  }
  return clauses.length > 0 ? { $and: clauses } : {};
}

function toModelRow(row: ListedModel, promoted: Set<string>): ProvenanceModelRow {
  const id = row._id.toString();
  const openRouter = row.hasOpenRouter
    ? {
        canonicalSlug: row.canonicalSlug,
        endpoints: Array.from({ length: row.endpointCount ?? 0 }, () => ({})),
        endpointsFetchedAt: row.endpointsFetchedAt,
      }
    : null;
  const isPromoted = promoted.has(id);
  const summary = summarizeModelProvenance({
    primarySource: row.primarySource,
    identifier: row.identifier,
    modelSlug: row.modelSlug,
    openRouter,
    sourceAliases: row.sourceAliases,
    artificialAnalysis: row.artificialAnalysis,
    lastRefresh: row.lastRefresh,
    updatedAt: row.updatedAt,
    promoted: isPromoted,
    endpointCount: row.endpointCount,
  });
  const refreshedAt = provenanceTimestamp(row.lastRefresh?.at);
  const outcome = row.lastRefresh?.outcome;
  return {
    id,
    displayName: row.displayName?.trim() || row.identifier?.trim() || id,
    identifier: row.identifier?.trim() || "",
    providerName: row.provider?.name?.trim() || "Unknown",
    providerSlug: row.provider?.slug?.trim() || "",
    primarySource: summary.primarySource,
    directAlias: summary.directAlias,
    dataQuality: row.dataQuality?.trim() || "unverified",
    lastRefresh:
      refreshedAt && outcome && refreshOutcomeBucket(outcome) !== "never"
        ? { at: refreshedAt, outcome }
        : null,
    hasArtificialAnalysis: summary.hasArtificialAnalysis,
    promoted: isPromoted,
    fields: summary.fields,
  };
}

export class ProvenanceService {
  constructor(private db: Db) {}

  async getPage(query: ProvenanceListQuery): Promise<ProvenancePage> {
    const [facet, connections, promoted] = await Promise.all([
      this.aggregateCatalog(),
      new ProviderConnectionRepository(this.db).list(),
      this.promotedStagedIds(),
    ]);
    const totals = facet.totals[0] ?? emptyTotals();
    const [jobs, models] = await Promise.all([
      this.jobsFor(connections.map((connection) => connection.lastRefreshJobId)),
      this.listModels(query, promoted),
    ]);

    const qualityBars = chartBars(
      PROVENANCE_DATA_QUALITIES,
      DATA_QUALITY_LABELS,
      {
        complete: totals.qualityComplete,
        partial: totals.qualityPartial,
        unverified: totals.qualityUnverified,
      },
    );
    const dataQuality: ProvenanceOverview["charts"]["dataQuality"] =
      totals.qualityOther > 0
        ? [...qualityBars, { key: "other", label: "Other", count: totals.qualityOther }]
        : qualityBars;

    return {
      overview: {
        totals: {
          staged: totals.staged,
          openrouter: totals.openrouter,
          direct: totals.direct,
          unrecorded: totals.unrecorded,
          withArtificialAnalysis: totals.withArtificialAnalysis,
          withDirectAlias: totals.withDirectAlias,
          promoted: promoted.size,
        },
        charts: {
          primarySource: chartBars(PROVENANCE_PRIMARY_SOURCES, PRIMARY_SOURCE_LABELS, {
            openrouter: totals.openrouter,
            direct: totals.direct,
            unrecorded: totals.unrecorded,
          }),
          dataQuality,
          refreshOutcome: chartBars(PROVENANCE_REFRESH_OUTCOMES, REFRESH_OUTCOME_LABELS, {
            created: totals.outcomeCreated,
            updated: totals.outcomeUpdated,
            skipped: totals.outcomeSkipped,
            error: totals.outcomeError,
            never: totals.outcomeNever,
          }),
          freshness: chartBars(PROVENANCE_FRESHNESS, FRESHNESS_LABELS, {
            "24h": totals.fresh24h,
            "7d": totals.fresh7d,
            "30d": totals.fresh30d,
            older: totals.freshOlder,
            never: totals.freshNever,
          }),
        },
      },
      sources: connections.map((connection) => {
        const view = toProviderConnectionView(connection);
        const coverage = sourceCoverage(
          connection.adapter,
          connection.slug,
          facet.bySource,
          totals.withArtificialAnalysis,
        );
        const job = connection.lastRefreshJobId
          ? jobs.get(connection.lastRefreshJobId.toString()) ?? null
          : null;
        return {
          id: view.id,
          name: view.name,
          slug: view.slug,
          adapter: view.adapter,
          status: view.status,
          credentialSource: view.credentialSource,
          lastRefreshAt: view.lastRefreshAt,
          lastRefreshJobId: view.lastRefreshJobId,
          ...coverage,
          lastJob: job,
        };
      }),
      models: models.rows,
      total: models.total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  private async aggregateCatalog(): Promise<{ totals: TotalsDoc[]; bySource: SourceGroup[] }> {
    const [facet] = await this.db
      .collection(STAGED_MODELS_COLLECTION)
      .aggregate<{ totals: TotalsDoc[]; bySource: SourceGroup[] }>([
        {
          $addFields: {
            primaryKey: primaryKeyExpr(),
            qualityKey: qualityKeyExpr(),
            outcomeKey: outcomeKeyExpr(),
            freshnessKey: freshnessKeyExpr(),
            aliasSlug: trimmed("$sourceAliases.direct.connectionSlug"),
            hasAlias: hasAliasExpr(),
            hasAnalysis: hasAnalysisExpr(),
          },
        },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  staged: { $sum: 1 },
                  openrouter: countWhen("primaryKey", "openrouter"),
                  direct: countWhen("primaryKey", "direct"),
                  unrecorded: countWhen("primaryKey", "unrecorded"),
                  withArtificialAnalysis: { $sum: { $cond: ["$hasAnalysis", 1, 0] } },
                  withDirectAlias: { $sum: { $cond: ["$hasAlias", 1, 0] } },
                  qualityComplete: countWhen("qualityKey", "complete"),
                  qualityPartial: countWhen("qualityKey", "partial"),
                  qualityUnverified: countWhen("qualityKey", "unverified"),
                  qualityOther: countWhen("qualityKey", "other"),
                  outcomeCreated: countWhen("outcomeKey", "created"),
                  outcomeUpdated: countWhen("outcomeKey", "updated"),
                  outcomeSkipped: countWhen("outcomeKey", "skipped"),
                  outcomeError: countWhen("outcomeKey", "error"),
                  outcomeNever: countWhen("outcomeKey", "never"),
                  fresh24h: countWhen("freshnessKey", "24h"),
                  fresh7d: countWhen("freshnessKey", "7d"),
                  fresh30d: countWhen("freshnessKey", "30d"),
                  freshOlder: countWhen("freshnessKey", "older"),
                  freshNever: countWhen("freshnessKey", "never"),
                },
              },
            ],
            bySource: [
              {
                $group: {
                  _id: { primary: "$primaryKey", alias: "$aliasSlug" },
                  count: { $sum: 1 },
                },
              },
            ],
          },
        },
      ])
      .toArray();

    return {
      totals: facet?.totals ?? [],
      bySource: facet?.bySource ?? [],
    };
  }

  private async promotedStagedIds(): Promise<Set<string>> {
    const values = await this.db.collection(INFERENCE_MODELS_COLLECTION).distinct("stagedModelId");
    const ids = values.filter(
      (value): value is string => typeof value === "string" && ObjectId.isValid(value),
    );
    if (ids.length === 0) return new Set();
    const existing = await this.db
      .collection(STAGED_MODELS_COLLECTION)
      .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { _id: 1 } })
      .toArray();
    return new Set(existing.map((doc) => doc._id.toString()));
  }

  private async jobsFor(
    jobIds: Array<ObjectId | null | undefined>,
  ): Promise<Map<string, ProvenanceSourceJob>> {
    const ids = [
      ...new Map(
        jobIds
          .filter((id): id is ObjectId => id instanceof ObjectId)
          .map((id) => [id.toString(), id]),
      ).values(),
    ];
    if (ids.length === 0) return new Map();
    const jobs = await this.db
      .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
      .find({ _id: { $in: ids } })
      .toArray();
    return new Map(jobs.map((job) => [job._id.toString(), jobSummary(job)]));
  }

  private async listModels(
    query: ProvenanceListQuery,
    promoted: Set<string>,
  ): Promise<{ rows: ProvenanceModelRow[]; total: number }> {
    const [facet] = await this.db
      .collection(STAGED_MODELS_COLLECTION)
      .aggregate<{ rows: ListedModel[]; meta: Array<{ total: number }> }>([
        {
          $lookup: {
            from: PROVIDERS_COLLECTION,
            localField: "providerId",
            foreignField: "_id",
            as: "provider",
          },
        },
        { $set: { provider: { $arrayElemAt: ["$provider", 0] } } },
        { $match: listMatch(query) },
        {
          $facet: {
            rows: [
              { $sort: { displayName: 1, _id: 1 } },
              { $skip: query.offset },
              { $limit: query.limit },
              {
                $project: {
                  displayName: 1,
                  identifier: 1,
                  modelSlug: 1,
                  primarySource: 1,
                  dataQuality: 1,
                  updatedAt: 1,
                  sourceAliases: { direct: "$sourceAliases.direct" },
                  lastRefresh: { at: "$lastRefresh.at", outcome: "$lastRefresh.outcome" },
                  hasOpenRouter: {
                    $ne: [{ $ifNull: ["$openRouter", null] }, null],
                  },
                  canonicalSlug: "$openRouter.canonicalSlug",
                  endpointCount: {
                    $cond: [
                      { $isArray: "$openRouter.endpoints" },
                      { $size: "$openRouter.endpoints" },
                      0,
                    ],
                  },
                  endpointsFetchedAt: "$openRouter.endpointsFetchedAt",
                  artificialAnalysis: {
                    $cond: [
                      { $ne: [{ $ifNull: ["$artificialAnalysis", null] }, null] },
                      {
                        modelSlug: "$artificialAnalysis.modelSlug",
                        modelDetailSourceUrl: "$artificialAnalysis.modelDetailSourceUrl",
                        modelDetailSourceUrls: "$artificialAnalysis.modelDetailSourceUrls",
                        modelDetailCrawledAt: "$artificialAnalysis.modelDetailCrawledAt",
                      },
                      null,
                    ],
                  },
                  provider: { name: "$provider.name", slug: "$provider.slug" },
                },
              },
            ],
            meta: [{ $count: "total" }],
          },
        },
      ])
      .toArray();

    return {
      rows: (facet?.rows ?? []).map((row) => toModelRow(row, promoted)),
      total: facet?.meta?.[0]?.total ?? 0,
    };
  }
}
