import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import type { OrganizationPlan } from "../organization/organization.schema";
import { ModelRegistryRepository } from "../../features/model-registry/workflows/catalog/model-registry.repository";
import { InferenceRegistryService } from "../../features/model-registry/workflows/catalog/inference-registry.service";
import type {
  ModelDocument,
  ProviderDocument,
} from "../../features/model-registry/workflows/catalog/model-registry.schema";
import { BenchmarkRepository } from "../../features/benchmarks/workflows/runs/benchmark.repository";
import { meetsBudget, projectCost } from "../../features/finops/workflows/portfolio/cost-projection";
import type { WorkloadScenario } from "../../features/finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../features/finops/workflows/portfolio/workload-profile.service";
import { CompliancePolicyRepository } from "../compliance/compliance.repository";
import { evaluateModelCompliance } from "../compliance/policy-evaluator";
import { getComplianceAccess } from "../compliance/compliance-access";
import { PresetRepository } from "./preset.repository";
import { BenchmarkScenarioService } from "../benchmark-scenarios/benchmark-scenario.service";
import {
  TIER_WORKSPACE_LIMITS,
  type CreatePresetInput,
  type UpdatePresetInput,
  type PresetDocument,
  type PresetMatchResult,
  type PresetMatchCriteria,
  type PresetRequirements,
  PresetNameConflictError,
  PresetNotFoundError,
  WorkspaceLimitError,
  WorkspaceDeleteBlockedError,
} from "./preset.schema";

// ── Types ────────────────────────────────────────────────────────────

interface PresetContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Task type → capability mapping ──────────────────────────────────

const TASK_CAPABILITY_MAP: Record<string, string[]> = {
  chat: ["chat", "conversation", "text-to-text", "text-generation"],
  code: ["code", "code-generation", "code-completion"],
  embedding: ["embedding", "embeddings"],
  vision: ["vision", "image-understanding", "multimodal"],
  summarization: ["summarization", "text-generation", "text-to-text"],
  classification: ["classification", "text-generation", "text-to-text"],
  extraction: ["extraction", "text-generation", "text-to-text"],
  translation: ["translation", "text-generation", "text-to-text"],
  reasoning: ["reasoning", "text-generation", "text-to-text"],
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

    await this.checkWorkspaceLimit();
    if (input.scenarioId) await this.assertScenarioExists(input.scenarioId);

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

    if (input.scenarioId) await this.assertScenarioExists(input.scenarioId);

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

  /** Throws BenchmarkScenarioNotFoundError for an id the scenario catalog doesn't know. */
  private async assertScenarioExists(scenarioId: string): Promise<void> {
    await new BenchmarkScenarioService(this.db).getScenario(scenarioId);
  }

  /** Pin a prompt version to the workspace, or clear it with null. The caller checks the version exists. */
  async setPinnedPrompt(
    presetId: ObjectId,
    pin: { templateId: ObjectId; version: number } | null,
    ctx: PresetContext,
  ): Promise<PresetDocument> {
    const before = await this.repo.findById(presetId);
    if (!before) throw new PresetNotFoundError(presetId.toString());
    const updated = await this.repo.setPinnedPrompt(
      presetId,
      pin ? { ...pin, pinnedAt: new Date(), pinnedBy: ctx.actorId } : null,
    );
    if (!updated) throw new PresetNotFoundError(presetId.toString());
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "preset.prompt_pin",
        resourceType: "preset",
        resourceId: presetId,
        before: { pinnedPrompt: before.pinnedPrompt ?? null },
        after: { pinnedPrompt: updated.pinnedPrompt ?? null },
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

    const evalRepo = new BenchmarkRepository(this.db, this.orgId);
    const [running, queued, monitoring] = await Promise.all([
      evalRepo.findByPreset(presetId, "running"),
      evalRepo.findByPreset(presetId, "queued"),
      evalRepo.findWithDriftWatchEnabled(presetId),
    ]);
    if (monitoring.length > 0) {
      throw new WorkspaceDeleteBlockedError("monitoring_enabled");
    }
    if (running.length > 0 || queued.length > 0) {
      throw new WorkspaceDeleteBlockedError("active_benchmarks");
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

    await this.checkWorkspaceLimit();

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

  async matchPresetToModels(
    presetId: ObjectId,
  ): Promise<PresetMatchResult[]> {
    const preset = await this.repo.findById(presetId);
    if (!preset) {
      throw new PresetNotFoundError(presetId.toString());
    }

    const inferenceRegistry = new InferenceRegistryService(this.db);
    const { models: inferenceRows } =
      await inferenceRegistry.browseInferenceRegistry({
        status: "active",
        limit: 100,
      });

    const providers = await this.modelRepo.findProviders();
    const providerMap = new Map<string, ProviderDocument>(
      providers.map((p) => [p._id.toString(), p]),
    );
    const workloadProfile = await new WorkloadProfileService(
      this.db,
      this.orgId,
    ).getEffective({
      teamId: preset.teamId?.toString(),
      workspaceId: preset._id.toString(),
    });
    const activePolicies = await new CompliancePolicyRepository(
      this.db,
      this.orgId,
    ).list(true);
    const policies = activePolicies.length > 0 &&
      (await getComplianceAccess(this.db, this.orgId)).policiesEnabled
      ? activePolicies
      : [];

    const results: PresetMatchResult[] = [];

    for (const row of inferenceRows) {
      const selectionId = row.catalogModelId;
      if (!selectionId) continue;

      const model = await this.modelRepo.findModelById(new ObjectId(selectionId));
      if (!model) continue;

      const criteria = this.evaluateCriteria(
        model,
        providerMap.get(model.providerId.toString()),
        preset.requirements,
        workloadProfile?.scenarios.base,
        evaluateModelCompliance(
          model,
          providerMap.get(model.providerId.toString()),
          policies,
        ).decision === "compliant",
      );
      const fitScore = this.calculateFitScore(criteria);

      if (criteria.compliance && fitScore > 0) {
        const provider = providerMap.get(model.providerId.toString());
        const pricing = row.pricing ?? model.pricing ?? {
          input1kTokens: 0,
          output1kTokens: 0,
          currency: "USD",
        };
        results.push({
          modelId: selectionId,
          modelName: row.name,
          providerName: row.providerLabel ?? provider?.name ?? "Unknown",
          fitScore,
          criteriaMet: criteria,
          pricing,
          contextWindow: row.contextTokens || model.contextWindow || 0,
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
    workload?: WorkloadScenario,
    policyCompliant = true,
  ): PresetMatchCriteria {
    return {
      taskType: this.matchesTaskType(model, req.taskType),
      performance: this.matchesPerformance(model, req.minPerformance),
      latency: true, // Latency data requires runtime benchmarks; always passes for registry matching
      budget: this.matchesBudget(model, req.maxBudget, workload),
      compliance: policyCompliant && this.matchesCompliance(model, req.compliance),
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

    const leaderboardScores = model.leaderboardScores ?? {};
    for (const [key, threshold] of Object.entries(minPerf)) {
      if (threshold == null) continue;
      const modelScore = leaderboardScores[key];
      if (modelScore == null || modelScore < threshold) return false;
    }
    return true;
  }

  private matchesBudget(
    model: ModelDocument,
    maxBudget?: { monthlyUsd?: number; perRequestUsd?: number },
    workload?: WorkloadScenario,
  ): boolean {
    if (!maxBudget) return true;
    if (!workload || !model.pricing) return false;
    return meetsBudget(
      projectCost(workload, {
        inputUsdPer1kTokens: model.pricing.input1kTokens,
        outputUsdPer1kTokens: model.pricing.output1kTokens,
        currency: model.pricing.currency,
      }),
      maxBudget,
    );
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

  private async checkWorkspaceLimit(): Promise<void> {
    const org = await this.db
      .collection("organizations")
      .findOne({ _id: this.orgId });

    if (!org) return;

    const plan = org.plan as OrganizationPlan;
    const limit = TIER_WORKSPACE_LIMITS[plan];

    if (limit === -1) return;

    const currentCount = await this.repo.countByOrg();
    if (currentCount >= limit) {
      throw new WorkspaceLimitError(limit);
    }
  }
}
