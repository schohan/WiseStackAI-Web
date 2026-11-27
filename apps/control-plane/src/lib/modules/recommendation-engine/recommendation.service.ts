import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { ModelRegistryRepository } from "../../features/model-registry/workflows/catalog/model-registry.repository";
import type { ProviderDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";
import { WorkloadProfileService } from "../../features/finops/workflows/portfolio/workload-profile.service";
import { CostGuardrailService } from "../../features/finops/workflows/portfolio/cost-guardrail.service";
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

    const workloadService = new WorkloadProfileService(this.db, this.orgId);
    const workloadProfile = await workloadService.getEffective({
      teamId: preset.teamId?.toString(),
      workspaceId: preset._id.toString(),
    });
    if (workloadProfile) {
      await Promise.all(
        models.map((model) =>
          workloadService.capturePricingSnapshot(workloadProfile, model),
        ),
      );
    }
    const result = generateRecommendations(
      preset,
      models,
      providerMap,
      workloadProfile,
    );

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
    guardrailOverrideReason?: string,
  ): Promise<RecommendationSetDocument> {
    const existing = await this.repo.findByPresetId(presetId);
    if (!existing) {
      throw new RecommendationSetNotFoundError(presetId.toString());
    }

    const recommendation = existing.recommendations.find(
      (entry) => entry.tier === tier,
    );
    if (!recommendation) {
      throw new RecommendationSetNotFoundError(
        `Tier "${tier}" not found in recommendation set for preset "${presetId}"`,
      );
    }

    const preset = await this.presetService.getPreset(presetId);
    if (!preset) {
      throw new PresetNotFoundError(presetId.toString());
    }
    await new CostGuardrailService(this.db, this.orgId).enforceSelection({
      teamId: preset.teamId?.toString(),
      workspaceId: preset._id.toString(),
      selectionType: "recommendation",
      resourceId: existing._id,
      modelId: recommendation.modelId,
      costs: recommendation,
      overrideReason: guardrailOverrideReason,
      ctx,
    });

    const updated = await this.repo.updateSelection(
      existing._id,
      tier,
      ctx.actorId,
      guardrailOverrideReason,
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
          guardrailOverrideReason: guardrailOverrideReason ?? null,
        },
        headers: ctx.headers,
      }),
    );

    return updated;
  }
}
