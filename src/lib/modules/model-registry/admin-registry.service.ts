import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { InferenceModelRepository } from "./inference-model.repository";
import { ModelRegistryRepository } from "./model-registry.repository";
import type { InferenceRegistryFilters } from "./inference-model.schema";
import {
  InferenceRegistryService,
  openRouterIdOf,
  unwrapInferenceDocument,
} from "./inference-registry.service";
import {
  buildInferencePayloadFromStaged,
  buildInferenceUpdatePatch,
  diffInferenceDocuments,
  resolveInferenceId,
} from "./staged-to-inference";
import {
  ModelNotFoundError,
  type ModelFilters,
  type ModelWithProvider,
} from "./model-registry.schema";

function toIsoString(value: unknown): string | undefined {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }
  return undefined;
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
  fetchedAt: string;
}

export interface AdminInferenceModelRow {
  id: string;
  inferenceId: string;
  name: string;
  status?: string;
  contextTokens: number;
  stagedModelId?: string;
  firstPromotedAt?: string;
  updatedAt?: string;
}

export interface PromotePreviewResult {
  stagedModelId: string;
  inferenceId: string;
  mode: "create" | "update" | "unchanged";
  changes: ReturnType<typeof diffInferenceDocuments>;
  proposed: Record<string, unknown>;
  existing?: Record<string, unknown>;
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

  constructor(db: Db) {
    this.catalogRepo = new ModelRegistryRepository(db);
    this.inferenceRepo = new InferenceModelRepository(db);
    this.inferenceRegistry = new InferenceRegistryService(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async listStagedModels(
    filters: ModelFilters,
  ): Promise<{ models: AdminStagedModelRow[]; total: number; limit: number; offset: number }> {
    const providers = await this.catalogRepo.findProviders();
    const activeProviderIds = providers.map((p) => p._id.toString());
    const providerById = new Map(providers.map((p) => [p._id.toString(), p]));

    const result = await this.catalogRepo.findModels({
      ...filters,
      activeProviderIds,
    });

    const inferenceIds = new Set<string>();
    for (const model of result.models) {
      const provider = providerById.get(model.providerId.toString());
      if (!provider) continue;
      inferenceIds.add(resolveInferenceId(model, provider));
    }

    const existingInference = new Set<string>();
    for (const inferenceId of inferenceIds) {
      const doc = await this.inferenceRepo.findOneByOpenRouterId(inferenceId);
      if (doc) existingInference.add(inferenceId);
    }

    const rows: AdminStagedModelRow[] = result.models.flatMap((model) => {
      const provider = providerById.get(model.providerId.toString());
      if (!provider) return [];
      const inferenceId = resolveInferenceId(model, provider);
      return [
        {
          id: model._id.toString(),
          displayName: model.displayName,
          identifier: model.identifier,
          providerName: provider.name,
          providerSlug: provider.slug,
          status: model.status,
          dataQuality: model.dataQuality,
          inferenceId,
          hasInferenceModel: existingInference.has(inferenceId),
          fetchedAt:
            toIsoString(model.updatedAt) ??
            toIsoString(model.createdAt) ??
            new Date(0).toISOString(),
        },
      ];
    });

    return {
      models: rows,
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    };
  }

  async listInferenceModels(
    filters: InferenceRegistryFilters,
  ): Promise<{ models: AdminInferenceModelRow[]; total: number }> {
    const [result, rawDocs] = await Promise.all([
      this.inferenceRegistry.browseInferenceRegistry(filters),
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

    return {
      models: result.models.map((row) => {
        const dates = datesByInferenceId.get(row.inferenceId);
        return {
          id: row.catalogModelId ?? row.inferenceId,
          inferenceId: row.inferenceId,
          name: row.name,
          status: row.status,
          contextTokens: row.contextTokens,
          stagedModelId: row.catalogModelId,
          firstPromotedAt: dates?.firstPromotedAt,
          updatedAt: dates?.updatedAt,
        };
      }),
      total: result.total,
    };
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

  async previewPromote(stagedModelId: string): Promise<PromotePreviewResult> {
    const staged = await this.loadStagedWithProvider(stagedModelId);
    const provider = await this.catalogRepo.findProviderById(staged.providerId);
    if (!provider) throw new ModelNotFoundError(stagedModelId);

    const inferenceId = resolveInferenceId(staged, provider);
    const proposed = buildInferencePayloadFromStaged(staged, provider, inferenceId);
    const existingDoc = await this.inferenceRepo.findOneByOpenRouterId(inferenceId);

    if (!existingDoc) {
      return {
        stagedModelId,
        inferenceId,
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
      mode: changes.length === 0 ? "unchanged" : "update",
      changes,
      proposed,
      existing,
    };
  }

  async promoteStagedModel(
    stagedModelId: string,
    ctx: AdminContext,
  ): Promise<{
    inferenceId: string;
    mode: "create" | "update" | "unchanged";
    inferenceModelId: string;
  }> {
    const preview = await this.previewPromote(stagedModelId);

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
      });
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: null,
          actor: { userId: ctx.actorId, type: "user" },
          action: "model.create",
          resourceType: "inference_model",
          resourceId: insertedId,
          after: {
            ...preview.proposed,
            _id: insertedId,
            stagedModelId,
            inferenceId: preview.inferenceId,
            mode: "create",
          },
          headers: ctx.headers,
        }),
      );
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

    const updated = await this.inferenceRepo.updateInferenceModelById(
      existingDoc._id,
      patch,
    );
    if (!updated) throw new ModelNotFoundError(preview.inferenceId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "model.update",
        resourceType: "inference_model",
        resourceId: updated._id,
        before: existing,
        after: {
          ...existing,
          ...patch,
          stagedModelId,
          inferenceId: preview.inferenceId,
          mode: "update",
          changedFields: Object.keys(patch),
        },
        headers: ctx.headers,
      }),
    );

    return {
      inferenceId: preview.inferenceId,
      mode: "update",
      inferenceModelId: updated._id.toString(),
    };
  }
}
