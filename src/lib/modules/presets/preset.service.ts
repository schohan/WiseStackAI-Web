import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import type { OrganizationPlan } from "../organization/organization.schema";
import { ModelRegistryRepository } from "../model-registry/model-registry.repository";
import type {
  ModelDocument,
  ProviderDocument,
} from "../model-registry/model-registry.schema";
import { GoldenDatasetRepository } from "../golden-datasets/golden-dataset.repository";
import { DatasetNotFoundError } from "../golden-datasets/golden-dataset.schema";
import { EvaluationRepository } from "../evaluations/evaluation.repository";
import { EvaluationService } from "../evaluations/evaluation.service";
import {
  EvaluationInvalidStateError,
  EvaluationNotFoundError,
  type EvaluationDocument,
} from "../evaluations/evaluation.schema";
import type { RecommendationTier } from "../recommendation-engine/recommendation.schema";
import { PresetRepository } from "./preset.repository";
import { getDriftAccess } from "../drift/drift-access";
import {
  TIER_PRESET_LIMITS,
  DRIFT_WATCH_TYPES,
  DEFAULT_DRIFT_WATCH_TYPES,
  type CreatePresetInput,
  type UpdatePresetInput,
  type PresetDocument,
  type PresetMatchResult,
  type PresetMatchCriteria,
  type PresetRequirements,
  type CanonicalDatasetLink,
  type ValidatedSelection,
  type DriftWatchConfig,
  type DriftWatchType,
  PresetNameConflictError,
  PresetNotFoundError,
  PresetLimitError,
  PresetDatasetTeamMismatchError,
  PresetAcceptEvaluationError,
  PresetDriftWatchError,
} from "./preset.schema";

// ── Types ────────────────────────────────────────────────────────────

interface PresetContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Task type → capability mapping ──────────────────────────────────

const TASK_CAPABILITY_MAP: Record<string, string[]> = {
  chat: ["chat", "conversation"],
  code: ["code", "code-generation", "code-completion"],
  embedding: ["embedding", "embeddings"],
  vision: ["vision", "image-understanding", "multimodal"],
  summarization: ["summarization", "text-generation"],
  classification: ["classification", "text-generation"],
  extraction: ["extraction", "text-generation"],
  translation: ["translation", "text-generation"],
  reasoning: ["reasoning", "text-generation"],
  multimodal: ["multimodal", "vision", "audio"],
};

// ── Service ──────────────────────────────────────────────────────────

export class PresetService {
  private repo: PresetRepository;
  private auditRepo: AuditLogRepository;
  private modelRepo: ModelRegistryRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new PresetRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.modelRepo = new ModelRegistryRepository(db);
  }

  async createPreset(
    input: CreatePresetInput,
    ctx: PresetContext,
  ): Promise<PresetDocument> {
    if (input.teamId && input.teamId.trim() !== "") {
      const existing = await this.repo.findByNameInTeam(
        new ObjectId(input.teamId),
        input.name,
      );
      if (existing) {
        throw new PresetNameConflictError(input.name);
      }
    } else {
      const existing = await this.repo.findByNameInOrg(input.name);
      if (existing) {
        throw new PresetNameConflictError(input.name);
      }
    }

    await this.checkPresetLimit();

    const preset = await this.repo.create(input, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.create",
        resourceType: "preset",
        resourceId: preset._id,
        after: preset as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return preset;
  }

  async updatePreset(
    presetId: ObjectId,
    input: UpdatePresetInput,
    ctx: PresetContext,
  ): Promise<PresetDocument> {
    const before = await this.repo.findById(presetId);
    if (!before) {
      throw new PresetNotFoundError(presetId.toString());
    }

    if (input.name !== undefined && input.name !== before.name) {
      const existing = before.teamId
        ? await this.repo.findByNameInTeam(before.teamId, input.name)
        : await this.repo.findByNameInOrg(input.name);
      if (existing && !existing._id.equals(presetId)) {
        throw new PresetNameConflictError(input.name);
      }
    }

    const updated = await this.repo.update(presetId, input);
    if (!updated) {
      throw new PresetNotFoundError(presetId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.update",
        resourceType: "preset",
        resourceId: presetId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async deletePreset(
    presetId: ObjectId,
    ctx: PresetContext,
  ): Promise<void> {
    const before = await this.repo.findById(presetId);
    if (!before) {
      throw new PresetNotFoundError(presetId.toString());
    }

    const deleted = await this.repo.delete(presetId);
    if (!deleted) {
      throw new PresetNotFoundError(presetId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.delete",
        resourceType: "preset",
        resourceId: presetId,
        before: before as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
  }

  async getPreset(presetId: ObjectId): Promise<PresetDocument | null> {
    return this.repo.findById(presetId);
  }

  async setDriftWatch(
    presetId: ObjectId,
    input: { enabled: boolean; types?: DriftWatchType[] },
    ctx: PresetContext,
  ): Promise<PresetDocument> {
    const before = await this.repo.findById(presetId);
    if (!before) {
      throw new PresetNotFoundError(presetId.toString());
    }

    if (input.enabled) {
      if (!before.validatedSelection) {
        throw new PresetDriftWatchError(
          "Save a production model for this scenario before enabling drift monitoring.",
        );
      }

      const access = await getDriftAccess(this.db, this.orgId);
      if (!access.canConfigureWatch) {
        throw new PresetDriftWatchError(
          "Drift monitoring requires the Platform plan and the drift tracking add-on.",
        );
      }

      const types =
        input.types && input.types.length > 0
          ? input.types.filter((t) =>
              (DRIFT_WATCH_TYPES as readonly string[]).includes(t),
            )
          : DEFAULT_DRIFT_WATCH_TYPES;

      const config: DriftWatchConfig = {
        enabled: true,
        enabledAt: before.driftWatch?.enabledAt ?? new Date(),
        enabledBy: before.driftWatch?.enabledBy ?? ctx.actorId,
        types,
      };

      const updated = await this.repo.setDriftWatch(presetId, config);
      if (!updated) {
        throw new PresetNotFoundError(presetId.toString());
      }

      await this.auditRepo.log(
        createAuditEntry({
          organizationId: this.orgId,
          actor: { userId: ctx.actorId, type: "user" },
          action: "preset.update",
          resourceType: "preset",
          resourceId: presetId,
          before: { driftWatch: before.driftWatch },
          after: { driftWatch: config },
          headers: ctx.headers,
        }),
      );

      return updated;
    }

    const updated = await this.repo.setDriftWatch(presetId, null);
    if (!updated) {
      throw new PresetNotFoundError(presetId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.update",
        resourceType: "preset",
        resourceId: presetId,
        before: { driftWatch: before.driftWatch },
        after: { driftWatch: null },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async listPresets(
    teamId?: ObjectId,
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
      userId?: ObjectId;
    },
  ): Promise<PresetDocument[]> {
    return this.repo.findAccessible(teamId, options);
  }

  async clonePreset(
    presetId: ObjectId,
    newName: string,
    ctx: PresetContext,
  ): Promise<PresetDocument> {
    const source = await this.repo.findById(presetId);
    if (!source) {
      throw new PresetNotFoundError(presetId.toString());
    }

    if (source.teamId) {
      const existing = await this.repo.findByNameInTeam(source.teamId, newName);
      if (existing) {
        throw new PresetNameConflictError(newName);
      }
    } else {
      const existing = await this.repo.findByNameInOrg(newName);
      if (existing) {
        throw new PresetNameConflictError(newName);
      }
    }

    await this.checkPresetLimit();

    const cloneInput: CreatePresetInput = {
      teamId: source.teamId ? source.teamId.toString() : undefined,
      projectId: source.projectId?.toString(),
      name: newName,
      description: source.description
        ? `Cloned from "${source.name}". ${source.description}`
        : `Cloned from "${source.name}"`,
      requirements: { ...source.requirements },
      visibility: source.visibility,
    };

    const cloned = await this.repo.create(cloneInput, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.create",
        resourceType: "preset",
        resourceId: cloned._id,
        after: cloned as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return cloned;
  }

  async linkCanonicalDataset(
    presetId: ObjectId,
    input: { datasetId: string; datasetVersion: number } | null,
    ctx: PresetContext,
  ): Promise<PresetDocument> {
    const before = await this.repo.findById(presetId);
    if (!before) {
      throw new PresetNotFoundError(presetId.toString());
    }

    if (input === null) {
      const updated = await this.repo.setCanonicalDataset(presetId, null);
      if (!updated) {
        throw new PresetNotFoundError(presetId.toString());
      }
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: this.orgId,
          actor: { userId: ctx.actorId, type: "user" },
          action: "preset.update",
          resourceType: "preset",
          resourceId: presetId,
          before: { canonicalDataset: before.canonicalDataset },
          after: { canonicalDataset: null },
          headers: ctx.headers,
        }),
      );
      return updated;
    }

    const datasetRepo = new GoldenDatasetRepository(this.db, this.orgId);
    const dataset = await datasetRepo.findById(new ObjectId(input.datasetId));
    if (!dataset) {
      throw new DatasetNotFoundError(input.datasetId);
    }

    const versionOk = dataset.versions.some(
      (v) => v.version === input.datasetVersion,
    );
    if (!versionOk) {
      throw new PresetAcceptEvaluationError(
        `Dataset version ${input.datasetVersion} not found for this dataset`,
      );
    }

    if (before.teamId && !dataset.teamId.equals(before.teamId)) {
      throw new PresetDatasetTeamMismatchError();
    }

    const link: CanonicalDatasetLink = {
      datasetId: dataset._id,
      datasetVersion: input.datasetVersion,
      linkedAt: new Date(),
      linkedBy: ctx.actorId,
    };

    const updated = await this.repo.setCanonicalDataset(presetId, link);
    if (!updated) {
      throw new PresetNotFoundError(presetId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.update",
        resourceType: "preset",
        resourceId: presetId,
        before: { canonicalDataset: before.canonicalDataset },
        after: { canonicalDataset: link },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async acceptEvaluation(
    presetId: ObjectId,
    input: {
      evaluationId: ObjectId;
      tier: RecommendationTier;
      reason?: string;
    },
    ctx: PresetContext,
  ): Promise<{
    preset: PresetDocument;
    evaluation: EvaluationDocument;
    suggestLinkCanonicalDataset: boolean;
    linkCanonicalDatasetHint?: { datasetId: string; datasetVersion: number };
  }> {
    const preset = await this.repo.findById(presetId);
    if (!preset) {
      throw new PresetNotFoundError(presetId.toString());
    }

    const evalRepo = new EvaluationRepository(this.db, this.orgId);
    const evalService = new EvaluationService(this.db, this.orgId);

    const evaluation = await evalRepo.findById(input.evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(input.evaluationId.toString());
    }

    if (evaluation.status !== "completed") {
      throw new PresetAcceptEvaluationError(
        `Evaluation must be completed (current status: ${evaluation.status})`,
      );
    }

    if (!evaluation.presetId || !evaluation.presetId.equals(presetId)) {
      throw new PresetAcceptEvaluationError(
        "This evaluation is not linked to this preset. Run the evaluation with this preset selected, then accept a tier.",
      );
    }

    const tierRec = evaluation.recommendations?.recommendations.find(
      (r) => r.tier === input.tier,
    );
    if (!tierRec) {
      throw new PresetAcceptEvaluationError(
        `Recommendation tier "${input.tier}" is not available for this evaluation`,
      );
    }

    const hadCanonical = Boolean(preset.canonicalDataset);

    await evalRepo.clearAcceptedForPresetForPreset(presetId);

    let updatedEval;
    try {
      updatedEval = await evalService.selectRecommendation(
        input.evaluationId,
        input.tier,
        input.reason,
        ctx,
      );
    } catch (err) {
      if (err instanceof EvaluationInvalidStateError) {
        throw new PresetAcceptEvaluationError(err.message);
      }
      throw err;
    }

    const selection: ValidatedSelection = {
      evaluationId: input.evaluationId.toString(),
      modelId: tierRec.modelId,
      tier: input.tier,
      acceptedAt: new Date(),
      acceptedBy: ctx.actorId,
    };

    const updatedPreset = await this.repo.setValidatedSelection(
      presetId,
      selection,
    );
    if (!updatedPreset) {
      throw new PresetNotFoundError(presetId.toString());
    }

    await evalRepo.setAcceptedForPreset(input.evaluationId, presetId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.update",
        resourceType: "preset",
        resourceId: presetId,
        before: { validatedSelection: preset.validatedSelection },
        after: { validatedSelection: selection },
        headers: ctx.headers,
      }),
    );

    return {
      preset: updatedPreset,
      evaluation: updatedEval,
      suggestLinkCanonicalDataset: !hadCanonical,
      linkCanonicalDatasetHint: hadCanonical
        ? undefined
        : {
            datasetId: evaluation.datasetId.toString(),
            datasetVersion: evaluation.datasetVersion,
          },
    };
  }

  async matchPresetToModels(
    presetId: ObjectId,
  ): Promise<PresetMatchResult[]> {
    const preset = await this.repo.findById(presetId);
    if (!preset) {
      throw new PresetNotFoundError(presetId.toString());
    }

    const { models } = await this.modelRepo.findModels({
      status: "active",
      limit: 100,
    });

    const providers = await this.modelRepo.findProviders();
    const providerMap = new Map<string, ProviderDocument>(
      providers.map((p) => [p._id.toString(), p]),
    );

    const results: PresetMatchResult[] = [];

    for (const model of models) {
      const criteria = this.evaluateCriteria(
        model,
        providerMap.get(model.providerId.toString()),
        preset.requirements,
      );
      const fitScore = this.calculateFitScore(criteria);

      if (fitScore > 0) {
        const provider = providerMap.get(model.providerId.toString());
        const pricing = model.pricing ?? {
          input1kTokens: 0,
          output1kTokens: 0,
          currency: "USD",
        };
        results.push({
          modelId: model._id.toString(),
          modelName: model.displayName ?? model.identifier,
          providerName: provider?.name ?? "Unknown",
          fitScore,
          criteriaMet: criteria,
          pricing,
          contextWindow: model.contextWindow ?? 0,
        });
      }
    }

    results.sort((a, b) => b.fitScore - a.fitScore);

    return results;
  }

  // ── Private helpers ──────────────────────────────────────────────

  private evaluateCriteria(
    model: ModelDocument,
    provider: ProviderDocument | undefined,
    req: PresetRequirements,
  ): PresetMatchCriteria {
    return {
      taskType: this.matchesTaskType(model, req.taskType),
      performance: this.matchesPerformance(model, req.minPerformance),
      latency: true, // Latency data requires runtime benchmarks; always passes for registry matching
      budget: this.matchesBudget(model, req.maxBudget),
      compliance: this.matchesCompliance(model, req.compliance),
      providers: this.matchesProviderPrefs(model, provider, req.providers),
      deployment: this.matchesDeployment(model, provider, req.deployment),
      contextWindow: this.matchesContextWindow(model, req.minContextWindow),
    };
  }

  private matchesTaskType(model: ModelDocument, taskType: string): boolean {
    const capabilities = model.capabilities ?? [];
    const requiredCaps = TASK_CAPABILITY_MAP[taskType] ?? [taskType];
    return requiredCaps.some((cap) =>
      capabilities.some((mc) => mc.toLowerCase() === cap.toLowerCase()),
    );
  }

  private matchesPerformance(
    model: ModelDocument,
    minPerf?: Record<string, number | undefined>,
  ): boolean {
    if (!minPerf) return true;

    const benchmarks = model.benchmarks ?? {};
    for (const [key, threshold] of Object.entries(minPerf)) {
      if (threshold == null) continue;
      const modelScore = benchmarks[key];
      if (modelScore == null || modelScore < threshold) return false;
    }
    return true;
  }

  private matchesBudget(
    model: ModelDocument,
    maxBudget?: { monthlyUsd?: number; perRequestUsd?: number },
  ): boolean {
    if (!maxBudget) return true;

    if (maxBudget.perRequestUsd != null) {
      const pricing = model.pricing;
      if (!pricing) return false;
      const avgCostPerRequest =
        (pricing.input1kTokens + pricing.output1kTokens) / 2;
      if (avgCostPerRequest > maxBudget.perRequestUsd) return false;
    }

    return true;
  }

  private matchesCompliance(
    model: ModelDocument,
    compliance?: {
      hipaa?: boolean;
      gdpr?: boolean;
      soc2?: boolean;
      dataResidency?: string[];
    },
  ): boolean {
    if (!compliance) return true;

    const modelCompliance = model.compliance ?? {
      hipaa: false,
      gdpr: false,
      soc2: false,
      dataResidency: [],
    };

    if (compliance.hipaa && !modelCompliance.hipaa) return false;
    if (compliance.gdpr && !modelCompliance.gdpr) return false;
    if (compliance.soc2 && !modelCompliance.soc2) return false;

    if (compliance.dataResidency?.length) {
      const modelRegions = modelCompliance.dataResidency ?? [];
      const hasRequired = compliance.dataResidency.every((r) =>
        modelRegions.some((mr) => mr.toLowerCase() === r.toLowerCase()),
      );
      if (!hasRequired) return false;
    }

    return true;
  }

  private matchesProviderPrefs(
    model: ModelDocument,
    provider: ProviderDocument | undefined,
    prefs?: { preferred?: string[]; excluded?: string[] },
  ): boolean {
    if (!prefs || !provider) return true;

    if (prefs.excluded?.length) {
      if (
        prefs.excluded.some(
          (e) => e.toLowerCase() === provider.slug.toLowerCase(),
        )
      )
        return false;
    }

    if (prefs.preferred?.length) {
      return prefs.preferred.some(
        (p) => p.toLowerCase() === provider.slug.toLowerCase(),
      );
    }

    return true;
  }

  private matchesDeployment(
    model: ModelDocument,
    provider: ProviderDocument | undefined,
    deployment?: { type?: string; regions?: string[] },
  ): boolean {
    if (!deployment) return true;

    const deploymentOptions = model.deploymentOptions ?? [];

    if (deployment.type) {
      const hasType = deploymentOptions.some(
        (opt) => opt.toLowerCase() === deployment.type!.toLowerCase(),
      );
      if (!hasType) return false;
    }

    if (deployment.regions?.length && provider) {
      const providerRegions = provider.regions ?? [];
      const hasRegion = deployment.regions.some((r) =>
        providerRegions.some((pr) => pr.toLowerCase() === r.toLowerCase()),
      );
      if (!hasRegion) return false;
    }

    return true;
  }

  private matchesContextWindow(
    model: ModelDocument,
    minContextWindow?: number,
  ): boolean {
    if (minContextWindow == null) return true;
    const contextWindow = model.contextWindow ?? 0;
    return contextWindow >= minContextWindow;
  }

  private calculateFitScore(criteria: PresetMatchCriteria): number {
    const weights: Record<keyof PresetMatchCriteria, number> = {
      taskType: 25,
      performance: 20,
      budget: 15,
      compliance: 15,
      contextWindow: 10,
      providers: 5,
      deployment: 5,
      latency: 5,
    };

    let score = 0;
    let totalWeight = 0;

    for (const [key, weight] of Object.entries(weights)) {
      totalWeight += weight;
      if (criteria[key as keyof PresetMatchCriteria]) {
        score += weight;
      }
    }

    return Math.round((score / totalWeight) * 100);
  }

  private async checkPresetLimit(): Promise<void> {
    const org = await this.db
      .collection("organizations")
      .findOne({ _id: this.orgId });

    if (!org) return;

    const plan = org.plan as OrganizationPlan;
    const limit = TIER_PRESET_LIMITS[plan];

    if (limit === -1) return;

    const currentCount = await this.repo.countByOrg();
    if (currentCount >= limit) {
      throw new PresetLimitError(limit);
    }
  }
}
