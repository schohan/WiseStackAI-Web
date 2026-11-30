/** Models a workspace can approve without a benchmark: those its Quick Compares ran. */

export const NO_BENCHMARK_REASON_MIN = 20;

interface MatchForCandidates {
	_id: string;
	name?: string;
	prompt: string;
	status: string;
	archivedAt?: string;
	winnerInferenceId?: string;
	models: Array<{ inferenceId: string; displayName: string }>;
	runs?: Array<{ models: Array<{ inferenceId: string; displayName: string }> }>;
}

export interface DecisionCandidate {
	/** `${quickCompareId}|${inferenceId}`, unique per option. */
	key: string;
	quickCompareId: string;
	inferenceId: string;
	label: string;
	winner: boolean;
}

function matchLabel(match: MatchForCandidates): string {
	const text = (match.name?.trim() || match.prompt.trim()).replace(/\s+/g, " ");
	return text.length > 48 ? `${text.slice(0, 47)}…` : text;
}

/**
 * Winners first, then every other model a finished, unarchived Quick Compare ran. `matches`
 * are newest first; a model appears once, from the newest Quick Compare that ran it.
 */
export function decisionCandidates(matches: MatchForCandidates[]): DecisionCandidate[] {
	const winners: DecisionCandidate[] = [];
	const others: DecisionCandidate[] = [];
	const seen = new Set<string>();
	const usable = matches.filter((match) => !match.archivedAt && match.status === "completed");
	for (const match of usable) {
		const models = [...match.models, ...(match.runs ?? []).flatMap((run) => run.models)];
		const winner = models.find((model) => model.inferenceId === match.winnerInferenceId);
		if (winner && !seen.has(winner.inferenceId)) {
			seen.add(winner.inferenceId);
			winners.push({
				key: `${match._id}|${winner.inferenceId}`,
				quickCompareId: match._id,
				inferenceId: winner.inferenceId,
				label: `${winner.displayName} · winner of “${matchLabel(match)}”`,
				winner: true,
			});
		}
	}
	for (const match of usable) {
		const models = [...match.models, ...(match.runs ?? []).flatMap((run) => run.models)];
		for (const model of models) {
			if (seen.has(model.inferenceId)) continue;
			seen.add(model.inferenceId);
			others.push({
				key: `${match._id}|${model.inferenceId}`,
				quickCompareId: match._id,
				inferenceId: model.inferenceId,
				label: `${model.displayName} · from “${matchLabel(match)}”`,
				winner: false,
			});
		}
	}
	return [...winners, ...others];
}

export function reasonProblem(reason: string): string | null {
	const length = reason.trim().length;
	if (length === 0) return "Explain why no benchmark was run.";
	if (length < NO_BENCHMARK_REASON_MIN) {
		return `Write at least ${NO_BENCHMARK_REASON_MIN} characters. Approvers read this in place of benchmark results.`;
	}
	return null;
}
