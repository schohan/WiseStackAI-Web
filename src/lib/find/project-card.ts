/**
 * What a project card on the Projects page shows: its state, the one next step that most needs the
 * reader, a facts line counted as on the project's tabs, and the items for the page's "Needs you"
 * panel. No required journey.
 */
import { pendingProposal } from "./pending-proposal";
import { FIND_ROUTES } from "./routes";
import { isArchivedProject } from "./project-stats";
import type { Tone, WatchSummary } from "./project-tab-views";
import type { Project, ProjectBenchmark } from "./types";

/** Quick Compare counts for one project (see `fetchQuickCompareSummaries`). */
export interface ProjectCardQuickCompares {
	total: number;
	completed: number;
	running: number;
	/** Comparisons with a model chosen. */
	withChoice: number;
	lastUpdatedAt: string;
}

/** Model choice watch counts for one project (see `fetchPromptWatchSummaries`). */
export type ProjectCardWatches = Pick<WatchSummary, "watching" | "answerChanges" | "newModels">;

/** What the Projects page lists: active projects, those that need the reader, or archived ones. */
export type ProjectHubFilter = "active" | "attention" | "archived";

export function readProjectHubFilter(value: string | null): ProjectHubFilter {
	return value === "archived" || value === "attention" ? value : "active";
}

export type ProjectCardTone = "neutral" | "info" | "warning" | "success";

export type AttentionKind = "changes-requested" | "awaiting-approval" | "answer-changed" | "run-failed" | "choose-model" | "new-models" | "draft";

/** Something in a project that waits on the reader, with where to act on it. */
export interface AttentionItem {
	kind: AttentionKind;
	label: string;
	tone: Tone;
	href: string;
}

export interface ProjectCardView {
	status: { label: string; tone: ProjectCardTone };
	/** The most urgent thing to do, else running work, else "Compare models" on an empty project. */
	next: { label: string; tone: Tone; href: string } | null;
	/** Most urgent first; empty for an archived project. */
	attention: AttentionItem[];
	/** "4 comparisons", "3 watched", "2 benchmarks"; zeros left out. */
	facts: string[];
	comparisonCount: number;
	/** Open benchmarks; approvals without a benchmark are not counted. */
	benchmarkCount: number;
	/** Model choice watches on, plus approved models with drift watch on. */
	watchCount: number;
	/** Quick Compares and benchmark runs queued or running now. */
	runningCount: number;
	/** Current approved model's name, or null. */
	approvedModel: string | null;
	driftWatchOn: boolean;
	ownerLabel: string | null;
	/** Latest change to the project or anything in it. */
	lastActivityAt: string;
}

/** Most urgent first: decisions sent back, then waiting decisions, changed answers, failures, choices, news, drafts. */
const ATTENTION_ORDER: AttentionKind[] = ["changes-requested", "awaiting-approval", "answer-changed", "run-failed", "choose-model", "new-models", "draft"];

function plural(count: number, one: string, many = `${one}s`): string {
	return `${count} ${count === 1 ? one : many}`;
}

function isActiveStatus(status: string): boolean {
	return status === "queued" || status === "running";
}

function latest(...isoDates: (string | undefined)[]): string {
	let best = "";
	let bestTime = -Infinity;
	for (const iso of isoDates) {
		if (!iso) continue;
		const time = Date.parse(iso);
		if (!Number.isNaN(time) && time > bestTime) {
			best = iso;
			bestTime = time;
		}
	}
	return best;
}

/** A display name from any run that tested the model, else the id's last segment. */
function modelName(modelId: string, benchmarks: ProjectBenchmark[]): string {
	for (const benchmark of benchmarks) {
		for (const run of benchmark.runs ?? []) {
			const snapshot = run.modelSnapshots?.find((model) => model.modelId === modelId);
			if (snapshot?.displayName) return snapshot.displayName;
		}
	}
	return modelId.split("/").pop() || modelId;
}

export function buildProjectCardView(
	project: Project,
	benchmarks: ProjectBenchmark[] = [],
	quickCompares: ProjectCardQuickCompares | null = null,
	watches: ProjectCardWatches | null = null,
): ProjectCardView {
	const id = project._id;
	const archived = isArchivedProject(project);
	const realBenchmarks = benchmarks.filter((benchmark) => benchmark.kind !== "decision" && benchmark.kind !== "run");
	const runningRuns = realBenchmarks.reduce(
		(count, benchmark) => count + (benchmark.runs ?? []).filter((run) => isActiveStatus(run.status)).length,
		0,
	);
	const runningCount = runningRuns + (quickCompares?.running ?? 0);

	const approved = benchmarks
		.filter((benchmark) => benchmark.approvedModel && !benchmark.approvedModel.supersededAt)
		.sort((a, b) => Date.parse(b.approvedModel!.acceptedAt) - Date.parse(a.approvedModel!.acceptedAt))[0];
	const driftWatchOn = Boolean(approved?.driftWatch?.enabled);
	const comparisonCount = quickCompares?.total ?? 0;
	const approvedWatches = benchmarks.filter(
		(benchmark) => benchmark.approvedModel && !benchmark.approvedModel.supersededAt && benchmark.driftWatch?.enabled,
	).length;
	const watchCount = (watches?.watching ?? 0) + approvedWatches;

	const pending = benchmarks.map(pendingProposal).filter((item) => item !== null);
	const changesRequested = pending.filter((item) => item.proposal.status === "changes_requested").length;
	const awaiting = pending.length - changesRequested;
	const failed = realBenchmarks.filter((benchmark) => benchmark.runs?.[0]?.status === "failed").length;
	const drafts = realBenchmarks.filter((benchmark) => benchmark.status === "draft").length;
	const noChoice = Math.max(0, (quickCompares?.completed ?? 0) - (quickCompares?.withChoice ?? 0));

	const attention: AttentionItem[] = [];
	if (!archived) {
		const testsHref = FIND_ROUTES.projectComparisons(id, "tests");
		const awaitingHref = FIND_ROUTES.projectComparisons(id, "awaiting");
		const watchesHref = FIND_ROUTES.projectWatches(id);
		if (changesRequested) attention.push({ kind: "changes-requested", label: changesRequested === 1 ? "Changes requested" : `${changesRequested} with changes requested`, tone: "danger", href: awaitingHref });
		if (awaiting) attention.push({ kind: "awaiting-approval", label: `${awaiting} awaiting approval`, tone: "warning", href: awaitingHref });
		if (watches?.answerChanges) attention.push({ kind: "answer-changed", label: `${plural(watches.answerChanges, "answer change")} to review`, tone: "warning", href: watchesHref });
		if (failed) attention.push({ kind: "run-failed", label: failed === 1 ? "Dataset test failed" : `${failed} dataset tests failed`, tone: "danger", href: testsHref });
		if (noChoice) attention.push({ kind: "choose-model", label: noChoice === 1 ? "Choose a model" : `Choose a model in ${noChoice} comparisons`, tone: "warning", href: FIND_ROUTES.project(id) });
		if (watches?.newModels) attention.push({ kind: "new-models", label: `${plural(watches.newModels, "new model")} to compare`, tone: "info", href: watchesHref });
		if (drafts) attention.push({ kind: "draft", label: drafts === 1 ? "Finish the dataset test setup" : `Finish ${drafts} dataset test setups`, tone: "info", href: testsHref });
		attention.sort((a, b) => ATTENTION_ORDER.indexOf(a.kind) - ATTENTION_ORDER.indexOf(b.kind));
	}

	const empty = comparisonCount === 0 && realBenchmarks.length === 0;
	let next: ProjectCardView["next"] = null;
	if (archived) next = null;
	else if (attention[0]) next = { label: attention[0].label, tone: attention[0].tone, href: attention[0].href };
	else if (runningCount > 0) next = { label: `${runningCount} running now`, tone: "info", href: FIND_ROUTES.project(id) };
	else if (empty) next = { label: "Compare models", tone: "neutral", href: FIND_ROUTES.projectQuickCompareNew(id) };

	let status: ProjectCardView["status"];
	if (archived) status = { label: "Archived", tone: "neutral" };
	else if (runningCount > 0) status = { label: "Running", tone: "info" };
	else if (approved && watchCount > 0) status = { label: "Watching", tone: "success" };
	else if (approved) status = { label: "Approved", tone: "success" };
	else if (empty) status = { label: "Not started", tone: "neutral" };
	else status = { label: "In progress", tone: "info" };

	const facts = [
		comparisonCount ? plural(comparisonCount, "comparison") : null,
		watchCount ? `${watchCount} watched` : null,
		realBenchmarks.length ? plural(realBenchmarks.length, "dataset test") : null,
	].filter((fact): fact is string => fact !== null);

	return {
		status,
		next,
		attention,
		facts,
		comparisonCount,
		benchmarkCount: realBenchmarks.length,
		watchCount,
		runningCount,
		approvedModel: approved ? modelName(approved.approvedModel!.modelId, benchmarks) : null,
		driftWatchOn,
		ownerLabel:
			project.owner?.name?.trim() ||
			project.owner?.email?.trim() ||
			project.creator?.name?.trim() ||
			project.creator?.email?.trim() ||
			null,
		lastActivityAt:
			latest(project.updatedAt, quickCompares?.lastUpdatedAt, ...benchmarks.map((benchmark) => benchmark.updatedAt)) ||
			project.updatedAt,
	};
}
