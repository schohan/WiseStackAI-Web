/**
 * The rows of Model Comparison: each comparison with the dataset tests started from it, and each
 * dataset test that has no comparison. Kept out of the page so the server can count the same rows
 * and the rules can be tested.
 */
import type { ApprovalStatus, ComparisonApproval } from "../comparison-outcome";
import { approvalOfChoice } from "../comparison-outcome";
import { pendingProposal } from "./pending-proposal";
import type { Tone } from "./project-tab-views";
import { FIND_ROUTES } from "./routes";
import type { ProjectBenchmark } from "./types";

/** The fields of a comparison these rules read. */
export interface ComparisonLike {
	_id: string;
	status: string;
	winnerInferenceId?: string;
	winnerModelId?: string;
	finalistInferenceIds?: string[];
	progress?: { completed: number; total: number };
}

export type StageKind =
	| "running" | "failed" | "cancelled" | "comparing" | "finalists" | "chosen"
	| "setup" | "testing" | "test-failed" | "test-cancelled" | "tested"
	| "awaiting" | "changes" | "approved";

export interface Stage {
	kind: StageKind;
	label: string;
	tone: Tone;
}

const STAGES: Record<StageKind, Omit<Stage, "kind">> = {
	running: { label: "Running", tone: "info" },
	failed: { label: "Run failed", tone: "danger" },
	cancelled: { label: "Cancelled", tone: "neutral" },
	comparing: { label: "Comparing", tone: "neutral" },
	finalists: { label: "Finalists chosen", tone: "neutral" },
	chosen: { label: "Model chosen", tone: "neutral" },
	setup: { label: "Setup started", tone: "neutral" },
	testing: { label: "Testing", tone: "info" },
	"test-failed": { label: "Test failed", tone: "danger" },
	"test-cancelled": { label: "Test cancelled", tone: "neutral" },
	tested: { label: "Tested", tone: "info" },
	awaiting: { label: "Awaiting approval", tone: "warning" },
	changes: { label: "Changes requested", tone: "danger" },
	approved: { label: "Approved", tone: "success" },
};

const stage = (kind: StageKind): Stage => ({ kind, ...STAGES[kind] });

const APPROVAL_STAGE: Record<ApprovalStatus, StageKind> = { approved: "approved", in_review: "awaiting", changes_requested: "changes" };

/** A dataset test, not a decision made without one. */
export function isDatasetTest(record: ProjectBenchmark): boolean {
	return record.kind !== "decision" && record.kind !== "run";
}

export function comparisonIdOf(test: ProjectBenchmark): string | null {
	return test.sourceMatch?.matchId ? String(test.sourceMatch.matchId) : null;
}

/** How a dataset test's runs stand, leaving approval aside. */
export function testRunStage(test: ProjectBenchmark): Stage {
	const runs = test.runs ?? [];
	const latest = runs[0]?.status;
	if (latest === "queued" || latest === "running") return stage("testing");
	// A failed rerun is worth a look even with older results.
	if (latest === "failed") return stage("test-failed");
	if (runs.some((run) => run.status === "completed")) return stage("tested");
	return stage(latest === "cancelled" ? "test-cancelled" : "setup");
}

/** Where a dataset test on its own row stands. */
export function testStage(test: ProjectBenchmark): Stage {
	const runs = testRunStage(test);
	if (runs.kind === "testing") return runs;
	const waiting = pendingProposal(test);
	if (waiting) return stage(waiting.proposal.status === "changes_requested" ? "changes" : "awaiting");
	return test.approvedModel && !test.approvedModel.supersededAt ? stage("approved") : runs;
}

/**
 * The approval to show for a comparison: that of its chosen model, else one given to a model of its
 * dataset tests. What still waits comes before what is settled.
 */
export function shownApproval(comparison: ComparisonLike, approvals: readonly ComparisonApproval[] | undefined): ComparisonApproval | null {
	return approvalOfChoice(approvals, comparison.winnerModelId)
		?? approvals?.find((approval) => approval.status !== "approved")
		?? approvals?.[0]
		?? null;
}

/** Where a comparison stands: what runs now, its approval, then how far it has come. */
export function comparisonStage(
	comparison: ComparisonLike,
	context: { approval?: ApprovalStatus; tests?: readonly ProjectBenchmark[] } = {},
): Stage {
	if (comparison.status === "queued" || comparison.status === "running") {
		const total = comparison.progress?.total ?? 0;
		return { ...stage("running"), ...(total ? { label: `Running ${comparison.progress?.completed ?? 0} of ${total}` } : {}) };
	}
	const tests = (context.tests ?? []).map((test) => testRunStage(test).kind);
	if (comparison.status === "failed") return stage("failed");
	if (tests.includes("testing")) return stage("testing");
	if (context.approval) return stage(APPROVAL_STAGE[context.approval]);
	if (tests[0] === "test-failed") return stage("test-failed");
	if (tests.includes("tested")) return stage("tested");
	if (comparison.status === "cancelled") return stage("cancelled");
	if (comparison.winnerInferenceId) return stage("chosen");
	return stage(comparison.finalistInferenceIds?.length ? "finalists" : "comparing");
}

/** Has answers or scores, and nobody has picked a model. */
export function needsChoice(row: { stage: Stage; hasChoice: boolean }): boolean {
	return !row.hasChoice && ["comparing", "finalists", "tested"].includes(row.stage.kind);
}

export interface ListRow<C extends ComparisonLike = ComparisonLike> {
	id: string;
	/** Null for a dataset test with no comparison. */
	comparison: C | null;
	/** Newest first. The row's own test when there is no comparison. */
	tests: ProjectBenchmark[];
	stage: Stage;
	approval: ComparisonApproval | null;
	hasChoice: boolean;
	watched: boolean;
	updatedAt: string;
}

type Dated = ComparisonLike & { updatedAt?: string; completedAt?: string; createdAt?: string };

const latest = (dates: (string | undefined)[]) =>
	dates.reduce<string>((best, date) => (date && (!best || Date.parse(date) > Date.parse(best)) ? date : best), "");

/**
 * One row for each comparison, holding its tests, and one for each test in `own`. Newest change first.
 * `benchmarks` are all the tests the comparisons may hold.
 */
export function comparisonRows<C extends Dated>(input: {
	comparisons: readonly C[];
	benchmarks: readonly ProjectBenchmark[];
	own: readonly ProjectBenchmark[];
	approvals: ReadonlyMap<string, ComparisonApproval[]>;
	watched: ReadonlySet<string>;
}): ListRow<C>[] {
	const newestFirst = (a: ProjectBenchmark, b: ProjectBenchmark) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
	const testsOf = new Map<string, ProjectBenchmark[]>();
	for (const test of input.benchmarks) {
		const parent = comparisonIdOf(test);
		if (parent && isDatasetTest(test)) testsOf.set(parent, [...(testsOf.get(parent) ?? []), test]);
	}
	const rows: ListRow<C>[] = input.comparisons.map((comparison) => {
		const tests = (testsOf.get(comparison._id) ?? []).sort(newestFirst);
		const approval = shownApproval(comparison, input.approvals.get(comparison._id));
		return {
			id: comparison._id,
			comparison,
			tests,
			stage: comparisonStage(comparison, { approval: approval?.status, tests }),
			approval,
			hasChoice: Boolean(comparison.winnerInferenceId),
			watched: input.watched.has(comparison._id),
			updatedAt: latest([comparison.updatedAt ?? comparison.completedAt ?? comparison.createdAt, ...tests.map((test) => test.updatedAt)]),
		};
	});
	for (const test of input.own) {
		rows.push({
			id: test._id,
			comparison: null,
			tests: [test],
			stage: testStage(test),
			approval: null,
			hasChoice: Boolean(test.approvedModel),
			watched: Boolean(test.driftWatch?.enabled),
			updatedAt: test.updatedAt,
		});
	}
	return rows.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** What a row opens: the comparison, or a test's results, its page, or the setup left to finish. */
export function rowHref(projectId: string, row: Pick<ListRow, "comparison" | "tests">, canRunTests: boolean): string {
	if (row.comparison) return FIND_ROUTES.projectQuickCompareDetail(projectId, row.comparison._id);
	const test = row.tests[0];
	const { kind } = testRunStage(test);
	if (kind === "setup" && canRunTests && test.status === "draft") return FIND_ROUTES.projectDatasetTestNew(projectId, { benchmarkId: test._id });
	const done = kind === "tested" ? test.runs?.find((run) => run.status === "completed") : undefined;
	return done ? FIND_ROUTES.projectBenchmarkRunResults(projectId, test._id, done._id) : FIND_ROUTES.projectBenchmarkDetail(projectId, test._id);
}

/** What the row waits for a person to do, and where. Null when it waits for nothing. */
export function rowAction(
	projectId: string,
	row: Pick<ListRow, "comparison" | "tests" | "stage" | "approval" | "hasChoice">,
	can: { compare: boolean; test: boolean },
): { label: string; href: string } | null {
	const href = rowHref(projectId, row, can.test);
	const { kind } = row.stage;
	if (kind === "awaiting" || kind === "changes") {
		const recordId = row.approval?.recordId ?? row.tests[0]?._id;
		const runId = row.approval ? row.approval.runId : pendingProposal(row.tests[0])?.runId;
		return {
			label: kind === "awaiting" ? "Review" : "See the changes",
			href: runId ? FIND_ROUTES.projectBenchmarkRunResults(projectId, recordId, runId) : FIND_ROUTES.projectBenchmarkDetail(projectId, recordId),
		};
	}
	if (kind === "test-failed") return { label: "See what failed", href: row.comparison ? `${href}#dataset` : href };
	if (kind === "setup") return can.test ? { label: "Finish setup", href } : null;
	if (row.comparison && can.test && !["running", "testing", "approved"].includes(kind) && row.tests[0] && testRunStage(row.tests[0]).kind === "setup") {
		return { label: "Finish the dataset test", href: `${href}#dataset` };
	}
	if (!needsChoice(row)) return null;
	if (row.comparison) return can.compare ? { label: "Choose a model", href: `${href}#comparison-outcome` } : null;
	return { label: can.test ? "Choose a model" : "See results", href };
}

/**
 * The tests that get a row of their own: started from a dataset, or from a comparison that is gone.
 * `comparisonIds` are the project's comparisons, archived ones included; leave it out when the
 * viewer can't open comparisons.
 */
export function testsWithoutComparison(benchmarks: readonly ProjectBenchmark[], comparisonIds: ReadonlySet<string> = new Set()): ProjectBenchmark[] {
	return benchmarks.filter((test) => {
		const parent = comparisonIdOf(test);
		return isDatasetTest(test) && !(parent && comparisonIds.has(parent));
	});
}

export type ListFilter = "all" | "needs-choice" | "tests" | "awaiting" | "watched";

const FILTER_LABELS: Record<ListFilter, string> = {
	all: "All",
	"needs-choice": "Needs a choice",
	tests: "Dataset tests",
	awaiting: "Awaiting approval",
	watched: "Watched",
};

export function matchesListFilter(filter: ListFilter, row: Pick<ListRow, "stage" | "hasChoice" | "tests" | "watched">): boolean {
	switch (filter) {
		case "all":
			return true;
		case "needs-choice":
			return needsChoice(row);
		case "tests":
			return row.tests.length > 0;
		case "awaiting":
			return row.stage.kind === "awaiting" || row.stage.kind === "changes";
		case "watched":
			return row.watched;
	}
}

/** Filters worth offering, with their counts: "All" plus any that matches something but not everything. */
export function listFilterCounts(rows: readonly Pick<ListRow, "stage" | "hasChoice" | "tests" | "watched">[]): { id: ListFilter; label: string; count: number }[] {
	return (Object.keys(FILTER_LABELS) as ListFilter[])
		.map((id) => ({ id, label: FILTER_LABELS[id], count: rows.filter((row) => matchesListFilter(id, row)).length }))
		.filter((option) => option.id === "all" || option.count > 0);
}
