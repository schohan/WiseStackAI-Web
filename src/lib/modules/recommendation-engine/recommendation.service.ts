import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { ModelRegistryRepository } from "../model-registry/model-registry.repository";
import type { ProviderDocument } from "../model-registry/model-registry.schema";
import { PresetService } from "../presets/preset.service";
import { PresetNotFoundError } from "../presets/preset.schema";
import { RecommendationRepository } from "./recommendation.repository";
import {
  type RecommendationSetDocument,
  type RecommendationTier,
  RecommendationSetNotFoundError,
} from "./recommendation.schema";
import { generateRecommendations } from "./recommendation.engine";

// ── Types ────────────────────────────────────────────────────────────

interface RecommendationContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Service ──────────────────────────────────────────────────────────

export class RecommendationService {
  private repo: RecommendationRepository;
  private presetService: PresetService;
  private modelRepo: ModelRegistryRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new RecommendationRepository(db, orgId);
    this.presetService = new PresetService(db, orgId);
    this.modelRepo = new ModelRegistryRepository(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async getRecommendations(
    presetId: ObjectId,
    ctx: RecommendationContext,
  ): Promise<RecommendationSetDocument> {
    const preset = await this.presetService.getPreset(presetId);
    if (!preset) {
      throw new PresetNotFoundError(presetId.toString());
    }

    const matches = await this.presetService.matchPresetToModels(presetId);
    const matchedObjectIds = matches
      .map((m) => m.modelId)
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    const models = matchedObjectIds.length > 0
      ? await this.modelRepo.findModelsByIds(matchedObjectIds)
      : [];

    const providerIds = [
      ...new Set(models.map((m) => m.providerId.toString())),
    ].map((id) => new ObjectId(id));
    const providers = providerIds.length > 0
      ? await this.modelRepo.findProvidersByIds(providerIds)
      : [];
    const providerMap = new Map<string, ProviderDocument>(
      providers.map((p) => [p._id.toString(), p]),
    );

    const result = generateRecommendations(preset, models, providerMap);

    const now = new Date();
    const saved = await this.repo.upsertByPresetId(presetId, {
      organizationId: this.orgId,
      presetId,
      presetName: preset.name,
      generatedAt: now,
      recommendations: result.recommendations,
      metadata: result.metadata,
      createdAt: now,
      updatedAt: now,
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "recommendation.generate",
        resourceType: "recommendationSet",
        resourceId: saved._id,
        after: {
          presetId: presetId.toString(),
          presetName: preset.name,
          tierCount: result.recommendations.length,
          modelsConsidered: result.metadata.totalModelsConsidered,
        },
        headers: ctx.headers,
      }),
    );

    return saved;
  }

  async selectRecommendation(
    presetId: ObjectId,
    tier: RecommendationTier,
    ctx: RecommendationContext,
    reason?: string,
  ): Promise<RecommendationSetDocument> {
    const existing = await this.repo.findByPresetId(presetId);
    if (!existing) {
      throw new RecommendationSetNotFoundError(presetId.toString());
    }

    const tierExists = existing.recommendations.some((r) => r.tier === tier);
    if (!tierExists) {
      throw new RecommendationSetNotFoundError(
        `Tier "${tier}" not found in recommendation set for preset "${presetId}"`,
      );
    }

    const updated = await this.repo.updateSelection(
      existing._id,
      tier,
      ctx.actorId,
      reason,
    );

    if (!updated) {
      throw new RecommendationSetNotFoundError(existing._id.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "recommendation.select",
        resourceType: "recommendationSet",
        resourceId: existing._id,
        before: {
          selectedTier: existing.selectedTier ?? null,
        },
        after: {
          selectedTier: tier,
          overrideReason: reason ?? null,
        },
        headers: ctx.headers,
      }),
    );

    return updated;
  }
}
