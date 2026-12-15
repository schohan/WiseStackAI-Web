import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { ModelRegistryRepository } from "./model-registry.repository";
import {
  type ModelDocument,
  type ModelFilters,
  type ModelWithProvider,
  type PaginatedModels,
  type CreateModelInput,
  type UpdateModelInput,
  ModelNotFoundError,
  ProviderNotFoundError,
  type ModelCompliance,
  type UpdateProviderInput,
} from "./model-registry.schema";

interface AdminContext {
  headers: Headers;
  actorId: ObjectId;
}

export class ModelRegistryService {
  private repo: ModelRegistryRepository;
  private auditRepo: AuditLogRepository;

  constructor(db: Db) {
    this.repo = new ModelRegistryRepository(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async browseModels(filters: ModelFilters): Promise<PaginatedModels> {
    const emptyResult = { models: [] as ModelWithProvider[], total: 0, limit: filters.limit ?? 20, offset: filters.offset ?? 0 };

    const catalogProviders = await this.repo.findProviders();
    if (catalogProviders.length === 0) return emptyResult;

    const activeProviderIds = catalogProviders.map((p) => p._id.toString());

    if (filters.provider && !ObjectId.isValid(filters.provider)) {
      const provider = await this.repo.findProviderBySlug(filters.provider);
      if (provider && activeProviderIds.includes(provider._id.toString())) {
        filters = { ...filters, provider: provider._id.toString() };
      } else {
        return emptyResult;
      }
    } else if (filters.provider && ObjectId.isValid(filters.provider)) {
      if (!activeProviderIds.includes(filters.provider)) {
        return emptyResult;
      }
    }

    filters = {
      ...filters,
      activeProviderIds,
    };

    const result = await this.repo.findModels(filters);
    const models = await this.attachProviders(result.models);

    return {
      models,
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    };
  }

  async getModelDetail(modelId: string): Promise<ModelWithProvider> {
    if (!ObjectId.isValid(modelId)) {
      throw new ModelNotFoundError(modelId);
    }

    const model = await this.repo.findModelById(new ObjectId(modelId));
    if (!model) {
      throw new ModelNotFoundError(modelId);
    }

    const [withProvider] = await this.attachProviders([model]);
    return withProvider;
  }

  async compareModels(modelIds: string[]): Promise<ModelWithProvider[]> {
    const objectIds = modelIds
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (objectIds.length === 0) return [];

    const models = await this.repo.findModelsByIds(objectIds);
    return this.attachProviders(models);
  }

  async listProviders() {
    return this.repo.findProviders();
  }

  // ── Admin methods ─────────────────────────────────────────────────

  async createModel(
    input: CreateModelInput,
    ctx: AdminContext,
  ): Promise<ModelWithProvider> {
    const provider = await this.repo.findProviderById(new ObjectId(input.providerId));
    if (!provider) {
      throw new ProviderNotFoundError(input.providerId);
    }

    const model = await this.repo.createModel(input);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "model.create",
        resourceType: "model",
        resourceId: model._id,
        after: model as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    const [withProvider] = await this.attachProviders([model]);
    return withProvider;
  }

  async updateModel(
    modelId: string,
    input: UpdateModelInput,
    ctx: AdminContext,
  ): Promise<ModelWithProvider> {
    if (!ObjectId.isValid(modelId)) {
      throw new ModelNotFoundError(modelId);
    }

    const before = await this.repo.findModelById(new ObjectId(modelId));
    if (!before) {
      throw new ModelNotFoundError(modelId);
    }

    const after = await this.repo.updateModel(new ObjectId(modelId), input);
    if (!after) {
      throw new ModelNotFoundError(modelId);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "model.update",
        resourceType: "model",
        resourceId: after._id,
        before: before as unknown as Record<string, unknown>,
        after: after as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    const [withProvider] = await this.attachProviders([after]);
    return withProvider;
  }

  async deprecateModel(
    modelId: string,
    ctx: AdminContext,
  ): Promise<ModelWithProvider> {
    if (!ObjectId.isValid(modelId)) {
      throw new ModelNotFoundError(modelId);
    }

    const before = await this.repo.findModelById(new ObjectId(modelId));
    if (!before) {
      throw new ModelNotFoundError(modelId);
    }

    const after = await this.repo.deprecateModel(new ObjectId(modelId));
    if (!after) {
      throw new ModelNotFoundError(modelId);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "model.deprecate",
        resourceType: "model",
        resourceId: after._id,
        before: before as unknown as Record<string, unknown>,
        after: after as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    const [withProvider] = await this.attachProviders([after]);
    return withProvider;
  }

  async updateProvider(
    providerId: string,
    input: UpdateProviderInput,
    ctx: AdminContext,
  ) {
    if (!ObjectId.isValid(providerId)) {
      throw new ProviderNotFoundError(providerId);
    }

    const before = await this.repo.findProviderById(new ObjectId(providerId));
    if (!before) {
      throw new ProviderNotFoundError(providerId);
    }

    const after = await this.repo.updateProvider(new ObjectId(providerId), input);
    if (!after) {
      throw new ProviderNotFoundError(providerId);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "provider.update",
        resourceType: "provider",
        resourceId: after._id,
        before: before as unknown as Record<string, unknown>,
        after: after as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return after;
  }

  async updateStagedModelCompliance(
    modelId: string,
    compliance: ModelCompliance,
    ctx: AdminContext,
  ): Promise<ModelWithProvider> {
    return this.updateModel(modelId, { compliance }, ctx);
  }

  // ── Private helpers ───────────────────────────────────────────────

  private async attachProviders(models: ModelDocument[]): Promise<ModelWithProvider[]> {
    if (models.length === 0) return [];

    const providerIds = [...new Set(models.map((m) => m.providerId.toString()))]
      .map((id) => new ObjectId(id));

    const providers = await this.repo.findProvidersByIds(providerIds);
    const providerMap = new Map(providers.map((p) => [p._id.toString(), p]));

    return models.map((model) => {
      const provider = providerMap.get(model.providerId.toString());
      return {
        ...model,
        provider: {
          name: provider?.name ?? "Unknown",
          slug: provider?.slug ?? "unknown",
          regions: provider?.regions ?? [],
          complianceCertifications: provider?.complianceCertifications ?? [],
        },
      };
    });
  }
}
