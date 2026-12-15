import { ObjectId } from "mongodb";
import type { Recommendation } from "../../../../modules/recommendation-engine/recommendation.schema";
import type { QuickCompareDocument } from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";
import type { BenchmarkDocument, BenchmarkPromptSnapshot } from "./benchmark.schema";
import {
  NO_BENCHMARK_REASON_MIN,
  type BenchmarkRecommendation,
  type DecisionWithoutBenchmark,
} from "./benchmark-governance.schema";

/**
 * A model decision made without a benchmark is kept on a benchmark record of kind "decision":
 * no dataset, no runs, one "manual" recommendation. Approval, history, Monitor and reports then
 * read it like any other decision, and the written reason stands in for benchmark evidence.
 */

export class DecisionWithoutBenchmarkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DecisionWithoutBenchmarkError";
  }
}

export function isDecisionRecord(benchmark: { kind?: string }): boolean {
  return benchmark.kind === "decision";
}

export function checkNoBenchmarkReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < NO_BENCHMARK_REASON_MIN) {
    throw new DecisionWithoutBenchmarkError(
      `Explain why no benchmark ran, in at least ${NO_BENCHMARK_REASON_MIN} characters. Approvers read this in place of results.`,
    );
  }
  return trimmed;
}

/**
 * The model as the Quick Compare ran it, from any of its runs. Only models a Quick Compare in
 * this project actually ran can be picked: that is the shortlist the decision rests on.
 */
export function shortlistedModel(
  match: Pick<QuickCompareDocument, "models" | "outputs" | "runs">,
  inferenceId: string,
): { displayName: string; providerSlug: string; costs: DecisionCosts } {
  const runs = [{ models: match.models, outputs: match.outputs }, ...[...(match.runs ?? [])].reverse()];
  const model = runs.flatMap((run) => run.models).find((entry) => entry.inferenceId === inferenceId);
  if (!model) {
    throw new DecisionWithoutBenchmarkError("Pick a model this Quick Compare ran.");
  }
  const projection = runs
    .flatMap((run) => run.outputs ?? [])
    .find((output) => output.inferenceId === inferenceId && output.costProjection)?.costProjection;
  return {
    displayName: model.displayName,
    providerSlug: model.providerSlug,
    costs: {
      ...(projection?.projectedMonthlyCostUsd != null ? { projectedMonthlyCostUsd: projection.projectedMonthlyCostUsd } : {}),
      ...(projection?.projectedCostPerRequestUsd != null ? { projectedCostPerRequestUsd: projection.projectedCostPerRequestUsd } : {}),
    },
  };
}

type DecisionCosts = Pick<Recommendation, "projectedMonthlyCostUsd" | "projectedCostPerRequestUsd">;

export interface DecisionRecordInput {
  id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId;
  project: { _id: ObjectId; name: string };
  /** The Quick Compare the model was picked from. Its scenario becomes the decision's (none = General). */
  match: { _id: ObjectId; prompt: string; context?: string; scenarioId?: string | null };
  model: { modelId: string; displayName: string; providerSlug: string; costs: DecisionCosts };
  reason: string;
  promptSnapshot: BenchmarkPromptSnapshot | null;
  guardrailOverrideReason?: string;
  actorId: ObjectId;
  now: Date;
}

/** The decision record, with its proposal waiting for someone else to approve. */
export function decisionRecord(input: DecisionRecordInput): BenchmarkDocument {
  const withoutBenchmark: DecisionWithoutBenchmark = {
    reason: input.reason,
    quickCompareId: input.match._id.toString(),
    modelName: input.model.displayName,
  };
  const recommendation: Recommendation = {
    tier: "manual",
    modelId: input.model.modelId,
    providerId: input.model.providerSlug,
    modelName: input.model.displayName,
    providerName: input.model.providerSlug,
    ...input.model.costs,
    performanceScores: {},
    complianceStatus: {},
    latencyEstimates: { p50: null, p95: null, p99: null },
    rationale: input.reason,
  };
  const proposal: BenchmarkRecommendation = {
    modelId: input.model.modelId,
    tier: "manual",
    status: "proposed",
    proposedAt: input.now,
    proposedBy: input.actorId,
    reason: input.reason,
    withoutBenchmark,
  };
  return {
    _id: input.id,
    organizationId: input.organizationId,
    teamId: input.teamId,
    kind: "decision",
    name: `${input.model.displayName}, picked without a benchmark`,
    projectId: input.project._id,
    ...(input.match.scenarioId ? { scenarioId: input.match.scenarioId } : {}),
    sourceMatch: {
      matchId: input.match._id.toString(),
      prompt: input.match.prompt,
      ...(input.match.context ? { context: input.match.context } : {}),
    },
    modelIds: ObjectId.isValid(input.model.modelId) ? [new ObjectId(input.model.modelId)] : [],
    shortlistedModelIds: [input.model.modelId],
    status: "active",
    recommendations: {
      projectName: input.project.name,
      generatedAt: input.now,
      recommendations: [recommendation],
      metadata: { totalModelsConsidered: 1, modelsExcluded: 0 },
      selectedTier: "manual",
      selectedBy: input.actorId,
      selectedAt: input.now,
      ...(input.guardrailOverrideReason ? { overrideReason: input.guardrailOverrideReason } : {}),
    },
    recommendation: proposal,
    ...(input.promptSnapshot ? { promptSnapshot: input.promptSnapshot } : {}),
    createdBy: input.actorId,
    createdAt: input.now,
    updatedAt: input.now,
  };
}
