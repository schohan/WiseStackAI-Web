/**
 * Where one benchmark stands, for its page's status badge and "Where it stands" panel: one state,
 * in the order the reader has to deal with them. Same rules as the Benchmarks list's next step.
 */
import type { Tone } from "../../../find/project-tab-views";
import { pendingProposal } from "../../../find/pending-proposal";
import type { ProjectBenchmark, ProjectBenchmarkModelResult, ProjectBenchmarkRun, ProjectRecommendation } from "../../../find/types";

export type BenchmarkStanding =
	| { kind: "archived" }
	| { kind: "draft"; missing: string[] }
	| { kind: "running"; runs: ProjectBenchmarkRun[] }
	| { kind: "failed"; run: ProjectBenchmarkRun }
	| { kind: "awaiting" | "changes"; proposal: ProjectRecommendation; runId?: string }
	| { kind: "watching" | "approved"; approved: NonNullable<ProjectBenchmark["approvedModel"]> }
	| { kind: "results"; run: ProjectBenchmarkRun; leader: ProjectBenchmarkModelResult | null }
	| { kind: "ready" };

export const STANDING_BADGE: Record<BenchmarkStanding["kind"], { label: string; tone: Tone }> = {
	archived: { label: "Archived", tone: "neutral" },
	draft: { label: "Draft", tone: "neutral" },
	running: { label: "Running", tone: "info" },
	failed: { label: "Run failed", tone: "danger" },
	awaiting: { label: "Awaiting approval", tone: "warning" },
	changes: { label: "Changes requested", tone: "danger" },
	watching: { label: "Watching", tone: "success" },
	approved: { label: "Approved", tone: "success" },
	results: { label: "Choose a model", tone: "warning" },
	ready: { label: "Not run yet", tone: "neutral" },
};

const isActive = (run: ProjectBenchmarkRun) => run.status === "running" || run.status === "queued";

/** `runs` newest first, as the runs API lists them. `missing` is the setup a run still needs. */
export function benchmarkStanding(
	benchmark: ProjectBenchmark,
	runs: readonly ProjectBenchmarkRun[],
	missing: readonly string[] = [],
): BenchmarkStanding {
	if (benchmark.status === "archived") return { kind: "archived" };
	const active = runs.filter(isActive);
	if (active.length > 0) return { kind: "running", runs: active };
	if (benchmark.status === "draft" && runs.length === 0) return { kind: "draft", missing: [...missing] };
	if (runs[0]?.status === "failed") return { kind: "failed", run: runs[0] };
	const waiting = pendingProposal({ ...benchmark, runs: [...runs] });
	if (waiting) {
		return { kind: waiting.proposal.status === "changes_requested" ? "changes" : "awaiting", proposal: waiting.proposal, runId: waiting.runId };
	}
	if (benchmark.approvedModel) {
		return { kind: benchmark.driftWatch?.enabled ? "watching" : "approved", approved: benchmark.approvedModel };
	}
	const completed = runs.find((run) => run.status === "completed");
	if (completed) {
		const leader = [...(completed.summary?.modelResults ?? [])].sort((a, b) => a.rank - b.rank)[0] ?? null;
		return { kind: "results", run: completed, leader };
	}
	return benchmark.status === "draft" ? { kind: "draft", missing: [...missing] } : { kind: "ready" };
}
