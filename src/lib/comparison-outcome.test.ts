import { describe, expect, it } from "vitest";
import {
	answerWatchStatus,
	approvalOfChoice,
	comparisonApprovals,
	comparisonBenchmark,
	newModelWatchStatus,
	outcomeNextAction,
	outcomeOptions,
	watchOverdue,
} from "./comparison-outcome";
import type { ProjectBenchmark } from "./find/types";
import type { PromptWatchView } from "./prompt-watch-api";

const records = (items: unknown[]) => items as ProjectBenchmark[];
const pick = { quickCompareId: "q1", modelName: "Model A", reason: "r" };

describe("comparisonApprovals", () => {
	const decision = (status: string) =>
		records([{ _id: "d", kind: "decision", recommendation: { status, modelId: "a", proposedAt: "2026-12-17T10:00:00Z", withoutBenchmark: pick } }]);

	it("reads a choice submitted without a benchmark", () => {
		expect(comparisonApprovals(decision("proposed")).get("q1")).toEqual([{ status: "in_review", modelId: "a", modelName: "Model A", recordId: "d" }]);
		expect(comparisonApprovals(decision("changes_requested")).get("q1")?.[0]?.status).toBe("changes_requested");
	});

	it("says when the person who chose the model approved it", () => {
		const approved = (reviewedBy: string) => records([{
			_id: "d", kind: "decision",
			approvedModel: { modelId: "a", tier: "manual", acceptedAt: "2026-12-17T10:00:00Z", withoutBenchmark: pick },
			recommendation: { status: "approved", modelId: "a", proposedAt: "2026-12-17T10:00:00Z", proposedBy: "u1", reviewedBy, withoutBenchmark: pick },
		}]);
		expect(comparisonApprovals(approved("u1")).get("q1")?.[0]?.selfApproved).toBe(true);
		expect(comparisonApprovals(approved("u2")).get("q1")?.[0]?.selfApproved).toBeUndefined();
	});

	it("ignores withdrawn and rejected proposals, so the choice can be submitted again", () => {
		expect(comparisonApprovals(decision("withdrawn")).size).toBe(0);
		expect(comparisonApprovals(decision("rejected")).size).toBe(0);
	});

	it("finds an approval made through a benchmark started from the comparison", () => {
		const list = records([{
			_id: "b", kind: "definition", sourceMatch: { matchId: "q1" },
			approvedModel: { modelId: "a", tier: "balanced", acceptedAt: "2026-12-17T10:00:00Z", approvedAt: "2026-12-18T10:00:00Z" },
			runs: [{ _id: "r", status: "completed", modelSnapshots: [{ modelId: "a", displayName: "Model A" }] }],
		}]);
		expect(comparisonApprovals(list).get("q1")).toEqual([
			{ status: "approved", modelId: "a", modelName: "Model A", recordId: "b", approvedAt: "2026-12-18T10:00:00Z" },
		]);
	});

	it("finds a proposal waiting on a run of that benchmark", () => {
		const list = records([{
			_id: "b", kind: "definition", sourceMatch: { matchId: "q1" },
			runs: [{ _id: "r", status: "completed", recommendation: { status: "proposed", modelId: "a", proposedAt: "2026-12-18T10:00:00Z" } }],
		}]);
		expect(comparisonApprovals(list).get("q1")?.[0]).toMatchObject({ status: "in_review", runId: "r" });
	});

	it("leaves out an approval a later one replaced", () => {
		const list = records([{ _id: "d", kind: "decision", approvedModel: { modelId: "a", acceptedAt: "x", supersededAt: "y", withoutBenchmark: pick } }]);
		expect(comparisonApprovals(list).size).toBe(0);
	});
});

describe("approvalOfChoice", () => {
	const approved = { status: "approved" as const, modelId: "a", modelName: "A", recordId: "1" };
	it("doesn't carry an approval over to another model", () => {
		expect(approvalOfChoice([approved], "a")).toBe(approved);
		expect(approvalOfChoice([approved], "b")).toBeNull();
		expect(approvalOfChoice(undefined, "a")).toBeNull();
	});
	it("prefers an approval to a proposal for the same model", () => {
		expect(approvalOfChoice([{ ...approved, status: "in_review" }, approved], "a")).toBe(approved);
	});
});

describe("comparisonBenchmark", () => {
	const base = { kind: "definition", sourceMatch: { matchId: "q1" }, status: "active" };
	it("prefers one with results, then the newest", () => {
		const list = records([
			{ ...base, _id: "new", status: "draft", createdAt: "2026-12-20T00:00:00Z" },
			{ ...base, _id: "done", createdAt: "2026-12-17T00:00:00Z", runs: [{ status: "completed" }] },
		]);
		expect(comparisonBenchmark(list, "q1")).toMatchObject({ id: "done", state: "completed" });
		expect(comparisonBenchmark(list.slice(0, 1), "q1")).toMatchObject({ id: "new", state: "draft" });
		expect(comparisonBenchmark(list, "other")).toBeNull();
	});
});

const watch = (overrides: Partial<PromptWatchView>) => ({ enabled: true, lastCheck: null, newModels: null, openAlert: null, ...overrides }) as PromptWatchView;
const same = { status: "same", finishedAt: "2026-12-17T18:00:00Z", similarity: 1, acceptedAt: null } as PromptWatchView["lastCheck"];

describe("watch status", () => {
	it("shows the last check", () => {
		expect(answerWatchStatus(watch({ lastCheck: same }), false)).toEqual({ label: "No change", tone: "success", note: "100% similar, Dec 17" });
		expect(answerWatchStatus(null, false).label).toBe("Off");
	});
	it("doesn't call an old check healthy when the schedule is late", () => {
		expect(answerWatchStatus(watch({ lastCheck: same }), true)).toEqual({ label: "Check is late", tone: "warning", note: "Last: no change, Dec 17" });
	});
	it("keeps a changed answer on top of a late schedule", () => {
		expect(answerWatchStatus(watch({ lastCheck: { ...same!, status: "changed" } }), true).label).toBe("Answer changed");
	});
	it("reports new models", () => {
		const newModels = { enabled: true, since: "x", lastScanAt: null, found: [] };
		expect(newModelWatchStatus(watch({ newModels }), false)).toEqual({ label: "Watching", tone: "neutral", note: "Not scanned yet" });
		expect(newModelWatchStatus(watch({ newModels }), true).label).toBe("Scan is late");
	});
	it("is only late while something is watched", () => {
		const schedule = { paused: false, schedule: "daily" as const, lastRunAt: null, since: "2026-12-17T00:00:00Z" };
		const now = Date.parse("2026-12-21T00:00:00Z");
		expect(watchOverdue(watch({}), schedule, now)).toBe(true);
		expect(watchOverdue(watch({ enabled: false }), schedule, now)).toBe(false);
	});
});

describe("outcomeNextAction", () => {
	const base = { hasChoice: true, canChoose: true, canBenchmark: true, canFinalize: false, approval: null, benchmark: null, attention: [], canStartWatch: true };
	it("goes from choosing to benchmarking to watching", () => {
		expect(outcomeNextAction({ ...base, hasChoice: false })).toBe("choose");
		expect(outcomeNextAction(base)).toBe("benchmark");
		expect(outcomeNextAction({ ...base, benchmark: "draft" })).toBe("continue-benchmark");
		expect(outcomeNextAction({ ...base, benchmark: "completed" })).toBe("open-benchmark");
		expect(outcomeNextAction({ ...base, approval: "approved" })).toBe("watch");
		expect(outcomeNextAction({ ...base, approval: "approved", canStartWatch: false })).toBeNull();
	});
	it("offers to finalize first where no approval is needed, unless a benchmark was started", () => {
		expect(outcomeNextAction({ ...base, canFinalize: true })).toBe("finalize");
		expect(outcomeNextAction({ ...base, canFinalize: true, benchmark: "completed" })).toBe("open-benchmark");
		expect(outcomeNextAction({ ...base, canFinalize: true, approval: "approved" })).toBe("watch");
	});
	it("puts what went wrong first", () => {
		expect(outcomeNextAction({ ...base, attention: ["new-models", "answer-changed"] })).toBe("review-change");
		expect(outcomeNextAction({ ...base, attention: ["new-models"] })).toBe("see-new-models");
		expect(outcomeNextAction({ ...base, approval: "changes_requested" })).toBe("see-requested-changes");
	});
	it("offers nothing a viewer can't do", () => {
		expect(outcomeNextAction({ ...base, hasChoice: false, canChoose: false })).toBeNull();
		expect(outcomeNextAction({ ...base, canBenchmark: false, canStartWatch: false })).toBeNull();
	});
});

describe("outcomeOptions", () => {
	const all = { canStartBenchmark: true, canSubmit: true, canStartWatch: true };

	it("offers every open step except the main button's", () => {
		expect(outcomeOptions({ ...all, action: "benchmark" })).toEqual(["submit", "watch"]);
		expect(outcomeOptions({ ...all, action: "finalize" })).toEqual(["benchmark", "watch"]);
		expect(outcomeOptions({ ...all, action: "watch" })).toEqual(["benchmark", "submit"]);
		expect(outcomeOptions({ ...all, action: "review-change" })).toEqual(["benchmark", "submit", "watch"]);
	});

	it("offers nothing the viewer can't do or has done", () => {
		expect(outcomeOptions({ action: null, canStartBenchmark: false, canSubmit: false, canStartWatch: false })).toEqual([]);
	});
});
