import { projectActivity } from "./project-activity";
import { effectiveOrgLimits } from "../../features/billing/workflows/accounts/org-limits";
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
import { PERF_LEADERBOARD_KEY } from "../../features/model-scoring/workflows/scoring/model-scoring.schema";
import { complianceGaps } from "../../find/model-filter";
import type { WorkloadScenario } from "../../features/finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../features/finops/workflows/portfolio/workload-profile.service";
import { CompliancePolicyRepository } from "../compliance/compliance.repository";
import { evaluateModelCompliance } from "../compliance/policy-evaluator";
import { getComplianceAccess } from "../compliance/compliance-access";
import { ProjectRepository } from "./project.repository";
import {
  type CreateProjectInput,
  type UpdateProjectInput,
  type ProjectDocument,
  type ProjectMatchResult,
  type ProjectMatchCriteria,
  type ProjectRequirements,
  type ComplianceRequirements,
  ProjectNameConflictError,
  ProjectNotFoundError,
  ProjectLimitError,
  ProjectDeleteBlockedError,
} from "./project.schema";

// ── Types ────────────────────────────────────────────────────────────

interface ProjectContext {
  headers: Headers;
  actorId: ObjectId;
}

/** The registry's own cap on one page: every active model fits. */
const ALL_MODELS = 15_000;

// ── Task type → capability mapping ──────────────────────────────────

const TASK_CAPABILITY_MAP: Record<string, string[]> = {
  /** What a project gets when nobody chose a task: any model that writes text. */
  general: ["chat", "text-to-text", "text-generation"],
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

export class ProjectService {
  private repo: ProjectRepository;
  private auditRepo: AuditLogRepository;
  private modelRepo: ModelRegistryRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new ProjectRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.modelRepo = new ModelRegistryRepository(db);
  }

  async createProject(
    input: CreateProjectInput,
    ctx: ProjectContext,
  ): Promise<ProjectDocument> {
    if (input.teamId && input.teamId.trim() !== "") {
      const existing = await this.repo.findByNameInTeam(
        new ObjectId(input.teamId),
        input.name,
      );
      if (existing) {
        throw new ProjectNameConflictError(input.name);
      }
    } else {
      const existing = await this.repo.findByNameInOrg(input.name);
      if (existing) {
        throw new ProjectNameConflictError(input.name);
      }
    }

    await this.checkProjectLimit();

    const project = await this.repo.create(input, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "project.create",
        resourceType: "project",
        resourceId: project._id,
        after: project as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return project;
  }

  async updateProject(
    projectId: ObjectId,
    input: UpdateProjectInput,
    ctx: ProjectContext,
  ): Promise<ProjectDocument> {
    const before = await this.repo.findById(projectId);
    if (!before) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    if (input.name !== undefined && input.name !== before.name) {
      const existing = before.teamId
        ? await this.repo.findByNameInTeam(before.teamId, input.name)
        : await this.repo.findByNameInOrg(input.name);
      if (existing && !existing._id.equals(projectId)) {
        throw new ProjectNameConflictError(input.name);
      }
    }

    const updated = await this.repo.update(projectId, input);
    if (!updated) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "project.update",
        resourceType: "project",
        resourceId: projectId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  /** Pin a prompt version to the project, or clear it with null. The caller checks the version exists. */
  async setPinnedPrompt(
    projectId: ObjectId,
    pin: { templateId: ObjectId; version: number } | null,
    ctx: ProjectContext,
  ): Promise<ProjectDocument> {
    const before = await this.repo.findById(projectId);
    if (!before) throw new ProjectNotFoundError(projectId.toString());
    const updated = await this.repo.setPinnedPrompt(
      projectId,
      pin ? { ...pin, pinnedAt: new Date(), pinnedBy: ctx.actorId } : null,
    );
    if (!updated) throw new ProjectNotFoundError(projectId.toString());
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "project.prompt_pin",
        resourceType: "project",
        resourceId: projectId,
        before: { pinnedPrompt: before.pinnedPrompt ?? null },
        after: { pinnedPrompt: updated.pinnedPrompt ?? null },
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  async deleteProject(
    projectId: ObjectId,
    ctx: ProjectContext,
  ): Promise<void> {
    const before = await this.repo.findById(projectId);
    if (!before) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    const activity = await projectActivity(this.db, this.orgId, projectId);
    if (activity.answerChecks + activity.newModelWatches + activity.approvedWatches > 0) {
      throw new ProjectDeleteBlockedError("monitoring_enabled");
    }
    if (activity.activeRuns.length > 0) {
      throw new ProjectDeleteBlockedError("active_benchmarks");
    }

    const deleted = await this.repo.delete(projectId);
    if (!deleted) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "project.delete",
        resourceType: "project",
        resourceId: projectId,
        before: before as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
  }

  async getProject(projectId: ObjectId): Promise<ProjectDocument | null> {
    return this.repo.findById(projectId);
  }

  async listProjects(
    teamId?: ObjectId,
    options?: {
      excludeCreatedByUserIds?: ObjectId[];
      userId?: ObjectId;
    },
  ): Promise<ProjectDocument[]> {
    return this.repo.findAccessible(teamId, options);
  }

  async cloneProject(
    projectId: ObjectId,
    newName: string,
    ctx: ProjectContext,
  ): Promise<ProjectDocument> {
    const source = await this.repo.findById(projectId);
    if (!source) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    if (source.teamId) {
      const existing = await this.repo.findByNameInTeam(source.teamId, newName);
      if (existing) {
        throw new ProjectNameConflictError(newName);
      }
    } else {
      const existing = await this.repo.findByNameInOrg(newName);
      if (existing) {
        throw new ProjectNameConflictError(newName);
      }
    }

    await this.checkProjectLimit();

    const cloneInput: CreateProjectInput = {
      teamId: source.teamId ? source.teamId.toString() : undefined,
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
        action: "project.create",
        resourceType: "project",
        resourceId: cloned._id,
        after: cloned as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return cloned;
  }

  /** The best fits among every active registry model, at most `limit` of them. */
  async matchProjectToModels(
    projectId: ObjectId,
    { limit = 100 }: { limit?: number } = {},
  ): Promise<ProjectMatchResult[]> {
    const project = await this.repo.findById(projectId);
    if (!project) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    const inferenceRegistry = new InferenceRegistryService(this.db);
    const { models: inferenceRows } =
      await inferenceRegistry.browseInferenceRegistry({
        status: "active",
        limit: ALL_MODELS,
      });
    const models = await this.modelRepo.findModelsByIds(
      inferenceRows.flatMap((row) => (row.catalogModelId ? [new ObjectId(row.catalogModelId)] : [])),
    );
    const modelById = new Map(models.map((model) => [model._id.toString(), model]));

    const providers = await this.modelRepo.findProviders();
    const providerMap = new Map<string, ProviderDocument>(
      providers.map((p) => [p._id.toString(), p]),
    );
    const workloadProfile = await new WorkloadProfileService(
      this.db,
      this.orgId,
    ).getEffective({
      teamId: project.teamId?.toString(),
      projectId: project._id.toString(),
    });
    const activePolicies = await new CompliancePolicyRepository(
      this.db,
      this.orgId,
    ).list(true);
    const policies = activePolicies.length > 0 &&
      (await getComplianceAccess(this.db, this.orgId)).policiesEnabled
      ? activePolicies
      : [];

    const results: ProjectMatchResult[] = [];

    for (const row of inferenceRows) {
      const selectionId = row.catalogModelId;
      if (!selectionId) continue;

      const model = modelById.get(selectionId);
      if (!model) continue;

      const criteria = this.evaluateCriteria(
        model,
        providerMap.get(model.providerId.toString()),
        project.requirements,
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
          publishedScore: model.leaderboardScores?.[PERF_LEADERBOARD_KEY] ?? null,
          variant: row.inferenceId.split(":")[1] ?? null,
        });
      }
    }

    results.sort((a, b) => b.fitScore - a.fitScore);

    return results.slice(0, limit);
  }

  // ── Private helpers ──────────────────────────────────────────────

  private evaluateCriteria(
    model: ModelDocument,
    provider: ProviderDocument | undefined,
    req: ProjectRequirements,
    workload?: WorkloadScenario,
    policyCompliant = true,
  ): ProjectMatchCriteria {
    return {
      taskType: this.matchesTaskType(model, req.taskType),
      performance: this.matchesPerformance(model, req.minPerformance),
      latency: true, // Latency data requires runtime benchmarks; always passes for registry matching
      // Budget limits live on each benchmark, not on the project.
      budget: true,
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

  private matchesCompliance(model: ModelDocument, compliance?: ComplianceRequirements): boolean {
    return complianceGaps(model.compliance, compliance).length === 0;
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

  private calculateFitScore(criteria: ProjectMatchCriteria): number {
    const weights: Record<keyof ProjectMatchCriteria, number> = {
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
      if (criteria[key as keyof ProjectMatchCriteria]) {
        score += weight;
      }
    }

    return Math.round((score / totalWeight) * 100);
  }

  /** The org's `maxProjects`: its plan default or a per-org override on its billing account. */
  private async checkProjectLimit(): Promise<void> {
    const limit = (await effectiveOrgLimits(this.db, this.orgId)).maxProjects;
    if (limit === -1) return;
    const currentCount = await this.repo.countByOrg();
    if (currentCount >= limit) {
      throw new ProjectLimitError(limit);
    }
  }
}
