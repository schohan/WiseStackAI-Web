/**
 * Stage bar model for a workspace: Overview, then the five journey stages.
 * A stage the viewer cannot use stays visible with a reason, never hidden.
 */
import { FIND_ROUTES, type WorkspaceStage } from "./routes";
import { buildWorkspaceChecklist, type ChecklistMatch } from "./workspace-checklist";
import type { WorkspaceBenchmark } from "./types";

export type StageState = "open" | "locked" | "no-access";

export interface StageView {
	id: WorkspaceStage;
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

export function buildWorkspaceStages(
	workspaceId: string,
	access: StageAccess,
	benchmarks: WorkspaceBenchmark[] = [],
	quickCompares: ChecklistMatch[] = [],
	/** Unknown (undefined) never locks Shortlist, so a page still loading doesn't flash a lock. */
	options: { hasPinnedPrompt?: boolean } = {},
): StageView[] {
	const checklist = buildWorkspaceChecklist(workspaceId, benchmarks, quickCompares, options);
	const doneById = new Map(checklist.steps.map((step) => [step.id, step.done]));
	const shortlistDone = doneById.get("shortlist") ?? false;
	const benchmarkDone = doneById.get("evaluate") ?? false;
	const benchmarkSkipped = checklist.steps.some((step) => step.id === "evaluate" && step.skipped);
	const approved = benchmarks.some((benchmark) => Boolean(benchmark.approvedModel));
	const monitorDone = doneById.get("approve_monitor") ?? false;

	const noAccess = { state: "no-access" as const, reason: NO_ACCESS_REASON };
	const pinned = options.hasPinnedPrompt === true;

	// Shortlist runs the pinned prompt. Existing Quick Compares keep it open so earlier work stays reachable.
	const shortlist: Pick<StageView, "state" | "reason" | "unlock"> = !access.quickCompare
		? noAccess
		: options.hasPinnedPrompt === false && !shortlistDone
			? {
				state: "locked",
				reason: "Pin a prompt first.",
				unlock: { label: "Pin a prompt", href: FIND_ROUTES.workspacePrompt(workspaceId) },
			}
			: { state: "open" };

	const decide: Pick<StageView, "state" | "reason" | "unlock"> = !access.benchmarks
		? noAccess
		: !shortlistDone
			? {
				state: "locked",
				reason: "Run a Quick Compare first.",
				unlock: access.quickCompare
					? { label: "New Quick Compare", href: FIND_ROUTES.workspaceQuickCompareNew(workspaceId) }
					: undefined,
			}
			: { state: "open" };

	const monitor: Pick<StageView, "state" | "reason" | "unlock"> = !access.benchmarks
		? noAccess
		: !approved
			? {
				state: "locked",
				reason: "Approve a model in Decide first.",
				unlock: shortlistDone ? { label: "Open Decide", href: FIND_ROUTES.workspaceDecide(workspaceId) } : undefined,
			}
			: { state: "open" };

	return [
		{ id: "overview", number: null, label: "Overview", href: FIND_ROUTES.workspace(workspaceId), state: "open", done: false },
		{ id: "prompt", number: 1, label: "Prompt", href: FIND_ROUTES.workspacePrompt(workspaceId), state: "open", done: pinned },
		{
			id: "shortlist",
			number: 2,
			label: "Shortlist",
			href: FIND_ROUTES.workspaceQuickCompare(workspaceId),
			done: shortlistDone,
			...shortlist,
		},
		{
			id: "benchmark",
			number: 3,
			label: "Benchmark",
			href: FIND_ROUTES.workspaceBenchmarks(workspaceId),
			done: benchmarkDone,
			...(benchmarkSkipped ? { skipped: true } : {}),
			...(access.benchmarks ? { state: "open" as const } : noAccess),
		},
		{ id: "decide", number: 4, label: "Decide", href: FIND_ROUTES.workspaceDecide(workspaceId), done: approved, ...decide },
		{ id: "monitor", number: 5, label: "Monitor", href: FIND_ROUTES.workspaceMonitor(workspaceId), done: monitorDone, ...monitor },
	];
}
