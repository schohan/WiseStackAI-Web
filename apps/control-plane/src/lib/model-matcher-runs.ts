import type {
	ModelMatcherOutput,
	ModelMatcherRecord,
	ModelMatcherRun,
	ModelMatcherSnapshotModel,
} from "./model-matcher-api";

export interface MatcherRunView {
	id: string;
	number: number;
	isCurrent: boolean;
	prompt: string;
	models: ModelMatcherSnapshotModel[];
	outputs: ModelMatcherOutput[];
	status: string;
	completedAt?: string;
	createdAt?: string;
	errorMessage?: string;
}

type RunSource = Pick<
	ModelMatcherRecord,
	| "currentRunId"
	| "runs"
	| "models"
	| "outputs"
	| "prompt"
	| "status"
	| "completedAt"
	| "createdAt"
	| "errorMessage"
	| "winnerInferenceId"
	| "winnerRunId"
>;

export function listMatcherRuns(trial: RunSource): MatcherRunView[] {
	const history = (trial.runs ?? []).map((run, index) => viewFromRun(run, index + 1));
	history.push({
		id: trial.currentRunId || "current",
		number: history.length + 1,
		isCurrent: true,
		prompt: trial.prompt,
		models: trial.models,
		outputs: trial.outputs,
		status: trial.status,
		completedAt: trial.completedAt,
		createdAt: trial.createdAt,
		errorMessage: trial.errorMessage,
	});
	return history;
}

function viewFromRun(run: ModelMatcherRun, number: number): MatcherRunView {
	return {
		id: run.id,
		number,
		isCurrent: false,
		prompt: run.prompt,
		models: run.models,
		outputs: run.outputs,
		status: run.status,
		completedAt: run.completedAt,
		createdAt: run.createdAt,
		errorMessage: run.errorMessage,
	};
}

export function successfulRunModels(run: MatcherRunView): ModelMatcherSnapshotModel[] {
	return run.models.filter((model) => {
		const output = run.outputs.find((row) => row.inferenceId === model.inferenceId);
		return Boolean(output?.text) && !output?.error;
	});
}

export function winnerChoiceKey(runId: string, inferenceId: string): string {
	return `${runId}::${inferenceId}`;
}

export function parseWinnerChoice(
	key: string,
): { runId: string; inferenceId: string } | null {
	const splitAt = key.indexOf("::");
	if (splitAt <= 0 || splitAt >= key.length - 2) return null;
	return {
		runId: key.slice(0, splitAt),
		inferenceId: key.slice(splitAt + 2),
	};
}

export function winnerKeyFrom(trial: RunSource): string {
	if (!trial.winnerInferenceId) return "";
	const runId = trial.winnerRunId || trial.currentRunId || "current";
	return winnerChoiceKey(runId, trial.winnerInferenceId);
}

export function winnerIsOnCurrentRun(trial: RunSource): boolean {
	if (!trial.winnerInferenceId) return false;
	if (!trial.winnerRunId) return true;
	return trial.winnerRunId === (trial.currentRunId || "current");
}

export function recordedWinner(
	trial: RunSource,
): { run: MatcherRunView; model: ModelMatcherSnapshotModel } | null {
	if (!trial.winnerInferenceId) return null;
	const runs = listMatcherRuns(trial);
	const run =
		(trial.winnerRunId ? runs.find((item) => item.id === trial.winnerRunId) : undefined) ??
		(trial.winnerRunId ? undefined : runs.find((item) => item.isCurrent));
	const model = run?.models.find((item) => item.inferenceId === trial.winnerInferenceId);
	if (!run || !model) return null;
	return { run, model };
}
