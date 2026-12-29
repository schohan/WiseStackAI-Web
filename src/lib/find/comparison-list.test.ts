import { describe, expect, it } from "vitest";
import { comparisonApprovals } from "../comparison-outcome";
import {
	comparisonRows,
	comparisonStage,
	listFilterCounts,
	matchesListFilter,
	needsChoice,
	rowAction,
	rowHref,
	testStage,
	testsWithoutComparison,
	type ComparisonLike,
} from "./comparison-list";
import type { ProjectBenchmark } from "./types";

type Raw = Omit<Partial<ProjectBenchmark>, "runs" | "sourceMatch" | "recommendation" | "approvedModel"> & {
	runs?: unknown[];
	comparison?: string;
	recommendation?: unknown;
	approvedModel?: unknown;
};

function test({ comparison, ...raw }: Raw = {}): ProjectBenchmark {
	return {
		_id: "t1", name: "Test", status: "active", createdAt: "2026-12-20T10:00:00Z", updatedAt: "2026-12-20T10:00:00Z",
		...(comparison ? { sourceMatch: { matchId: comparison, prompt: "p" } } : {}),
		...raw,
	} as unknown as ProjectBenchmark;
}

const run = (status: string, extra: object = {}) => ({ _id: `r-${status}`, status, createdAt: "2026-12-20T10:00:00Z", ...extra });
const done: ComparisonLike = { _id: "c1", status: "completed" };
const proposed = (status = "proposed") => ({ status, modelId: "m1", proposedAt: "2026-12-21T10:00:00Z" });
const approvedModel = { modelId: "m1", tier: "balanced", acceptedAt: "2026-12-21T10:00:00Z" };

describe("comparisonStage", () => {
	it("follows a comparison from its answers to a tested model", () => {
		expect(comparisonStage({ ...done, status: "running", progress: { completed: 3, total: 21 } }).label).toBe("Running 3 of 21");
		expect(comparisonStage(done).label).toBe("Comparing");
		expect(comparisonStage({ ...done, finalistInferenceIds: ["a"] }).label).toBe("Finalists chosen");
		expect(comparisonStage({ ...done, finalistInferenceIds: ["a"], winnerInferenceId: "a" }).label).toBe("Model chosen");
		expect(comparisonStage(done, { tests: [test({ runs: [run("running")] })] }).label).toBe("Testing");
		expect(comparisonStage({ ...done, winnerInferenceId: "a" }, { tests: [test({ runs: [run("completed")] })] }).label).toBe("Tested");
	});
	it("puts approval above how far it has come", () => {
		const context = { tests: [test({ runs: [run("completed")] })] };
		expect(comparisonStage(done, { ...context, approval: "in_review" }).label).toBe("Awaiting approval");
		expect(comparisonStage(done, { ...context, approval: "changes_requested" }).tone).toBe("danger");
		expect(comparisonStage(done, { ...context, approval: "approved" }).label).toBe("Approved");
	});
	it("names failures, and forgives a failed test once a newer one worked", () => {
		expect(comparisonStage({ ...done, status: "failed" }).label).toBe("Run failed");
		expect(comparisonStage(done, { tests: [test({ runs: [run("failed")] })] }).label).toBe("Test failed");
		expect(comparisonStage(done, { tests: [test({ runs: [run("completed")] }), test({ runs: [run("failed")] })] }).label).toBe("Tested");
	});
	it("doesn't count a test that is only set up", () => {
		expect(comparisonStage(done, { tests: [test({ status: "draft" })] }).kind).toBe("comparing");
	});
});

describe("testStage", () => {
	it("reads the latest run, then the approval", () => {
		expect(testStage(test({ status: "draft" })).label).toBe("Setup started");
		expect(testStage(test({ runs: [run("queued")] })).label).toBe("Testing");
		expect(testStage(test({ runs: [run("failed"), run("completed")] })).label).toBe("Test failed");
		expect(testStage(test({ runs: [run("cancelled")] })).label).toBe("Test cancelled");
		expect(testStage(test({ runs: [run("completed")] })).label).toBe("Tested");
		expect(testStage(test({ runs: [run("completed", { recommendation: proposed() })] })).label).toBe("Awaiting approval");
		expect(testStage(test({ runs: [run("completed")], approvedModel })).label).toBe("Approved");
	});
});

describe("comparisonRows", () => {
	const comparison = { ...done, updatedAt: "2026-12-20T09:00:00Z" };
	const own = test({ _id: "own", updatedAt: "2026-12-19T10:00:00Z", runs: [run("completed")] });
	const linked = test({ _id: "linked", comparison: "c1", updatedAt: "2026-12-22T10:00:00Z", runs: [run("completed")] });
	const orphan = test({ _id: "orphan", comparison: "gone", updatedAt: "2026-12-18T10:00:00Z", status: "draft" });
	const decision = test({ _id: "decision", kind: "decision" });
	const all = [own, linked, orphan, decision];

	it("lists a comparison with its tests as one row, and every other test on its own", () => {
		const rows = comparisonRows({
			comparisons: [comparison], benchmarks: all, own: testsWithoutComparison(all, new Set(["c1"])),
			approvals: comparisonApprovals(all), watched: new Set(["c1"]),
		});
		expect(rows.map((row) => [row.id, row.tests.length, row.stage.kind])).toEqual([
			["c1", 1, "tested"],
			["own", 1, "tested"],
			["orphan", 1, "setup"],
		]);
		// A test on the comparison is a change to it.
		expect(rows[0].updatedAt).toBe(linked.updatedAt);
		expect(rows[0].watched).toBe(true);
	});
	it("lists every test for a viewer who can't open comparisons", () => {
		expect(testsWithoutComparison(all).map((item) => item._id)).toEqual(["own", "linked", "orphan"]);
	});
	it("shows an approval given in a dataset test on a comparison with no choice of its own", () => {
		const approved = test({ comparison: "c1", approvedModel, runs: [run("completed")] });
		const [row] = comparisonRows({ comparisons: [comparison], benchmarks: [approved], own: [], approvals: comparisonApprovals([approved]), watched: new Set() });
		expect(row.stage.kind).toBe("approved");
		expect(needsChoice(row)).toBe(false);
	});
	it("offers only the filters that match something", () => {
		const rows = comparisonRows({ comparisons: [comparison], benchmarks: [own], own: [own], approvals: new Map(), watched: new Set() });
		expect(listFilterCounts(rows)).toEqual([
			{ id: "all", label: "All", count: 2 },
			{ id: "needs-choice", label: "Needs a choice", count: 2 },
			{ id: "tests", label: "Dataset tests", count: 1 },
		]);
		expect(rows.filter((row) => matchesListFilter("tests", row)).map((row) => row.id)).toEqual(["own"]);
	});
	it("doesn't ask for a choice again once an approval was replaced", () => {
		const replaced = test({ approvedModel: { ...approvedModel, supersededAt: "2026-12-22T10:00:00Z" }, runs: [run("completed")] });
		const [row] = comparisonRows({ comparisons: [], benchmarks: [], own: [replaced], approvals: new Map(), watched: new Set() });
		expect(row.stage.kind).toBe("tested");
		expect(needsChoice(row)).toBe(false);
	});
});

describe("row links", () => {
	const can = { compare: true, test: true };
	const rowOf = (item: ProjectBenchmark) => comparisonRows({ comparisons: [], benchmarks: [], own: [item], approvals: new Map(), watched: new Set() })[0];

	it("opens a test at what it has: its setup, its results or its page", () => {
		expect(rowHref("p1", rowOf(test({ status: "draft" })), true)).toBe("/app/projects/p1/compare/dataset?benchmarkId=t1");
		expect(rowHref("p1", rowOf(test({ status: "draft" })), false)).toBe("/app/projects/p1/benchmark/t1");
		expect(rowHref("p1", rowOf(test({ runs: [run("completed")] })), true)).toBe("/app/projects/p1/benchmark/t1/runs/r-completed");
		expect(rowHref("p1", rowOf(test({ runs: [run("failed")] })), true)).toBe("/app/projects/p1/benchmark/t1");
	});
	it("sends a waiting approval to where it is decided", () => {
		const waiting = rowOf(test({ runs: [run("completed", { recommendation: proposed() })] }));
		expect(rowAction("p1", waiting, can)).toEqual({ label: "Review", href: "/app/projects/p1/benchmark/t1/runs/r-completed" });
	});
	it("asks for nothing the viewer can't do", () => {
		const [row] = comparisonRows({ comparisons: [done], benchmarks: [], own: [], approvals: new Map(), watched: new Set() });
		expect(rowAction("p1", row, can)?.label).toBe("Choose a model");
		expect(rowAction("p1", row, { compare: false, test: false })).toBeNull();
		expect(rowAction("p1", rowOf(test({ status: "draft" })), { compare: true, test: false })).toBeNull();
		expect(rowAction("p1", rowOf(test({ runs: [run("completed")] })), { compare: false, test: false })?.label).toBe("See results");
	});
});
