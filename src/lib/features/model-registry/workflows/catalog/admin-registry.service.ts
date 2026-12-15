import {
  REGISTRY_REFRESH_JOBS_COLLECTION,
  type RegistryRefreshJobDocument,
} from "../../../model-ingestion/workflows/job-management/registry-refresh.schema";
import { modelCreatorLabel } from "./model-creator-label";
import { createHash } from "node:crypto";
import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { InferenceModelRepository } from "./inference-model.repository";
import { ModelRegistryRepository } from "./model-registry.repository";
import type { InferenceRegistryFilters } from "./inference-model.schema";
import {
  InferenceRegistryService,
  openRouterIdOf,
  resolveStagedModelCapabilities,
  unwrapInferenceDocument,
} from "./inference-registry.service";
import {
  buildInferencePayloadFromStaged,
  buildInferenceUpdatePatch,
  diffInferenceDocuments,
  resolveInferenceId,
  resolveOpenRouterProviderSlug,
} from "./staged-to-inference";
import {
  computeRegistryCapabilityCounts,
  registryCapabilityMatchesFilter,
} from "./registry-capabilities";
import { sortAdminInferenceRows } from "./inference-provider-groups";
import { timestampInAdminDateRange } from "../../../../admin/admin-date-range";
import { RegistryRefreshOutcomeRepository } from "../../../model-ingestion/workflows/job-management/registry-refresh-outcome.repository";
import type { RefreshRunSummary } from "../../../model-ingestion/workflows/job-management/registry-refresh-outcome.schema";
import {
  resolveStagedProviderSlug,
  stagedRowMatchesProvider,
  summarizeStagedProviders,
  type BulkPromoteFilters,
  type StagedProviderOption,
} from "../../../../admin/registry-staged-filters";
import {
  InferenceModelNotPromotedError,
  ModelNotFoundError,
  type ModelDocument,
  type ModelFilters,
  type ModelWithProvider,
  type ProviderDocument,
} from "./model-registry.schema";
import { sortStagedRows } from "./staged-sort";
import { validateStagedForPromotion } from "./staged-promote-validation";
import {
  formatBulkPromoteAuditSummary,
  formatPromoteAuditSummary,
} from "./bulk-promote-audit";
import {
  summarizeModelProvenance,
  type ModelProvenanceSummary,
} from "./provenance";

function toIsoString(value: unknown): string | undefined {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }
  return undefined;
}

function jsonPlain(value: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

export class PromotionReviewConflictError extends Error {}

export interface AdminStagedModelDetail {
  kind: "staged";
  sourceName?: string;
  importRunId?: string;
  reviewState: AdminStagedModelRow["reviewState"];
  reviewBlocker?: string;
  id: string;
  providerId: string;
  displayName: string;
  identifier: string;
  providerName: string;
  providerSlug: string;
  status: string;
  dataQuality: string;
  inferenceId: string;
  hasInferenceModel: boolean;
  capabilities: string[];
  contextWindow: number;
  pricing: ModelDocument["pricing"];
  leaderboardScores: ModelDocument["leaderboardScores"];
  deploymentOptions: string[];
  compliance: ModelDocument["compliance"];
  fetchedAt?: string;
  releasedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  lastRefresh?: {
    jobId: string;
    at: string;
    outcome: "created" | "updated" | "skipped" | "error";
  };
  refreshHistory?: RefreshRunSummary[];
  provenance: ModelProvenanceSummary;
  raw: Record<string, unknown>;
}

export interface AdminInferenceModelDetail {
  sourceName?: string;
  importRunId?: string;
  hasPendingUpdate?: boolean;
  hostingProviders: string[];
  kind: "inference";
  mongoId: string;
  inferenceId: string;
  name: string;
  status?: string;
  dataQuality?: string;
  providerLabel: string;
  contextTokens: number;
  capabilities: string[];
  pricing: { input1kTokens: number; output1kTokens: number; currency: string };
  leaderboardScores: ModelDocument["leaderboardScores"];
  deploymentOptions?: string[];
  compliance?: ModelDocument["compliance"];
  stagedModelId?: string;
  firstPromotedAt?: string;
  updatedAt?: string;
  inferenceRaw: Record<string, unknown>;
  catalogRaw?: Record<string, unknown>;
}

export interface AdminStagedModelRow {
  id: string;
  displayName: string;
  identifier: string;
  providerName: string;
  providerSlug: string;
  status: string;
  dataQuality: string;
  inferenceId: string;
  hasInferenceModel: boolean;
  capabilities: string[];
  fetchedAt: string;
  sourceId?: string;
  sourceName?: string;
  importRunId?: string;
  reviewState: "new" | "update" | "blocked" | "unchanged";
  reviewBlocker?: string;
  lastRefresh?: {
    jobId: string;
    at: string;
    outcome: "created" | "updated" | "skipped" | "error";
  };
}

export interface AdminInferenceModelRow {
  id: string;
  inferenceId: string;
  name: string;
  status?: string;
  contextTokens: number;
  capabilities: string[];
  stagedModelId?: string;
  firstPromotedAt?: string;
  updatedAt?: string;
}

export interface AdminRegistryListResult<T> {
  models: T[];
  total: number;
  capabilityCounts: Record<string, number>;
  /** Providers present after search, date, and capability filters (provider filter excluded). */
  providerOptions?: StagedProviderOption[];
  sourceCounts?: Record<string, number>;
  promotableCount?: number;
  limit: number;
  offset: number;
}

export interface PromotePreviewResult {
  revision: string;
  source?: { sourceId: string; sourceName: string; runId: string };
  stagedModelId: string;
  inferenceId: string;
  mode: "create" | "update" | "unchanged";
  changes: ReturnType<typeof diffInferenceDocuments>;
  proposed: Record<string, unknown>;
  existing?: Record<string, unknown>;
}

export interface BulkPromoteSkippedRow {
  stagedModelId: string;
  displayName: string;
  inferenceId?: string;
  code: string;
  message: string;
}

export interface BulkPromotePreviewResult {
  totalMatching: number;
  promotable: number;
  unchanged: number;
  promotableIds: string[];
  candidates: Array<{ stagedModelId: string; displayName: string; inferenceId: string; mode: "create" | "update" }>;
  revisions: Record<string, string>;
  skipped: BulkPromoteSkippedRow[];
  summary: { create: number; update: number; unchanged: number };
}

export interface BulkPromoteCommitResult {
  succeeded: { created: number; updated: number; unchanged: number };
  failed: Array<{
    stagedModelId: string;
    displayName: string;
    message: string;
  }>;
  skipped: BulkPromoteSkippedRow[];
}

interface AdminContext {
  headers: Headers;
  actorId: ObjectId;
}

export class AdminRegistryService {
  private catalogRepo: ModelRegistryRepository;
  private inferenceRepo: InferenceModelRepository;
  private inferenceRegistry: InferenceRegistryService;
  private auditRepo: AuditLogRepository;
  private refreshOutcomes: RegistryRefreshOutcomeRepository;

  constructor(private db: Db) {
    this.catalogRepo = new ModelRegistryRepository(db);
    this.inferenceRepo = new InferenceModelRepository(db);
    this.inferenceRegistry = new InferenceRegistryService(db);
    this.auditRepo = new AuditLogRepository(db);
    this.refreshOutcomes = new RegistryRefreshOutcomeRepository(db);
  }

  private async resolveStagedCandidates(
    filters: BulkPromoteFilters &
      Pick<ModelFilters, "sort" | "order" | "fetchedFrom" | "fetchedTo">,
  ): Promise<{
    rows: AdminStagedModelRow[];
    capabilityCounts: Record<string, number>;
    providerOptions: StagedProviderOption[];
    modelById: Map<string, ModelDocument>;
    providerById: Map<string, ProviderDocument>;
  }> {
    const providers = await this.catalogRepo.findProviders();
    const activeProviderIds = providers.map((p) => p._id.toString());
    const providerById = new Map(providers.map((p) => [p._id.toString(), p]));

    const {
      capabilities: capabilityFilters,
      sort,
      order,
      fetchedFrom,
      fetchedTo,
      provider: providerFilter,
      sourceId,
      runId,
      review,
      ...baseFilters
    } = filters;

    const [allModels, rawInferenceDocs] = await Promise.all([
      this.catalogRepo.findAllModels({ ...baseFilters, activeProviderIds }),
      this.inferenceRepo.loadAllInferenceModels(),
    ]);

    const existingInference = new Map<string, Record<string, unknown>>();
    for (const raw of rawInferenceDocs) {
      const inference = unwrapInferenceDocument(raw);
      const inferenceId = openRouterIdOf(inference);
      if (inferenceId) existingInference.set(inferenceId, inference);
    }

    const legacyRunIds = new Map<string, ObjectId>();
    for (const model of allModels) {
      const jobId = model.lastRefresh?.jobId;
      if (!model.catalogImport && jobId && model.primarySource) {
        legacyRunIds.set(jobId.toString(), jobId);
      }
    }
    const legacyRuns = legacyRunIds.size
      ? await this.db.collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
        .find({ _id: { $in: [...legacyRunIds.values()] } })
        .project<Pick<RegistryRefreshJobDocument, "_id" | "sources" | "sourceNames" | "providerConnectionId" | "providerConnectionIds">>({
          sources: 1, sourceNames: 1, providerConnectionId: 1, providerConnectionIds: 1,
        }).toArray()
      : [];
    const legacyRunById = new Map(legacyRuns.map((run) => [run._id.toString(), run]));

    const modelById = new Map<string, ModelDocument>();
    const allRows: AdminStagedModelRow[] = allModels.flatMap((model) => {
      const provider = providerById.get(model.providerId.toString());
      if (!provider) return [];
      const inferenceId = resolveInferenceId(model, provider);
      const id = model._id.toString();
      const imported = model.catalogImport;
      const importRunId = imported?.runId.toString() ?? model.lastRefresh?.jobId.toString();
      const legacyRun = !imported && importRunId ? legacyRunById.get(importRunId) : undefined;
      const legacySource = legacyRun?.sources.length === 1 ? legacyRun.sources[0] : undefined;
      const legacyConnectionId = legacyRun?.providerConnectionIds?.length === 1
        ? legacyRun.providerConnectionIds[0]
        : !legacyRun?.providerConnectionIds?.length ? legacyRun?.providerConnectionId : undefined;
      const sourceMatches = model.primarySource === "openrouter"
        ? legacySource === "openrouter"
        : model.primarySource === "direct" && (legacySource === "openai-compatible" || legacySource === "anthropic");
      const inferredSourceId = sourceMatches ? legacyConnectionId?.toString() : undefined;
      const modelSourceId = imported?.sourceId.toString() ?? inferredSourceId;
      if (sourceId && (modelSourceId ?? "unknown") !== sourceId) return [];
      const latestRefresh = model.lastRefresh;
      const updatedInRun = latestRefresh?.jobId.toString() === runId &&
        (latestRefresh?.outcome === "created" || latestRefresh?.outcome === "updated");
      if (runId && importRunId !== runId && !updatedInRun) return [];

      const live = existingInference.get(inferenceId);
      const validation = validateStagedForPromotion(model, provider);
      let reviewState: AdminStagedModelRow["reviewState"] = "blocked";
      if (validation.ok) {
        reviewState = live
          ? (diffInferenceDocuments(live, buildInferencePayloadFromStaged(model, provider, inferenceId)).length
            ? "update"
            : "unchanged")
          : "new";
      }
      if (review === "pending" && reviewState === "unchanged") return [];
      if (review && review !== "all" && review !== "pending" && reviewState !== review) return [];

      modelById.set(id, model);
      return [
        {
          id,
          displayName: model.displayName,
          identifier: model.identifier,
          providerName: modelCreatorLabel(resolveOpenRouterProviderSlug(provider), provider.name),
          providerSlug: provider.slug,
          status: model.status,
          dataQuality: model.dataQuality,
          inferenceId,
          hasInferenceModel: Boolean(live),
          sourceId: modelSourceId,
          sourceName: imported?.sourceName ?? (inferredSourceId ? legacyRun?.sourceNames?.[0] : undefined) ?? (model.primarySource === "openrouter" ? "OpenRouter" : undefined),
          importRunId,
          reviewState,
          reviewBlocker: validation.ok ? undefined : validation.message,
          capabilities: resolveStagedModelCapabilities(model),
          fetchedAt:
            toIsoString(model.updatedAt) ??
            toIsoString(model.createdAt) ??
            new Date(0).toISOString(),
          lastRefresh: model.lastRefresh?.jobId
            ? {
                jobId: model.lastRefresh.jobId.toString(),
                at:
                  toIsoString(model.lastRefresh.at) ??
                  toIsoString(model.updatedAt) ??
                  new Date(0).toISOString(),
                outcome: model.lastRefresh.outcome,
              }
            : undefined,
        },
      ];
    });

    const dated =
      fetchedFrom || fetchedTo
        ? allRows.filter((row) =>
            timestampInAdminDateRange(row.fetchedAt, fetchedFrom, fetchedTo),
          )
        : allRows;

    const providerSlug = resolveStagedProviderSlug(providerFilter, providerById);
    const providerScoped = dated.filter((row) =>
      stagedRowMatchesProvider(row, providerSlug),
    );
    const capabilityCounts = computeRegistryCapabilityCounts(providerScoped);
    const capabilityScoped = capabilityFilters?.length
      ? dated.filter((row) =>
          registryCapabilityMatchesFilter(row.capabilities, capabilityFilters),
        )
      : dated;
    const providerOptions = summarizeStagedProviders(
      capabilityScoped,
      providerSlug
        ? {
            slug: providerSlug,
            name: dated.find((row) => row.providerSlug === providerSlug)?.providerName,
          }
        : undefined,
    );

    const filtered = capabilityFilters?.length
      ? providerScoped.filter((row) =>
          registryCapabilityMatchesFilter(row.capabilities, capabilityFilters),
        )
      : providerScoped;

    const sorted = sortStagedRows(filtered, sort, order ?? "asc");

    return { rows: sorted, capabilityCounts, providerOptions, modelById, providerById };
  }

  async listStagedModels(
    filters: ModelFilters,
  ): Promise<AdminRegistryListResult<AdminStagedModelRow>> {
    const { limit, offset, ...candidateFilters } = filters;
    const pageLimit = Math.min(limit ?? 20, 100);
    const pageOffset = offset ?? 0;

    const { rows, capabilityCounts, providerOptions } =
      await this.resolveStagedCandidates(candidateFilters);

    return {
      models: rows.slice(pageOffset, pageOffset + pageLimit),
      total: rows.length,
      capabilityCounts,
      providerOptions,
      promotableCount: rows.filter((row) => row.reviewState === "new" || row.reviewState === "update").length,
      sourceCounts: rows.reduce<Record<string, number>>((counts, row) => {
        const source = row.sourceId ?? "unknown";
        counts[source] = (counts[source] ?? 0) + 1;
        return counts;
      }, {}),
      limit: pageLimit,
      offset: pageOffset,
    };
  }

  async getStagedModelDetail(stagedModelId: string): Promise<AdminStagedModelDetail> {
    const staged = await this.loadStagedWithProvider(stagedModelId);
    const provider = await this.catalogRepo.findProviderById(staged.providerId);
    if (!provider) throw new ModelNotFoundError(stagedModelId);

    const inferenceId = resolveInferenceId(staged, provider);
    const existingDoc = await this.inferenceRepo.findOneByOpenRouterId(inferenceId);
    const refreshHistory = await this.refreshOutcomes.listRecentRuns(inferenceId);
    const validation = validateStagedForPromotion(staged, provider);
    const changes = existingDoc && diffInferenceDocuments(
      unwrapInferenceDocument(existingDoc),
      buildInferencePayloadFromStaged(staged, provider, inferenceId),
    );

    return {
      kind: "staged",
      reviewState: !validation.ok ? "blocked" : !changes ? "new" : changes.length ? "update" : "unchanged",
      reviewBlocker: validation.ok ? undefined : validation.message,
      id: staged._id.toString(),
      providerId: provider._id.toString(),
      displayName: staged.displayName,
      identifier: staged.identifier,
      providerName: modelCreatorLabel(resolveOpenRouterProviderSlug(provider), provider.name),
      sourceName: staged.catalogImport?.sourceName ?? (staged.primarySource === "openrouter" ? "OpenRouter" : undefined),
      importRunId: staged.catalogImport?.runId.toString(),
      providerSlug: staged.provider.slug,
      status: staged.status,
      dataQuality: staged.dataQuality,
      inferenceId,
      hasInferenceModel: Boolean(existingDoc),
      capabilities: resolveStagedModelCapabilities(staged),
      contextWindow: staged.contextWindow,
      pricing: staged.pricing,
      leaderboardScores: staged.leaderboardScores,
      deploymentOptions: staged.deploymentOptions,
      compliance: staged.compliance,
      fetchedAt: toIsoString(staged.updatedAt) ?? toIsoString(staged.createdAt),
      releasedAt: toIsoString(staged.releasedAt),
      createdAt: toIsoString(staged.createdAt),
      updatedAt: toIsoString(staged.updatedAt),
      lastRefresh: staged.lastRefresh?.jobId
        ? {
            jobId: staged.lastRefresh.jobId.toString(),
            at:
              toIsoString(staged.lastRefresh.at) ??
              toIsoString(staged.updatedAt) ??
              new Date(0).toISOString(),
            outcome: staged.lastRefresh.outcome,
          }
        : undefined,
      refreshHistory,
      provenance: summarizeModelProvenance({
        ...staged,
        promoted: Boolean(existingDoc),
      }),
      raw: jsonPlain(staged) as Record<string, unknown>,
    };
  }

  async getInferenceModelDetail(
    inferenceRef: string,
  ): Promise<AdminInferenceModelDetail | null> {
    const detail = await this.inferenceRegistry.getInferenceRegistryDetail(inferenceRef);
    if (!detail) return null;

    const rawDoc =
      (await this.inferenceRepo.findOneByOpenRouterId(detail.inferenceId)) ?? null;
    const root = rawDoc as Record<string, unknown> | null;
    const catalog = detail.catalogRaw;
    const publication = root?.publication as { source?: { sourceName: string; runId: string } } | undefined;
    const catalogModel = detail.catalogModelId && ObjectId.isValid(detail.catalogModelId)
      ? await this.catalogRepo.findModelById(new ObjectId(detail.catalogModelId))
      : null;
    const provider = catalogModel && await this.catalogRepo.findProviderById(catalogModel.providerId);
    const hasPendingUpdate = Boolean(rawDoc && catalogModel && provider &&
      resolveInferenceId(catalogModel, provider) === detail.inferenceId &&
      diffInferenceDocuments(
        unwrapInferenceDocument(rawDoc),
        buildInferencePayloadFromStaged(catalogModel, provider, detail.inferenceId),
      ).length);

    return {
      sourceName: publication?.source?.sourceName ?? (!publication && catalog?.primarySource === "openrouter" ? "OpenRouter" : undefined),
      importRunId: publication?.source?.runId,
      hasPendingUpdate,
      hostingProviders: [...new Set(detail.enrichment.hostingEndpoints?.map((endpoint) => endpoint.providerName))],
      kind: "inference",
      mongoId: rawDoc?._id?.toString() ?? "",
      inferenceId: detail.inferenceId,
      name: detail.name,
      status: detail.status,
      dataQuality: detail.dataQuality,
      providerLabel: detail.providerLabel,
      contextTokens: detail.contextTokens,
      capabilities: detail.outputModalities,
      pricing: detail.pricing,
      leaderboardScores: detail.leaderboardScores,
      deploymentOptions: detail.deploymentOptions,
      compliance: detail.compliance,
      stagedModelId: detail.catalogModelId,
      firstPromotedAt:
        toIsoString(root?.promotedAt) ?? toIsoString(root?.createdAt),
      updatedAt: toIsoString(root?.updatedAt),
      inferenceRaw: detail.inferenceRaw,
      catalogRaw: detail.catalogRaw,
    };
  }

  async listInferenceModels(
    filters: InferenceRegistryFilters,
  ): Promise<AdminRegistryListResult<AdminInferenceModelRow>> {
    const pageLimit = Math.min(filters.limit ?? 20, 100);
    const pageOffset = filters.offset ?? 0;
    const capabilityFilters = filters.capabilities ?? [];

    const [collected, rawDocs] = await Promise.all([
      this.inferenceRegistry.matchInferenceRegistry({
        search: filters.search,
        providerPrefix: filters.providerPrefix,
        status: filters.status,
      }),
      this.inferenceRepo.loadAllInferenceModels(),
    ]);

    const datesByInferenceId = new Map<
      string,
      { firstPromotedAt?: string; updatedAt?: string }
    >();
    for (const raw of rawDocs) {
      const inferenceId = openRouterIdOf(unwrapInferenceDocument(raw));
      if (!inferenceId) continue;
      const root = raw as Record<string, unknown>;
      datesByInferenceId.set(inferenceId, {
        firstPromotedAt:
          toIsoString(root.promotedAt) ?? toIsoString(root.createdAt),
        updatedAt: toIsoString(root.updatedAt),
      });
    }

    const capabilityCounts = computeRegistryCapabilityCounts(
      collected.rows.map((row) => ({ capabilities: row.outputModalities })),
    );

    const matched = collected.rows.filter((row) =>
      registryCapabilityMatchesFilter(row.outputModalities, capabilityFilters),
    );
    const withDates = matched.map((row) => {
      const dates = datesByInferenceId.get(row.inferenceId);
      return {
        id: row.catalogModelId ?? row.inferenceId,
        inferenceId: row.inferenceId,
        name: row.name,
        status: row.status,
        contextTokens: row.contextTokens,
        capabilities: row.outputModalities,
        stagedModelId: row.catalogModelId,
        firstPromotedAt: dates?.firstPromotedAt,
        updatedAt: dates?.updatedAt,
      };
    });
    const sorted = sortAdminInferenceRows(
      withDates,
      filters.sort,
      filters.order ?? "asc",
    );

    return {
      models: sorted.slice(pageOffset, pageOffset + pageLimit),
      total: sorted.length,
      capabilityCounts,
      limit: pageLimit,
      offset: pageOffset,
    };
  }

  async summarizeInferenceByProvider(
    filters: Pick<InferenceRegistryFilters, "search" | "capabilities" | "providerPrefix"> = {},
  ): Promise<
    Awaited<ReturnType<InferenceRegistryService["summarizeInferenceByProvider"]>>
  > {
    return this.inferenceRegistry.summarizeInferenceByProvider(filters);
  }

  private async loadStagedWithProvider(
    stagedModelId: string,
  ): Promise<ModelWithProvider> {
    if (!ObjectId.isValid(stagedModelId)) {
      throw new ModelNotFoundError(stagedModelId);
    }
    const model = await this.catalogRepo.findModelById(new ObjectId(stagedModelId));
    if (!model) throw new ModelNotFoundError(stagedModelId);

    const provider = await this.catalogRepo.findProviderById(model.providerId);
    if (!provider) throw new ModelNotFoundError(stagedModelId);

    return {
      ...model,
      provider: {
        name: provider.name,
        slug: provider.slug,
        regions: provider.regions,
        complianceCertifications: provider.complianceCertifications,
      },
    };
  }

  async previewPromote(stagedModelId: string, verify = false): Promise<PromotePreviewResult> {
    const staged = await this.loadStagedWithProvider(stagedModelId);
    const provider = await this.catalogRepo.findProviderById(staged.providerId);
    if (!provider) throw new ModelNotFoundError(stagedModelId);

    const inferenceId = resolveInferenceId(staged, provider);
    if (verify) {
      const validation = validateStagedForPromotion(staged, provider);
      if (!validation.ok) throw new PromotionReviewConflictError(validation.message);
    }
    const proposed = buildInferencePayloadFromStaged(staged, provider, inferenceId);
    const existingDoc = await this.inferenceRepo.findOneByOpenRouterId(inferenceId);
    const imported = staged.catalogImport;
    const source = imported && {
      sourceId: imported.sourceId.toString(),
      sourceName: imported.sourceName,
      runId: imported.runId.toString(),
    };
    const revision = createHash("sha256")
      .update(JSON.stringify([staged.updatedAt, proposed, existingDoc, source]))
      .digest("hex");

    if (!existingDoc) {
      return {
        stagedModelId,
        inferenceId,
        revision,
        source,
        mode: "create",
        changes: Object.entries(proposed).map(([path, proposedValue]) => ({
          path,
          existing: undefined,
          proposed: proposedValue,
        })),
        proposed,
      };
    }

    const existing = unwrapInferenceDocument(existingDoc) as Record<string, unknown>;
    const changes = diffInferenceDocuments(existing, proposed);
    return {
      stagedModelId,
      inferenceId,
      revision,
      source,
      mode: changes.length === 0 ? "unchanged" : "update",
      changes,
      proposed,
      existing,
    };
  }

  async promoteStagedModel(
    stagedModelId: string,
    ctx: AdminContext,
    options?: { recordAudit?: boolean; expectedRevision?: string },
  ): Promise<{
    inferenceId: string;
    mode: "create" | "update" | "unchanged";
    inferenceModelId: string;
  }> {
    const preview = await this.previewPromote(stagedModelId, Boolean(options?.expectedRevision));
    if (options?.expectedRevision && options.expectedRevision !== preview.revision) {
      throw new PromotionReviewConflictError("This model changed after preview. Review it again before promoting.");
    }
    const recordAudit = options?.recordAudit !== false;
    const publication = { revision: preview.revision, source: preview.source, promotedBy: ctx.actorId, at: new Date() };

    if (preview.mode === "unchanged") {
      const existingDoc = await this.inferenceRepo.findOneByOpenRouterId(preview.inferenceId);
      return {
        inferenceId: preview.inferenceId,
        mode: "unchanged",
        inferenceModelId: existingDoc?._id.toString() ?? preview.inferenceId,
      };
    }

    if (preview.mode === "create") {
      const now = new Date();
      const insertedId = await this.inferenceRepo.insertInferenceModel({
        ...preview.proposed,
        promotedAt: now,
        publication,
      });
      if (recordAudit) {
        await this.auditRepo.log(
          createAuditEntry({
            organizationId: null,
            actor: { userId: ctx.actorId, type: "user" },
            action: "model.create",
            resourceType: "inference_model",
            resourceId: insertedId,
            after: {
              summary: formatPromoteAuditSummary({
                mode: "create",
                inferenceId: preview.inferenceId,
              }),
              stagedModelId,
              inferenceId: preview.inferenceId,
              mode: "create",
              name: preview.proposed.name,
              publication,
            },
            headers: ctx.headers,
          }),
        );
      }
      return {
        inferenceId: preview.inferenceId,
        mode: "create",
        inferenceModelId: insertedId.toString(),
      };
    }

    const existingDoc = await this.inferenceRepo.findOneByOpenRouterId(preview.inferenceId);
    if (!existingDoc) throw new ModelNotFoundError(preview.inferenceId);

    const existing = unwrapInferenceDocument(existingDoc) as Record<string, unknown>;
    const patch = buildInferenceUpdatePatch(existing, preview.proposed);
    if (!existing.promotedAt) {
      patch.promotedAt = new Date();
    }
    patch.stagedModelId = preview.stagedModelId;
    patch.publication = publication;

    const updated = await this.inferenceRepo.updateInferenceModelById(
      existingDoc._id,
      patch,
    );
    if (!updated) throw new ModelNotFoundError(preview.inferenceId);

    if (recordAudit) {
      const changedFields = Object.keys(patch);
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: null,
          actor: { userId: ctx.actorId, type: "user" },
          action: "model.update",
          resourceType: "inference_model",
          resourceId: updated._id,
          before: existing,
          after: {
            summary: formatPromoteAuditSummary({
              mode: "update",
              inferenceId: preview.inferenceId,
              changedFields,
            }),
            stagedModelId,
            inferenceId: preview.inferenceId,
            mode: "update",
            publication,
            changedFields,
          },
          headers: ctx.headers,
        }),
      );
    }

    return {
      inferenceId: preview.inferenceId,
      mode: "update",
      inferenceModelId: updated._id.toString(),
    };
  }

  async demoteStagedModel(
    stagedModelId: string,
    ctx: AdminContext,
  ): Promise<{ inferenceId: string; inferenceModelId: string }> {
    const staged = await this.loadStagedWithProvider(stagedModelId);
    const provider = await this.catalogRepo.findProviderById(staged.providerId);
    if (!provider) throw new ModelNotFoundError(stagedModelId);

    const inferenceId = resolveInferenceId(staged, provider);
    const existingDoc = await this.inferenceRepo.findOneByOpenRouterId(inferenceId);
    if (!existingDoc) throw new InferenceModelNotPromotedError(inferenceId);

    const existing = unwrapInferenceDocument(existingDoc) as Record<string, unknown>;
    const deleted = await this.inferenceRepo.deleteInferenceModelById(existingDoc._id);
    if (!deleted) throw new ModelNotFoundError(inferenceId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "model.demote",
        resourceType: "inference_model",
        resourceId: existingDoc._id,
        before: {
          inferenceId,
          stagedModelId,
          name: existing.name ?? staged.displayName,
        },
        after: {
          summary: `Removed ${inferenceId} from inference`,
          stagedModelId,
          inferenceId,
        },
        headers: ctx.headers,
      }),
    );

    return {
      inferenceId,
      inferenceModelId: existingDoc._id.toString(),
    };
  }

  async previewBulkPromote(
    filters: BulkPromoteFilters,
  ): Promise<BulkPromotePreviewResult> {
    const { rows, modelById, providerById } =
      await this.resolveStagedCandidates(filters);

    const skipped: BulkPromoteSkippedRow[] = [];
    const seenInferenceIds = new Set<string>();
    const promotableIds: string[] = [];
    const revisions: Record<string, string> = {};
    const candidates: BulkPromotePreviewResult["candidates"] = [];
    let create = 0;
    let update = 0;
    let unchanged = 0;

    for (const row of rows) {
      const model = modelById.get(row.id);
      const provider = model
        ? (providerById.get(model.providerId.toString()) ?? null)
        : null;

      if (!model) {
        skipped.push({
          stagedModelId: row.id,
          displayName: row.displayName,
          code: "NOT_FOUND",
          message: "Staged model not found",
        });
        continue;
      }

      const validation = validateStagedForPromotion(model, provider);
      if (!validation.ok) {
        skipped.push({
          stagedModelId: row.id,
          displayName: row.displayName,
          inferenceId: row.inferenceId,
          code: validation.code,
          message: validation.message,
        });
        continue;
      }

      if (seenInferenceIds.has(validation.inferenceId)) {
        skipped.push({
          stagedModelId: row.id,
          displayName: row.displayName,
          inferenceId: validation.inferenceId,
          code: "DUPLICATE_INFERENCE_ID",
          message: "Another staged model resolves to the same inference ID",
        });
        continue;
      }
      seenInferenceIds.add(validation.inferenceId);

      try {
        const preview = await this.previewPromote(row.id);
        if (preview.mode !== "unchanged") {
          revisions[row.id] = preview.revision;
          candidates.push({
            stagedModelId: row.id,
            displayName: row.displayName,
            inferenceId: preview.inferenceId,
            mode: preview.mode,
          });
        }
        if (preview.mode === "create") {
          create += 1;
          promotableIds.push(row.id);
        } else if (preview.mode === "update") {
          update += 1;
          promotableIds.push(row.id);
        } else unchanged += 1;
      } catch (err) {
        skipped.push({
          stagedModelId: row.id,
          displayName: row.displayName,
          inferenceId: validation.inferenceId,
          code: "PREVIEW_FAILED",
          message: err instanceof Error ? err.message : "Failed to preview promotion",
        });
      }
    }

    return {
      totalMatching: rows.length,
      promotable: create + update,
      unchanged,
      promotableIds,
      candidates,
      revisions,
      skipped,
      summary: { create, update, unchanged },
    };
  }

  async promoteStagedModelsBulk(
    filters: BulkPromoteFilters,
    ctx: AdminContext,
    expectedRevisions?: Record<string, string>,
  ): Promise<BulkPromoteCommitResult> {
    const preview = await this.previewBulkPromote(filters);
    const { rows, modelById, providerById } =
      await this.resolveStagedCandidates(filters);

    if (expectedRevisions && Object.entries(expectedRevisions).some(
      ([id, revision]) => preview.revisions[id] !== revision,
    )) {
      throw new PromotionReviewConflictError("Models changed after preview. Open a new preview before promoting.");
    }

    const skippedIds = new Set(preview.skipped.map((s) => s.stagedModelId));
    const skipped = [...preview.skipped];
    const failed: BulkPromoteCommitResult["failed"] = [];
    const succeeded = { created: 0, updated: 0, unchanged: 0 };

    const promotableIdSet = new Set(preview.promotableIds);
    const promotableRows = rows.filter(
      (row) => promotableIdSet.has(row.id) && !skippedIds.has(row.id),
    );

    for (const row of promotableRows) {
      if (expectedRevisions && !Object.hasOwn(expectedRevisions, row.id)) continue;
      const model = modelById.get(row.id);
      const provider = model
        ? (providerById.get(model.providerId.toString()) ?? null)
        : null;

      if (!model) {
        skipped.push({
          stagedModelId: row.id,
          displayName: row.displayName,
          inferenceId: row.inferenceId,
          code: "NOT_FOUND",
          message: "Staged model not found",
        });
        skippedIds.add(row.id);
        continue;
      }

      const validation = validateStagedForPromotion(model, provider);
      if (!validation.ok) {
        skipped.push({
          stagedModelId: row.id,
          displayName: row.displayName,
          inferenceId: row.inferenceId,
          code: validation.code,
          message: validation.message,
        });
        skippedIds.add(row.id);
        continue;
      }

      try {
        const result = await this.promoteStagedModel(row.id, ctx, {
          recordAudit: false,
          expectedRevision: expectedRevisions?.[row.id] ?? preview.revisions[row.id],
        });
        if (result.mode === "create") succeeded.created += 1;
        else if (result.mode === "update") succeeded.updated += 1;
        else succeeded.unchanged += 1;
      } catch (err) {
        failed.push({
          stagedModelId: row.id,
          displayName: row.displayName,
          message: err instanceof Error ? err.message : "Failed to promote model",
        });
      }
    }

    const succeededWithUnchanged = {
      ...succeeded,
      unchanged: preview.unchanged,
    };
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "model.bulk_promote",
        resourceType: "inference_model",
        resourceId: "bulk",
        after: {
          summary: formatBulkPromoteAuditSummary({
            created: succeededWithUnchanged.created,
            updated: succeededWithUnchanged.updated,
            unchanged: succeededWithUnchanged.unchanged,
            skipped: skipped.length,
            failed: failed.length,
          }),
          filters,
          succeeded: succeededWithUnchanged,
          failedCount: failed.length,
          skippedCount: skipped.length,
        },
        headers: ctx.headers,
      }),
    );

    return {
      succeeded: succeededWithUnchanged,
      failed,
      skipped,
    };
  }
}
