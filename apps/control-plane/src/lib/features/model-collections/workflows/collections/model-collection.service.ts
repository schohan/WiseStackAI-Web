import { createHash, randomBytes } from "node:crypto";
import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { InferenceRegistryService } from "../../../model-registry/workflows/catalog/inference-registry.service";
import { ModelRegistryRepository } from "../../../model-registry/workflows/catalog/model-registry.repository";
import { ModelCollectionRepository } from "./model-collection.repository";
import { syncCollectionModelIds } from "./model-collection-resolver";
import {
  ModelCollectionNameConflictError,
  ModelCollectionNotFoundError,
  type CreateModelCollectionInput,
  type ModelCollectionDocument,
  type UpdateModelCollectionInput,
} from "./model-collection.schema";

interface CollectionContext {
  headers: Headers;
  actorId: ObjectId;
}

export interface CollectionModelEntry {
  inferenceId: string;
  catalogModelId?: string;
  displayName?: string;
  identifier?: string;
  providerName?: string;
}

export interface CollectionEvalModelsResult {
  modelIds: string[];
  unresolvedInferenceIds: string[];
  models: Array<{
    _id: string;
    displayName: string;
    identifier: string;
    providerName: string;
  }>;
  entries: CollectionModelEntry[];
}

export interface CollectionExportPayload {
  name: string;
  description?: string;
  visibility: string;
  exportedAt: string;
  models: Array<{
    inferenceId: string;
    catalogModelId?: string;
    displayName?: string;
    identifier?: string;
    providerName?: string;
  }>;
}

export class ModelCollectionService {
  private repo: ModelCollectionRepository;
  private auditRepo: AuditLogRepository;
  private catalogRepo: ModelRegistryRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new ModelCollectionRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.catalogRepo = new ModelRegistryRepository(db);
  }

  async listCollections(
    teamId?: ObjectId,
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
      userId?: ObjectId;
    },
  ): Promise<ModelCollectionDocument[]> {
    return this.repo.findAccessible(teamId, options);
  }

  async listVisibleCollections(
    userId: ObjectId,
    teamIds: ObjectId[],
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
    },
  ): Promise<ModelCollectionDocument[]> {
    return this.repo.findVisibleToUser(userId, teamIds, options);
  }

  async getCollection(id: ObjectId): Promise<ModelCollectionDocument | null> {
    return this.repo.findById(id);
  }

  async getCollectionByShareToken(
    shareToken: string,
  ): Promise<ModelCollectionDocument | null> {
    return this.repo.findByShareToken(shareToken);
  }

  async createCollection(
    input: CreateModelCollectionInput,
    ctx: CollectionContext,
  ): Promise<ModelCollectionDocument> {
    await this.assertUniqueName(input);

    const inferenceIds = input.inferenceIds ?? [];
    const modelIds =
      input.modelIds?.length ?
        [...new Set(input.modelIds)]
      : await syncCollectionModelIds(this.db, inferenceIds);

    const collection = await this.repo.create(
      { ...input, modelIds },
      ctx.actorId,
    );

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "collection.create",
        resourceType: "model_collection",
        resourceId: collection._id,
        after: collection as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return collection;
  }

  async updateCollection(
    id: ObjectId,
    input: UpdateModelCollectionInput,
    ctx: CollectionContext,
  ): Promise<ModelCollectionDocument> {
    const before = await this.repo.findById(id);
    if (!before) {
      throw new ModelCollectionNotFoundError(id.toString());
    }

    if (input.name !== undefined && input.name !== before.name) {
      await this.assertUniqueName(
        {
          name: input.name,
          teamId: input.teamId ?? before.teamId?.toString() ?? null,
        },
        id,
      );
    }

    const patch: UpdateModelCollectionInput = { ...input };

    if (
      input.inferenceIds !== undefined ||
      input.addInferenceIds?.length ||
      input.removeInferenceIds?.length
    ) {
      let inferenceIds = before.inferenceIds;
      if (input.inferenceIds !== undefined) {
        inferenceIds = input.inferenceIds;
      }
      if (input.addInferenceIds?.length) {
        inferenceIds = [...inferenceIds, ...input.addInferenceIds];
      }
      if (input.removeInferenceIds?.length) {
        const remove = new Set(input.removeInferenceIds);
        inferenceIds = inferenceIds.filter((i) => !remove.has(i));
      }
      patch.modelIds = await syncCollectionModelIds(
        this.db,
        inferenceIds,
        before.modelIds ?? [],
      );
    }

    const updated = await this.repo.update(id, patch);
    if (!updated) {
      throw new ModelCollectionNotFoundError(id.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "collection.update",
        resourceType: "model_collection",
        resourceId: id,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async deleteCollection(id: ObjectId, ctx: CollectionContext): Promise<void> {
    const before = await this.repo.findById(id);
    if (!before) {
      throw new ModelCollectionNotFoundError(id.toString());
    }

    const deleted = await this.repo.delete(id);
    if (!deleted) {
      throw new ModelCollectionNotFoundError(id.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "collection.delete",
        resourceType: "model_collection",
        resourceId: id,
        before: before as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
  }

  async ensureShareToken(
    id: ObjectId,
    ctx: CollectionContext,
  ): Promise<ModelCollectionDocument> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new ModelCollectionNotFoundError(id.toString());
    }
    if (existing.shareToken) return existing;

    const shareToken = createShareToken(existing._id, existing.organizationId);
    const updated = await this.repo.update(id, { shareToken });
    if (!updated) {
      throw new ModelCollectionNotFoundError(id.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "collection.update",
        resourceType: "model_collection",
        resourceId: id,
        after: { shareToken: true } as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async getEvaluationModels(id: ObjectId): Promise<CollectionEvalModelsResult> {
    const collection = await this.repo.findById(id);
    if (!collection) {
      throw new ModelCollectionNotFoundError(id.toString());
    }

    const registry = new InferenceRegistryService(this.db);
    const resolved = await registry.resolveCatalogModelIds(collection.inferenceIds);
    const modelIds = [
      ...new Set([...(collection.modelIds ?? []), ...resolved.modelIds]),
    ];

    if (modelIds.length === 0) {
      return {
        modelIds: [],
        unresolvedInferenceIds: collection.inferenceIds,
        models: [],
        entries: collection.inferenceIds.map((inferenceId) => ({ inferenceId })),
      };
    }

    const objectIds = modelIds.map((mid) => new ObjectId(mid));
    const catalogModels = await this.catalogRepo.findModelsByIds(objectIds);
    const providerIds = [
      ...new Set(catalogModels.map((m) => m.providerId.toString())),
    ].map((pid) => new ObjectId(pid));
    const providers = await this.catalogRepo.findProvidersByIds(providerIds);
    const providerById = new Map(providers.map((p) => [p._id.toString(), p.name]));

    const models = catalogModels.map((m) => ({
      _id: m._id.toString(),
      displayName: m.displayName,
      identifier: m.identifier,
      providerName: providerById.get(m.providerId.toString()) ?? "Unknown",
    }));

    const foundIds = new Set(models.map((m) => m._id));
    const unresolvedFromCatalog = modelIds.filter((mid) => !foundIds.has(mid));

    const byCatalogId = new Map(models.map((m) => [m._id, m]));

    const entries: CollectionModelEntry[] = collection.inferenceIds.map((inferenceId) => {
      const catalogModelId = resolved.byInferenceId[inferenceId];
      const catalog = catalogModelId ? byCatalogId.get(catalogModelId) : undefined;
      return {
        inferenceId,
        catalogModelId,
        displayName: catalog?.displayName,
        identifier: catalog?.identifier,
        providerName: catalog?.providerName,
      };
    });

    return {
      modelIds: models.map((m) => m._id),
      unresolvedInferenceIds: [
        ...resolved.unresolvedInferenceIds,
        ...unresolvedFromCatalog,
      ],
      models,
      entries,
    };
  }

  async buildExportPayload(id: ObjectId): Promise<CollectionExportPayload> {
    const collection = await this.repo.findById(id);
    if (!collection) {
      throw new ModelCollectionNotFoundError(id.toString());
    }

    const evalModels = await this.getEvaluationModels(id);
    const byCatalogId = new Map(evalModels.models.map((m) => [m._id, m]));

    const registry = new InferenceRegistryService(this.db);
    const resolved = await registry.resolveCatalogModelIds(collection.inferenceIds);

    const models = collection.inferenceIds.map((inferenceId) => {
      const catalogModelId = resolved.byInferenceId[inferenceId];
      const catalog = catalogModelId ? byCatalogId.get(catalogModelId) : undefined;
      return {
        inferenceId,
        catalogModelId,
        displayName: catalog?.displayName,
        identifier: catalog?.identifier,
        providerName: catalog?.providerName,
      };
    });

    return {
      name: collection.name,
      description: collection.description,
      visibility: collection.visibility,
      exportedAt: new Date().toISOString(),
      models,
    };
  }

  private async assertUniqueName(
    input: { name: string; teamId?: string | null },
    excludeId?: ObjectId,
  ): Promise<void> {
    const teamId =
      input.teamId && input.teamId.trim() !== "" ? new ObjectId(input.teamId) : null;

    const existing = teamId
      ? await this.repo.findByNameInTeam(teamId, input.name)
      : await this.repo.findByNameInOrg(input.name);

    if (existing && (!excludeId || !existing._id.equals(excludeId))) {
      throw new ModelCollectionNameConflictError(input.name);
    }
  }
}

function createShareToken(collectionId: ObjectId, orgId: ObjectId): string {
  const raw = randomBytes(16).toString("hex");
  const digest = createHash("sha256")
    .update(`${orgId.toString()}:${collectionId.toString()}:${raw}`)
    .digest("hex")
    .slice(0, 24);
  return digest;
}

export function serializeModelCollection(doc: ModelCollectionDocument) {
  return {
    _id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    teamId: doc.teamId?.toString() ?? null,
    name: doc.name,
    description: doc.description,
    inferenceIds: doc.inferenceIds,
    modelIds: doc.modelIds ?? [],
    shareToken: doc.shareToken,
    visibility: doc.visibility,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
