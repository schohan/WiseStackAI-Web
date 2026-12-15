/**
 * Stage bar model for a project: Overview, then the five journey stages.
 * A stage the viewer cannot use stays visible with a reason, never hidden.
 */
import { FIND_ROUTES, type ProjectStage } from "./routes";
import { buildProjectChecklist, type ChecklistMatch } from "./project-checklist";
import type { ProjectBenchmark } from "./types";

export type StageState = "open" | "locked" | "no-access";

export interface StageView {
	id: ProjectStage;
	/** Journey position, 1–5. Overview has none. */
	number: number | null;
	label: string;
	href: string;
	state: StageState;
	done: boolean;
	/** Benchmark only: the approved model was picked without one. */
	skipped?: boolean;
	/** Why the stage cannot be opened yet, or why this viewer cannot use it. */
	reason?: string;
	/** The step that unlocks a locked stage. */
	unlock?: { label: string; href: string };
}

export interface StageAccess {
	quickCompare: boolean;
	benchmarks: boolean;
}

export const NO_ACCESS_REASON = "Ask an org admin to turn this on for you.";

export function buildProjectStages(
	projectId: string,
	access: StageAccess,
	benchmarks: ProjectBenchmark[] = [],
	quickCompares: ChecklistMatch[] = [],
	/** Unknown (undefined) never locks Shortlist, so a page still loading doesn't flash a lock. */
	options: { hasPinnedPrompt?: boolean } = {},
): StageView[] {
	const checklist = buildProjectChecklist(projectId, benchmarks, quickCompares, options);
	const doneById = new Map(checklist.steps.map((step) => [step.id, step.done]));
	const shortlistDone = doneById.get("shortlist") ?? false;
	const benchmarkDone = doneById.get("evaluate") ?? false;
	const benchmarkSkipped = checklist.steps.some((step) => step.id === "evaluate" && step.skipped);
	const approved = benchmarks.some((benchmark) => Boolean(benchmark.approvedModel));
	const monitorDone = doneById.get("approve_monitor") ?? false;

	const noAccess = { state: "no-access" as const, reason: NO_ACCESS_REASON };
	const promptDone = doneById.get("prompt") ?? false;

	// Shortlist starts from the default prompt. Existing Quick Compares keep it open so earlier work stays reachable.
	const shortlist: Pick<StageView, "state" | "reason" | "unlock"> = !access.quickCompare
		? noAccess
		: options.hasPinnedPrompt === false && !promptDone && !shortlistDone
			? {
				state: "locked",
				reason: "Set a default prompt first.",
				unlock: { label: "Set a default prompt", href: FIND_ROUTES.projectPrompt(projectId) },
			}
			: { state: "open" };

	const decide: Pick<StageView, "state" | "reason" | "unlock"> = !access.benchmarks
		? noAccess
		: !shortlistDone
			? {
				state: "locked",
				reason: "Run a Quick Compare first.",
				unlock: access.quickCompare
					? { label: "New Quick Compare", href: FIND_ROUTES.projectQuickCompareNew(projectId) }
					: undefined,
			}
			: { state: "open" };

	const monitor: Pick<StageView, "state" | "reason" | "unlock"> = !access.benchmarks
		? noAccess
		: !approved
			? {
				state: "locked",
				reason: "Approve a model in Decide first.",
				unlock: shortlistDone ? { label: "Open Decide", href: FIND_ROUTES.projectDecide(projectId) } : undefined,
			}
			: { state: "open" };

	return [
		{ id: "overview", number: null, label: "Overview", href: FIND_ROUTES.project(projectId), state: "open", done: false },
		{ id: "prompt", number: 1, label: "Prompt", href: FIND_ROUTES.projectPrompt(projectId), state: "open", done: promptDone },
		{
			id: "shortlist",
			number: 2,
			label: "Shortlist",
			href: FIND_ROUTES.projectQuickCompare(projectId),
			done: shortlistDone,
			...shortlist,
		},
		{
			id: "benchmark",
			number: 3,
			label: "Benchmark",
			href: FIND_ROUTES.projectBenchmarks(projectId),
			done: benchmarkDone,
			...(benchmarkSkipped ? { skipped: true } : {}),
			...(access.benchmarks ? { state: "open" as const } : noAccess),
		},
		{ id: "decide", number: 4, label: "Decide", href: FIND_ROUTES.projectDecide(projectId), done: approved, ...decide },
		{ id: "monitor", number: 5, label: "Monitor", href: FIND_ROUTES.projectMonitor(projectId), done: monitorDone, ...monitor },
	];
}
