/**
 * Where a comparison's model choice stands: its approval, its benchmark, its watches, and the one
 * thing to do next. Kept out of the components so it can be tested.
 */
import type { DriftScheduleView } from "./drift-schedule";
import { scheduleOverdue } from "./drift-schedule";
import { isCurrentApproval } from "./find/approval-scope";
import { pendingProposal } from "./find/pending-proposal";
import { isSelfApproved, type ProjectBenchmark } from "./find/types";
import { checkInFlight, lastCheckLabel, lastCheckTone, newModelsLabel, type PromptWatchView } from "./prompt-watch-api";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

export type ApprovalStatus = "approved" | "in_review" | "changes_requested";

export const APPROVAL_BADGE: Record<ApprovalStatus, { label: string; tone: string }> = {
	approved: { label: "Approved", tone: "badge--success" },
	in_review: { label: "Awaiting approval", tone: "badge--warning" },
	changes_requested: { label: "Changes requested", tone: "badge--danger" },
};

/** A model from a comparison that was approved, or waits for approval, with or without a benchmark. */
export interface ComparisonApproval {
	status: ApprovalStatus;
	modelId: string;
	/** Null when the record doesn't name the model. */
	modelName: string | null;
	/** The benchmark or decision record it is on. */
	recordId: string;
	/** The run it was submitted from, when it still waits there. */
	runId?: string;
	approvedAt?: string;
	/** The person who chose it also approved it. */
	selfApproved?: boolean;
}

/** The comparison a record came from: named on a decision without a benchmark, or the benchmark's source. */
function sourceComparisonId(record: ProjectBenchmark): string | undefined {
	if (record.kind === "decision") {
		return (record.approvedModel?.withoutBenchmark ?? record.recommendation?.withoutBenchmark)?.quickCompareId;
	}
	return record.sourceMatch?.matchId ? String(record.sourceMatch.matchId) : undefined;
}

function modelNameOn(record: ProjectBenchmark, modelId: string): string | null {
	for (const run of record.runs ?? []) {
		const name = run.modelSnapshots?.find((model) => model.modelId === modelId)?.displayName;
		if (name) return name;
	}
	return null;
}

/**
 * Current approvals and proposals that wait, by comparison id. A withdrawn or rejected proposal, and
 * an approval a later one replaced, don't count: the choice can be submitted again.
 */
export function comparisonApprovals(benchmarks: readonly ProjectBenchmark[]): Map<string, ComparisonApproval[]> {
	const out = new Map<string, ComparisonApproval[]>();
	for (const record of benchmarks) {
		const comparisonId = sourceComparisonId(record);
		if (!comparisonId) continue;
		const found: ComparisonApproval[] = [];
		const approved = record.approvedModel;
		if (approved && isCurrentApproval(approved)) {
			found.push({
				status: "approved",
				modelId: approved.modelId,
				modelName: approved.withoutBenchmark?.modelName || modelNameOn(record, approved.modelId),
				recordId: record._id,
				approvedAt: approved.approvedAt ?? approved.acceptedAt,
				...([record, ...(record.runs ?? [])].some((item) => item.recommendation?.modelId === approved.modelId && isSelfApproved(item.recommendation))
					? { selfApproved: true }
					: {}),
			});
		}
		const pending = pendingProposal(record);
		if (pending) {
			found.push({
				status: pending.proposal.status === "changes_requested" ? "changes_requested" : "in_review",
				modelId: pending.proposal.modelId,
				modelName: pending.proposal.withoutBenchmark?.modelName || modelNameOn(record, pending.proposal.modelId),
				recordId: record._id,
				...(pending.runId ? { runId: pending.runId } : {}),
			});
		}
		if (found.length > 0) out.set(comparisonId, [...(out.get(comparisonId) ?? []), ...found]);
	}
	return out;
}

/** The approval of the model chosen now. One given to another model is not this choice's approval. */
export function approvalOfChoice(
	approvals: readonly ComparisonApproval[] | undefined,
	winnerModelId: string | undefined,
): ComparisonApproval | null {
	if (!approvals || !winnerModelId) return null;
	const own = approvals.filter((approval) => approval.modelId === winnerModelId);
	return own.find((approval) => approval.status === "approved") ?? own[0] ?? null;
}

export interface ComparisonBenchmark {
	id: string;
	state: "draft" | "not_run" | "running" | "failed" | "completed";
	label: string;
	tone: Tone;
}

/** The benchmark started from this comparison: one with results first, then the newest. */
export function comparisonBenchmark(benchmarks: readonly ProjectBenchmark[], comparisonId: string): ComparisonBenchmark | null {
	const states = benchmarks
		.filter((record) => record.kind !== "decision" && record.kind !== "run" && !record.archivedAt && sourceComparisonId(record) === comparisonId)
		.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
		.map((record): ComparisonBenchmark => {
			const runs = record.runs ?? [];
			if (runs.some((run) => run.status === "completed")) return { id: record._id, state: "completed", label: "Completed", tone: "success" };
			const latest = runs[0]?.status;
			if (latest === "queued" || latest === "running") return { id: record._id, state: "running", label: "Running", tone: "info" };
			if (latest === "failed") return { id: record._id, state: "failed", label: "Run failed", tone: "danger" };
			if (record.status === "draft") return { id: record._id, state: "draft", label: "Setup started", tone: "neutral" };
			return { id: record._id, state: "not_run", label: "Not run yet", tone: "neutral" };
		});
	return states.find((item) => item.state === "completed") ?? states[0] ?? null;
}

export interface WatchStatus {
	label: string;
	tone: Tone;
	note: string | null;
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** The scheduled check should have run and hasn't, so "No change" would be out of date. */
export function watchOverdue(watch: PromptWatchView | null, schedule: DriftScheduleView | null, now = Date.now()): boolean {
	return Boolean(schedule && (watch?.enabled || watch?.newModels?.enabled) && scheduleOverdue(schedule, now));
}

export function answerWatchStatus(watch: PromptWatchView | null, overdue: boolean): WatchStatus {
	if (!watch?.enabled) return { label: "Off", tone: "neutral", note: null };
	const check = watch.lastCheck;
	const label = lastCheckLabel(watch);
	const at = check?.finishedAt ? shortDate(check.finishedAt) : null;
	const settled = !check || (check.status === "same" || Boolean(check.acceptedAt));
	if (overdue && settled && !checkInFlight(watch)) {
		return { label: "Check is late", tone: "warning", note: at ? `Last: ${label.toLowerCase()}, ${at}` : "Not checked yet" };
	}
	const similarity = check?.similarity != null ? `${Math.round(check.similarity * 100)}% similar` : null;
	return { label, tone: lastCheckTone(watch), note: [similarity, at].filter(Boolean).join(", ") || null };
}

export function newModelWatchStatus(watch: PromptWatchView | null, overdue: boolean): WatchStatus {
	const part = watch?.newModels;
	if (!part?.enabled) return { label: "Off", tone: "neutral", note: null };
	if (part.found.length > 0) {
		// The chosen model may have no fixed price to compare with.
		const compared = part.found.every((model) => model.chosenPrice !== null);
		return { label: newModelsLabel(watch), tone: "info", note: compared ? "Same price or less" : null };
	}
	const note = part.lastScanAt ? `Last scan ${shortDate(part.lastScanAt)}` : "Not scanned yet";
	return overdue ? { label: "Scan is late", tone: "warning", note } : { label: newModelsLabel(watch), tone: "neutral", note };
}

export type OutcomeAction =
	| "choose"
	| "review-change"
	| "see-new-models"
	| "see-failed-check"
	| "see-requested-changes"
	| "finalize"
	| "benchmark"
	| "continue-benchmark"
	| "open-benchmark"
	| "watch";

export const OUTCOME_ACTION_LABELS: Record<OutcomeAction, string> = {
	choose: "Choose a model",
	"review-change": "Review answer change",
	"see-new-models": "See new models",
	"see-failed-check": "See failed check",
	"see-requested-changes": "See requested changes",
	finalize: "Finalize this choice",
	benchmark: "Test on a dataset",
	"continue-benchmark": "Finish the dataset test setup",
	"open-benchmark": "Open dataset test",
	watch: "Watch for changes",
};

/** The one main button: what went wrong first, then the next step towards an approved, watched choice. */
export function outcomeNextAction(input: {
	hasChoice: boolean;
	canChoose: boolean;
	/** May create and open benchmarks, and their state has loaded. */
	canBenchmark: boolean;
	/** The viewer can finalize the choice without an approver. */
	canFinalize: boolean;
	approval: ApprovalStatus | null;
	benchmark: ComparisonBenchmark["state"] | null;
	/** From `watchAttention`. */
	attention: readonly string[];
	/** The viewer can turn watches on, and none is on. */
	canStartWatch: boolean;
}): OutcomeAction | null {
	if (!input.hasChoice) return input.canChoose ? "choose" : null;
	if (input.attention.includes("answer-changed")) return "review-change";
	if (input.attention.includes("check-failed") || input.attention.includes("check-skipped")) return "see-failed-check";
	if (input.attention.includes("new-models")) return "see-new-models";
	if (input.approval === "changes_requested") return "see-requested-changes";
	if (!input.approval && input.canBenchmark) {
		if (!input.benchmark) return input.canFinalize ? "finalize" : "benchmark";
		return input.benchmark === "draft" ? "continue-benchmark" : "open-benchmark";
	}
	return input.canStartWatch ? "watch" : null;
}

export type OutcomeOption = "benchmark" | "submit" | "watch";

/** Steps not taken yet, offered as links instead of empty statuses. The main button's own step is left out. */
export function outcomeOptions(input: {
	action: OutcomeAction | null;
	/** May create benchmarks, their state has loaded, and there is none. */
	canStartBenchmark: boolean;
	/** The choice can be finalized or sent for approval, and hasn't been. */
	canSubmit: boolean;
	canStartWatch: boolean;
}): OutcomeOption[] {
	return [
		...(input.canStartBenchmark && input.action !== "benchmark" ? (["benchmark"] as const) : []),
		...(input.canSubmit && input.action !== "finalize" ? (["submit"] as const) : []),
		...(input.canStartWatch && input.action !== "watch" ? (["watch"] as const) : []),
	];
}
