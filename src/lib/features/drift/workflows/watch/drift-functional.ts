import type { EvaluationSummary } from "../../../evaluations/workflows/runs/evaluation.schema";
import type { WorkloadScenario } from "../../../finops/workflows/portfolio/cost-projection.schema";
import type { ModelDocument } from "../../../model-registry/workflows/catalog/model-registry.schema";
import type { PresetRequirements } from "../../../../modules/presets/preset.schema";
import { eligibilityEvidence, savingsFor } from "./drift-scanner";

export const DEFAULT_SCORE_TOLERANCE = 0.02;

export interface MetricComparison {
	name: string;
	champion: number;
	challenger: number;
}

export interface FunctionalityGate {
	held: boolean;
	metrics: MetricComparison[];
}

export function challengerHoldsFunctionality(
	championScores: Record<string, number>,
	challengerScores: Record<string, number>,
	metrics: string[],
	tolerance: number,
): FunctionalityGate {
	const names = metrics.length > 0 ? metrics : Object.keys(championScores);
	const rows: MetricComparison[] = [];
	let held = names.length > 0;
	for (const name of names) {
		const champion = championScores[name];
		const challenger = challengerScores[name];
		if (champion == null || challenger == null) {
			held = false;
			rows.push({
				name,
				champion: champion ?? Number.NaN,
				challenger: challenger ?? Number.NaN,
			});
			continue;
		}
		rows.push({ name, champion, challenger });
		if (challenger + 1e-9 < champion - tolerance) held = false;
	}
	return { held, metrics: rows };
}

export function scoresForModel(
	summary: EvaluationSummary | undefined,
	modelId: string,
): Record<string, number> | undefined {
	const row = summary?.modelResults.find((item) => item.modelId.toString() === modelId);
	return row?.scores;
}

/**
 * Champion plus up to `maxChallengers` eligible models that project cheaper
 * on the workload profile. Similarity is preset and policy eligibility, not
 * embedding distance. Callers filter compliance before this.
 */
export function selectSimilarChallengers(input: {
	champion: ModelDocument;
	candidates: ModelDocument[];
	requirements: PresetRequirements | undefined;
	workload: WorkloadScenario | undefined;
	maxChallengers: number;
}): ModelDocument[] {
	if (!input.workload) return [];
	const ranked = input.candidates
		.map((candidate) => {
			const evidence = eligibilityEvidence(input.requirements, candidate);
			if (!evidence.every((item) => item.eligible)) return null;
			const savings = savingsFor(input.champion, candidate, input.workload);
			if (!savings || savings.monthlyUsd <= 0) return null;
			return { candidate, monthlyUsd: savings.monthlyUsd };
		})
		.filter((entry): entry is { candidate: ModelDocument; monthlyUsd: number } => entry !== null)
		.sort((a, b) => b.monthlyUsd - a.monthlyUsd);
	return ranked.slice(0, input.maxChallengers).map((entry) => entry.candidate);
}
