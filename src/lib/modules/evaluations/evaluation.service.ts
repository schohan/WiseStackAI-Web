import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import type { OrganizationPlan } from "../organization/organization.schema";
import { BillingRepository } from "../billing/billing.repository";
import { InsufficientCreditsError } from "../billing/billing.schema";
import { GoldenDatasetRepository } from "../golden-datasets/golden-dataset.repository";
import {
  MODELS_COLLECTION,
  PROVIDERS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../model-registry/model-registry.schema";
import { EvaluationScenarioService } from "../evaluation-scenarios/evaluation-scenario.service";
import type {
  Recommendation,
  RecommendationTier,
} from "../recommendation-engine/recommendation.schema";
import { PresetRepository } from "../presets/preset.repository";
import { EvaluationRepository } from "./evaluation.repository";
import {
  TIER_EVALUATION_LIMITS,
  type EvaluationDocument,
  type EvaluationResultDocument,
  type EvaluationSummary,
  type CreateEvaluationInput,
  type ModelResult,
  type SharedWith,
  EvaluationNotFoundError,
  EvaluationLimitError,
  EvaluationInvalidStateError,
} from "./evaluation.schema";

/** Credits per (model × sample). Used for estimated cost and deduction. */
const CREDITS_PER_MODEL_SAMPLE = 1;

/** Balance below this after a run triggers a low-balance warning. */
const LOW_BALANCE_WARNING_THRESHOLD = 10;

// ── Types ────────────────────────────────────────────────────────────

interface EvaluationContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Service ──────────────────────────────────────────────────────────

export class EvaluationService {
  private repo: EvaluationRepository;
  private datasetRepo: GoldenDatasetRepository;
  private auditRepo: AuditLogRepository;
  private billingRepo: BillingRepository;
  private scenarioService: EvaluationScenarioService;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new EvaluationRepository(db, orgId);
    this.datasetRepo = new GoldenDatasetRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.billingRepo = new BillingRepository(db, orgId);
    this.scenarioService = new EvaluationScenarioService(db);
  }

  /**
   * Compute estimated credit cost for an evaluation (models × samples).
   * Used before run to check balance and for UI estimate.
   */
  static estimateCreditCost(modelCount: number, sampleCount: number): number {
    return modelCount * sampleCount * CREDITS_PER_MODEL_SAMPLE;
  }

  async createEvaluation(
    input: CreateEvaluationInput,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    if (input.scenarioId) {
      const scenario = await this.scenarioService.getScenario(input.scenarioId);
      if (input.config.metrics.length === 0) {
        input.config.metrics = scenario.evalMetrics;
      }
    }

    const dataset = await this.datasetRepo.findById(
      new ObjectId(input.datasetId),
    );
    if (!dataset) {
      throw new EvaluationNotFoundError(
        `Dataset "${input.datasetId}" not found`,
      );
    }

    const versionRef = dataset.versions.find(
      (v) => v.version === input.datasetVersion,
    );
    if (!versionRef) {
      throw new EvaluationNotFoundError(
        `Dataset version ${input.datasetVersion} not found`,
      );
    }

    await this.validateModelsExist(input.modelIds);
    await this.checkEvaluationLimit();

    const evaluation = await this.repo.create(input, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.create",
        resourceType: "evaluation",
        resourceId: evaluation._id,
        after: { name: evaluation.name, status: evaluation.status },
        headers: ctx.headers,
      }),
    );

    return evaluation;
  }

  async runEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (evaluation.status !== "pending") {
      throw new EvaluationInvalidStateError(evaluation.status, "run");
    }

    const versionDoc = await this.datasetRepo.getVersionByNumber(
      evaluation.datasetId,
      evaluation.datasetVersion,
    );
    const samples = versionDoc?.samples ?? [];
    const modelCount = evaluation.modelIds.length;
    const sampleCount = samples.length;
    const creditCost = EvaluationService.estimateCreditCost(
      modelCount,
      sampleCount,
    );

    if (creditCost > 0) {
      const balance = await this.billingRepo.getBalance();
      if (balance < creditCost) {
        throw new InsufficientCreditsError(balance, creditCost);
      }
      const newBalance = await this.billingRepo.deductCredits(
        creditCost,
        "evaluation_run",
        { evaluationId },
      );
      if (newBalance === null) {
        throw new InsufficientCreditsError(balance, creditCost);
      }
    }

    await this.repo.updateStatus(evaluationId, "running", {
      startedAt: new Date(),
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.run",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { status: "pending" },
        after: { status: "running" },
        headers: ctx.headers,
      }),
    );

    try {
      const models = await this.loadModels(evaluation.modelIds);

      const results = this.generateMockResults(
        evaluation,
        samples.map((s) => ({ input: s.input, expectedOutput: s.expectedOutput })),
        models,
      );

      await this.repo.saveResults(results);

      const summary = this.computeSummary(
        results,
        evaluation.modelIds,
        evaluation.config.metrics,
      );

      await this.repo.saveSummary(evaluationId, summary);
      const recommendations = await this.generateEvaluationRecommendations(
        evaluation,
        summary,
        results,
        models,
      );
      await this.repo.saveRecommendations(evaluationId, recommendations);

      const completed = await this.repo.updateStatus(
        evaluationId,
        "completed",
        { completedAt: new Date() },
      );

      if (evaluation.presetId) {
        const presetRepo = new PresetRepository(this.db, this.orgId);
        await presetRepo.update(evaluation.presetId, {
          lastEvaluationId: evaluationId.toString(),
        });
      }

      await this.auditRepo.log(
        createAuditEntry({
          organizationId: this.orgId,
          actor: { userId: ctx.actorId, type: "user" },
          action: "evaluation.complete",
          resourceType: "evaluation",
          resourceId: evaluationId,
          after: { status: "completed", summary },
          headers: ctx.headers,
        }),
      );

      return completed ?? evaluation;
    } catch (err) {
      await this.repo.updateStatus(evaluationId, "failed");
      if (creditCost > 0) {
        await this.billingRepo.addCredits(creditCost, "refund", {
          referenceId: evaluationId.toString(),
        });
      }
      throw err;
    }
  }

  async getEvaluation(
    evaluationId: ObjectId,
  ): Promise<EvaluationDocument | null> {
    return this.repo.findById(evaluationId);
  }

  /**
   * Returns estimated credit cost for an evaluation (for UI / Flow 2.2).
   * Based on models × samples.
   */
  async getEstimatedCreditCost(
    evaluationId: ObjectId,
  ): Promise<{ estimatedCredits: number; modelCount: number; sampleCount: number }> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    const versionDoc = await this.datasetRepo.getVersionByNumber(
      evaluation.datasetId,
      evaluation.datasetVersion,
    );
    const sampleCount = versionDoc?.samples?.length ?? 0;
    const modelCount = evaluation.modelIds.length;
    const estimatedCredits = EvaluationService.estimateCreditCost(
      modelCount,
      sampleCount,
    );
    return { estimatedCredits, modelCount, sampleCount };
  }

  async getEvaluationReport(
    evaluationId: ObjectId,
  ): Promise<{
    evaluation: EvaluationDocument;
    results: EvaluationResultDocument[];
    total: number;
  }> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    const { results, total } = await this.repo.getResults(evaluationId, 0, 500);

    return { evaluation, results, total };
  }

  async getResults(
    evaluationId: ObjectId,
    skip = 0,
    limit = 100,
  ): Promise<{
    results: EvaluationResultDocument[];
    total: number;
  }> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    return this.repo.getResults(evaluationId, skip, limit);
  }

  async getRecommendations(
    evaluationId: ObjectId,
  ): Promise<EvaluationDocument["recommendations"] | null> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    return evaluation.recommendations ?? null;
  }

  async selectRecommendation(
    evaluationId: ObjectId,
    tier: RecommendationTier,
    reason: string | undefined,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    if (evaluation.status !== "completed") {
      throw new EvaluationInvalidStateError(evaluation.status, "select recommendation");
    }
    if (!evaluation.recommendations?.recommendations.some((r) => r.tier === tier)) {
      throw new Error(`Recommendation tier "${tier}" is not available`);
    }

    const updated = await this.repo.selectRecommendation(
      evaluationId,
      tier,
      ctx.actorId,
      reason,
    );
    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.recommendation.select",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { selectedTier: evaluation.recommendations.selectedTier },
        after: { selectedTier: tier, overrideReason: reason },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async cancelEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (evaluation.status !== "pending" && evaluation.status !== "running") {
      throw new EvaluationInvalidStateError(evaluation.status, "cancel");
    }

    const updated = await this.repo.updateStatus(evaluationId, "cancelled");

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.cancel",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { status: evaluation.status },
        after: { status: "cancelled" },
        headers: ctx.headers,
      }),
    );

    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    return updated;
  }

  async listEvaluations(
    teamId?: ObjectId,
    projectId?: ObjectId,
    status?: EvaluationDocument["status"],
    presetId?: ObjectId,
  ): Promise<EvaluationDocument[]> {
    if (presetId) {
      return this.repo.findByPreset(presetId, status);
    }
    if (projectId) {
      return this.repo.findByProject(projectId, status);
    }
    if (teamId) {
      return this.repo.findByTeam(teamId, status);
    }
    return this.repo.findAll(status);
  }

  // ── Export ───────────────────────────────────────────────────────

  async exportAsCSV(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<{ csv: string; filename: string }> {
    const { evaluation, results } =
      await this.getEvaluationReport(evaluationId);

    const models = await this.loadModels(evaluation.modelIds);
    const modelNameMap = new Map(
      models.map((m) => [m._id.toString(), m.displayName]),
    );

    const metrics = evaluation.config.metrics;
    const headers = [
      "Model",
      "Sample",
      "Run",
      ...metrics,
      "Latency (ms)",
      "Tokens",
      "Cost",
    ];

    const rows = results.map((r) => [
      modelNameMap.get(r.modelId.toString()) ?? r.modelId.toString(),
      r.sampleIndex,
      r.runIndex,
      ...metrics.map((m) => r.scores[m]?.toFixed(4) ?? ""),
      r.metadata.latencyMs,
      r.metadata.tokenCount,
      r.metadata.cost.toFixed(6),
    ]);

    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const filename = `${evaluation.name.replace(/\s+/g, "_")}_results.csv`;

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.export",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { format: "csv" },
        headers: ctx.headers,
      }),
    );

    return { csv, filename };
  }

  async exportAsJSON(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<{ json: Record<string, unknown>; filename: string }> {
    const { evaluation, results } =
      await this.getEvaluationReport(evaluationId);

    const models = await this.loadModels(evaluation.modelIds);
    const modelNameMap = new Map(
      models.map((m) => [m._id.toString(), m.displayName]),
    );

    const json: Record<string, unknown> = {
      evaluation: {
        id: evaluation._id,
        name: evaluation.name,
        description: evaluation.description,
        status: evaluation.status,
        config: evaluation.config,
        startedAt: evaluation.startedAt,
        completedAt: evaluation.completedAt,
        createdAt: evaluation.createdAt,
      },
      summary: evaluation.summary,
      models: models.map((m) => ({
        id: m._id,
        name: m.displayName,
        provider: m.providerId,
      })),
      results: results.map((r) => ({
        model: modelNameMap.get(r.modelId.toString()) ?? r.modelId.toString(),
        modelId: r.modelId,
        sampleIndex: r.sampleIndex,
        runIndex: r.runIndex,
        input: r.input,
        expectedOutput: r.expectedOutput,
        actualOutput: r.actualOutput,
        scores: r.scores,
        metadata: r.metadata,
      })),
    };

    const filename = `${evaluation.name.replace(/\s+/g, "_")}_results.json`;

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.export",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { format: "json" },
        headers: ctx.headers,
      }),
    );

    return { json, filename };
  }

  // ── Sharing ─────────────────────────────────────────────────────

  async shareEvaluation(
    evaluationId: ObjectId,
    userIds: string[],
    ctx: EvaluationContext,
  ): Promise<SharedWith[]> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (evaluation.status !== "completed") {
      throw new EvaluationInvalidStateError(evaluation.status, "share");
    }

    await this.validateOrgMembers(userIds);

    const now = new Date();
    const existingUserIds = new Set(
      (evaluation.sharedWith ?? []).map((s) => s.userId.toString()),
    );

    const newEntries: SharedWith[] = userIds
      .filter((uid) => !existingUserIds.has(uid))
      .map((uid) => ({
        userId: new ObjectId(uid),
        sharedAt: now,
        sharedBy: ctx.actorId,
      }));

    if (newEntries.length > 0) {
      await this.repo.addSharedWith(evaluationId, newEntries);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.share",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { sharedWithUserIds: userIds },
        headers: ctx.headers,
      }),
    );

    return this.repo.getSharedWith(evaluationId);
  }

  async getSharedWith(evaluationId: ObjectId): Promise<SharedWith[]> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    return this.repo.getSharedWith(evaluationId);
  }

  // ── Mock evaluation engine ────────────────────────────────────────

  private generateMockResults(
    evaluation: EvaluationDocument,
    samples: Array<{ input: string; expectedOutput: string }>,
    models: ModelDocument[],
  ): Omit<EvaluationResultDocument, "_id">[] {
    const results: Omit<EvaluationResultDocument, "_id">[] = [];
    const now = new Date();

    for (let si = 0; si < samples.length; si++) {
      const sample = samples[si];

      for (const model of models) {
        for (let ri = 0; ri < evaluation.config.runsPerSample; ri++) {
          const scores: Record<string, number> = {};
          for (const metric of evaluation.config.metrics) {
            scores[metric] = this.mockScore(metric);
          }

          results.push({
            evaluationId: evaluation._id,
            organizationId: this.orgId,
            modelId: model._id,
            sampleIndex: si,
            runIndex: ri,
            input: sample.input,
            expectedOutput: sample.expectedOutput,
            actualOutput: this.mockOutput(sample.expectedOutput, model.displayName),
            scores,
            metadata: {
              latencyMs: this.mockLatency(model),
              tokenCount: this.mockTokenCount(sample.input, sample.expectedOutput),
              cost: this.mockCost(model),
            },
            createdAt: now,
          });
        }
      }
    }

    return results;
  }

  private mockScore(metric: string): number {
    const baseRanges: Record<string, [number, number]> = {
      accuracy: [0.6, 0.98],
      completeness: [0.55, 0.95],
      relevance: [0.65, 0.99],
      coherence: [0.7, 0.99],
      hallucinationRate: [0.01, 0.3],
      formatCompliance: [0.7, 1.0],
      latency: [0.5, 0.95],
    };

    const range = baseRanges[metric] ?? [0.5, 0.95];
    const value = range[0] + Math.random() * (range[1] - range[0]);
    return parseFloat(value.toFixed(4));
  }

  private mockOutput(expectedOutput: string, modelName: string): string {
    const prefix = `[Mock response from ${modelName}] `;
    const words = expectedOutput.split(" ");
    const keepRatio = 0.7 + Math.random() * 0.3;
    const kept = words.slice(0, Math.ceil(words.length * keepRatio));
    return prefix + kept.join(" ");
  }

  private mockLatency(model: ModelDocument): number {
    const base = latencyP50Ms(model) ?? 200;
    const jitter = base * (0.8 + Math.random() * 0.6);
    return Math.round(jitter);
  }

  private mockTokenCount(input: string, expectedOutput: string): number {
    return Math.round((input.length + expectedOutput.length) / 4);
  }

  private mockCost(model: ModelDocument): number {
    const tokensPerCall = 500;
    const inputCost =
      (tokensPerCall / 1000) * model.pricing.input1kTokens;
    const outputCost =
      (tokensPerCall / 1000) * model.pricing.output1kTokens;
    return parseFloat((inputCost + outputCost).toFixed(6));
  }

  // ── Summary computation ───────────────────────────────────────────

  private computeSummary(
    results: Omit<EvaluationResultDocument, "_id">[],
    modelIds: ObjectId[],
    metrics: string[],
  ): EvaluationSummary {
    const modelScores = new Map<
      string,
      { totals: Record<string, number>; count: number }
    >();

    for (const modelId of modelIds) {
      const key = modelId.toString();
      modelScores.set(key, {
        totals: Object.fromEntries(metrics.map((m) => [m, 0])),
        count: 0,
      });
    }

    for (const result of results) {
      const key = result.modelId.toString();
      const entry = modelScores.get(key);
      if (!entry) continue;

      for (const metric of metrics) {
        if (result.scores[metric] !== undefined) {
          entry.totals[metric] += result.scores[metric];
        }
      }
      entry.count++;
    }

    const modelResults: ModelResult[] = [];
    for (const modelId of modelIds) {
      const key = modelId.toString();
      const entry = modelScores.get(key);
      if (!entry || entry.count === 0) continue;

      const avgScores: Record<string, number> = {};
      for (const metric of metrics) {
        avgScores[metric] = parseFloat(
          (entry.totals[metric] / entry.count).toFixed(4),
        );
      }

      modelResults.push({
        modelId,
        scores: avgScores,
        rank: 0,
      });
    }

    // Rank by average of all metric scores (higher is better, except hallucinationRate)
    modelResults.sort((a, b) => {
      const avgA = this.compositeScore(a.scores);
      const avgB = this.compositeScore(b.scores);
      return avgB - avgA;
    });

    for (let i = 0; i < modelResults.length; i++) {
      modelResults[i].rank = i + 1;
    }

    return { modelResults };
  }

  private compositeScore(scores: Record<string, number>): number {
    const entries = Object.entries(scores);
    if (entries.length === 0) return 0;

    let sum = 0;
    for (const [metric, value] of entries) {
      // Lower hallucinationRate is better, invert it
      sum += metric === "hallucinationRate" ? 1 - value : value;
    }
    return sum / entries.length;
  }

  // ── Evaluation-scoped recommendations ─────────────────────────────

  private async generateEvaluationRecommendations(
    evaluation: EvaluationDocument,
    summary: EvaluationSummary,
    results: Omit<EvaluationResultDocument, "_id">[],
    models: ModelDocument[],
  ): Promise<NonNullable<EvaluationDocument["recommendations"]>> {
    const providers = await this.loadProviders(models);
    const modelById = new Map(models.map((m) => [m._id.toString(), m]));
    const scored = summary.modelResults
      .map((modelResult) => {
        const model = modelById.get(modelResult.modelId.toString());
        if (!model) return null;
        const modelResults = results.filter((r) =>
          r.modelId.equals(modelResult.modelId),
        );
        const totalCost = modelResults.reduce((sum, r) => sum + r.metadata.cost, 0);
        const avgLatency =
          modelResults.length > 0
            ? Math.round(
                modelResults.reduce((sum, r) => sum + r.metadata.latencyMs, 0) /
                  modelResults.length,
              )
            : latencyP50Ms(model);
        return {
          model,
          modelResult,
          quality: this.compositeScore(modelResult.scores),
          totalCost,
          avgLatency,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    const recommendations: Recommendation[] = [];
    const performance = [...scored].sort((a, b) => b.quality - a.quality)[0];
    const budget = [...scored].sort((a, b) => a.totalCost - b.totalCost)[0];
    const balanced = [...scored].sort((a, b) => {
      const aRatio = a.totalCost > 0 ? a.quality / a.totalCost : a.quality;
      const bRatio = b.totalCost > 0 ? b.quality / b.totalCost : b.quality;
      return bRatio - aRatio;
    })[0];

    if (performance) {
      recommendations.push(
        this.buildEvaluationRecommendation(
          "performance",
          performance,
          providers,
          "Highest aggregate score across the selected evaluation metrics.",
        ),
      );
    }
    if (budget && budget.model._id.toString() !== performance?.model._id.toString()) {
      recommendations.push(
        this.buildEvaluationRecommendation(
          "budget",
          budget,
          providers,
          "Lowest observed evaluation cost among the models in this run.",
        ),
      );
    } else if (budget) {
      recommendations.push(
        this.buildEvaluationRecommendation(
          "budget",
          budget,
          providers,
          "Lowest observed cost; also tied with the top evaluated model.",
        ),
      );
    }
    if (balanced) {
      recommendations.push(
        this.buildEvaluationRecommendation(
          "balanced",
          balanced,
          providers,
          "Best quality-per-dollar tradeoff for the selected scenario.",
        ),
      );
    }

    return {
      presetName: evaluation.scenarioId ?? evaluation.name,
      generatedAt: new Date(),
      recommendations,
      metadata: {
        totalModelsConsidered: models.length,
        modelsExcluded: Math.max(0, models.length - scored.length),
      },
    };
  }

  private buildEvaluationRecommendation(
    tier: RecommendationTier,
    entry: {
      model: ModelDocument;
      modelResult: ModelResult;
      quality: number;
      totalCost: number;
      avgLatency: number | null;
    },
    providers: Map<string, ProviderDocument>,
    rationale: string,
  ): Recommendation {
    const provider = providers.get(entry.model.providerId.toString());
    return {
      tier,
      modelId: entry.model._id.toString(),
      providerId: entry.model.providerId.toString(),
      modelName: entry.model.displayName,
      providerName: provider?.name ?? "Unknown",
      projectedMonthlyCost: round2(entry.totalCost * 1000),
      performanceScores: entry.modelResult.scores,
      complianceStatus: {
        hipaa: entry.model.compliance.hipaa,
        gdpr: entry.model.compliance.gdpr,
        soc2: entry.model.compliance.soc2,
      },
      latencyEstimates: {
        p50: entry.avgLatency,
        p95: entry.model.latency?.p95 ?? null,
        p99: entry.model.latency?.p99 ?? null,
      },
      rationale,
    };
  }

  // ── Validation helpers ────────────────────────────────────────────

  private async validateModelsExist(modelIds: string[]): Promise<void> {
    const objectIds = modelIds.map((id) => new ObjectId(id));

    const count = await this.db
      .collection(MODELS_COLLECTION)
      .countDocuments({ _id: { $in: objectIds }, status: "active" });

    if (count !== modelIds.length) {
      throw new EvaluationNotFoundError(
        `One or more model IDs are invalid or inactive`,
      );
    }
  }

  private async loadModels(modelIds: ObjectId[]): Promise<ModelDocument[]> {
    return this.db
      .collection<ModelDocument>(MODELS_COLLECTION)
      .find({ _id: { $in: modelIds } })
      .toArray();
  }

  private async loadProviders(
    models: ModelDocument[],
  ): Promise<Map<string, ProviderDocument>> {
    const providerIds = [...new Set(models.map((m) => m.providerId.toString()))].map(
      (id) => new ObjectId(id),
    );
    if (providerIds.length === 0) return new Map();
    const providers = await this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .find({ _id: { $in: providerIds } })
      .toArray();
    return new Map(providers.map((p) => [p._id.toString(), p]));
  }

  private async validateOrgMembers(userIds: string[]): Promise<void> {
    const objectIds = userIds.map((id) => new ObjectId(id));

    const count = await this.db
      .collection("memberships")
      .countDocuments({
        organizationId: this.orgId,
        userId: { $in: objectIds },
        status: "active",
      });

    if (count !== userIds.length) {
      throw new Error("One or more user IDs are not active members of this organization");
    }
  }

  private async checkEvaluationLimit(): Promise<void> {
    const org = await this.db
      .collection("organizations")
      .findOne({ _id: this.orgId });

    if (!org) return;

    const plan = org.plan as OrganizationPlan;
    const limit = TIER_EVALUATION_LIMITS[plan];

    if (limit === -1) return;

    const currentCount = await this.repo.countThisMonth();
    if (currentCount >= limit) {
      throw new EvaluationLimitError(limit);
    }
  }
}

function latencyP50Ms(model: ModelDocument): number | null {
  if (model.latency?.p50 != null) return model.latency.p50;
  const ttftSeconds = model.latency?.medianTimeToFirstTokenSeconds;
  return ttftSeconds != null ? Math.round(ttftSeconds * 1000) : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
