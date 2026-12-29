import type { BenchmarkSummary } from "../../../benchmarks/workflows/runs/benchmark.schema";
import type { WorkloadScenario } from "../../../finops/workflows/portfolio/cost-projection.schema";
import type { ModelDocument } from "../../../model-registry/workflows/catalog/model-registry.schema";
import type { ProjectRequirements } from "../../../../modules/projects/project.schema";
import { eligibilityEvidence, savingsFor } from "./drift-scanner";

export const DEFAULT_SCORE_TOLERANCE = 0.02;

export interface MetricComparison {
	name: string;
	approvedModel: number;
	challenger: number;
}

export interface FunctionalityGate {
	held: boolean;
	metrics: MetricComparison[];
}

export function challengerHoldsFunctionality(
	approvedModelScores: Record<string, number>,
	challengerScores: Record<string, number>,
	metrics: string[],
	tolerance: number,
): FunctionalityGate {
	const names = metrics.length > 0 ? metrics : Object.keys(approvedModelScores);
	const rows: MetricComparison[] = [];
	let held = names.length > 0;
	for (const name of names) {
		const approvedModel = approvedModelScores[name];
		const challenger = challengerScores[name];
		if (approvedModel == null || challenger == null) {
			held = false;
			rows.push({
				name,
				approvedModel: approvedModel ?? Number.NaN,
				challenger: challenger ?? Number.NaN,
			});
			continue;
		}
		rows.push({ name, approvedModel, challenger });
		if (challenger + 1e-9 < approvedModel - tolerance) held = false;
	}
	return { held, metrics: rows };
}

export function scoresForModel(
	summary: BenchmarkSummary | undefined,
	modelId: string,
): Record<string, number> | undefined {
	const row = summary?.modelResults.find((item) => item.modelId.toString() === modelId);
	return row?.scores;
}

/**
 * ApprovedModel plus up to `maxChallengers` eligible models that project cheaper
 * on the workload profile. Similarity is project and policy eligibility, not
 * embedding distance. Callers apply the org's model access before this.
 */
export function selectSimilarChallengers(input: {
	approvedModel: ModelDocument;
	candidates: ModelDocument[];
	requirements: ProjectRequirements | undefined;
	workload: WorkloadScenario | undefined;
	maxChallengers: number;
}): ModelDocument[] {
	if (!input.workload) return [];
	const ranked = input.candidates
		.map((candidate) => {
			const evidence = eligibilityEvidence(input.requirements, candidate);
			if (!evidence.every((item) => item.eligible)) return null;
			const savings = savingsFor(input.approvedModel, candidate, input.workload);
			if (!savings || savings.monthlyUsd <= 0) return null;
			return { candidate, monthlyUsd: savings.monthlyUsd };
		})
		.filter((entry): entry is { candidate: ModelDocument; monthlyUsd: number } => entry !== null)
		.sort((a, b) => b.monthlyUsd - a.monthlyUsd);
	return ranked.slice(0, input.maxChallengers).map((entry) => entry.candidate);
}
