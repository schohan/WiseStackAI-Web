import { hasAnswer } from "./quick-compare-rules";
import type {
	QuickCompareJudgment,
	QuickCompareOutput,
	QuickCompareRecord,
	QuickCompareRun,
	QuickCompareSnapshotModel,
} from "./quick-compare-api";

export interface QuickCompareRunView {
	id: string;
	number: number;
	isCurrent: boolean;
	prompt: string;
	models: QuickCompareSnapshotModel[];
	outputs: QuickCompareOutput[];
	judgments: QuickCompareJudgment[];
	status: string;
	completedAt?: string;
	createdAt?: string;
	errorMessage?: string;
}

type RunSource = Pick<
	QuickCompareRecord,
	| "currentRunId"
	| "runs"
	| "models"
	| "outputs"
	| "judgments"
	| "prompt"
	| "status"
	| "completedAt"
	| "createdAt"
	| "errorMessage"
	| "winnerInferenceId"
	| "winnerRunId"
>;

export function listQuickCompareRuns(trial: RunSource): QuickCompareRunView[] {
	const history = (trial.runs ?? []).map((run, index) => viewFromRun(run, index + 1));
	history.push({
		id: trial.currentRunId || "current",
		number: history.length + 1,
		isCurrent: true,
		prompt: trial.prompt,
		models: trial.models,
		outputs: trial.outputs,
		judgments: trial.judgments ?? [],
		status: trial.status,
		completedAt: trial.completedAt,
		createdAt: trial.createdAt,
		errorMessage: trial.errorMessage,
	});
	return history;
}

function viewFromRun(run: QuickCompareRun, number: number): QuickCompareRunView {
	return {
		id: run.id,
		number,
		isCurrent: false,
		prompt: run.prompt,
		models: run.models,
		outputs: run.outputs,
		judgments: run.judgments ?? [],
		status: run.status,
		completedAt: run.completedAt,
		createdAt: run.createdAt,
		errorMessage: run.errorMessage,
	};
}

type ModelsAndOutputs = Pick<QuickCompareRunView, "models" | "outputs">;

/** Models that answered, with text or generated files. */
export function successfulRunModels(run: ModelsAndOutputs): QuickCompareSnapshotModel[] {
	return run.models.filter((model) => hasAnswer(run.outputs.find((row) => row.inferenceId === model.inferenceId)));
}

export interface UnansweredModel {
	inferenceId: string;
	displayName: string;
	reason: string;
}

/** Models that gave nothing to compare, with the reason to show. */
export function unansweredRunModels(run: ModelsAndOutputs): UnansweredModel[] {
	return run.models.flatMap((model) => {
		const output = run.outputs.find((row) => row.inferenceId === model.inferenceId);
		if (hasAnswer(output)) return [];
		return [{ inferenceId: model.inferenceId, displayName: model.displayName, reason: output?.error || "No answer was recorded." }];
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
): { run: QuickCompareRunView; model: QuickCompareSnapshotModel } | null {
	if (!trial.winnerInferenceId) return null;
	const runs = listQuickCompareRuns(trial);
	const run =
		(trial.winnerRunId ? runs.find((item) => item.id === trial.winnerRunId) : undefined) ??
		(trial.winnerRunId ? undefined : runs.find((item) => item.isCurrent));
	const model = run?.models.find((item) => item.inferenceId === trial.winnerInferenceId);
	if (!run || !model) return null;
	return { run, model };
}
