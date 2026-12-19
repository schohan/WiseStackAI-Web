import { describe, expect, it } from "vitest";
import type { PromptWatchView } from "../prompt-watch-api";
import type { ProjectBenchmark } from "./types";
import {
	approvalsByComparison,
	benchmarkNeedsAttention,
	comparisonFilterCounts,
	comparisonNextStep,
	matchesSearch,
	projectTabCounts,
	watchAttention,
	watchedComparisons,
	watchSummary,
} from "./project-tab-views";

function watch(overrides: Partial<PromptWatchView> = {}): PromptWatchView {
	return {
		id: "w1",
		projectId: "p1",
		quickCompareId: "q1",
		choiceName: "luna",
		model: { inferenceId: "m1", displayName: "Model 1", providerSlug: "openai" },
		baseline: { text: "a", capturedAt: "2026-12-17T10:00:00Z", source: "comparison" },
		similarityThreshold: 0.8,
		enabled: false,
		lastCheck: null,
		newModels: null,
		openAlert: null,
		updatedAt: "2026-12-17T10:00:00Z",
		...overrides,
	};
}

const check = (status: "same" | "changed" | "failed" | "skipped", finishedAt = "2026-12-17T12:00:00Z", acceptedAt: string | null = null) =>
	({ id: "c", status, trigger: "manual" as const, queuedAt: finishedAt, finishedAt, creditsCharged: 1, text: null, similarity: 1, errorMessage: null, refunded: false, acceptedAt });

const found = { inferenceId: "n1", displayName: "New", providerSlug: "z", price: 0.001, chosenPrice: 0.01, foundAt: "2026-12-17T12:00:00Z" };

describe("comparisonNextStep", () => {
	it("reports progress while running", () => {
		expect(comparisonNextStep({ _id: "a", status: "running", progress: { completed: 3, total: 21 } }, {}).label).toBe("Running 3 of 21");
	});
	it("asks for a choice once finished without one", () => {
		expect(comparisonNextStep({ _id: "a", status: "completed" }, {}).kind).toBe("choose");
	});
	it("puts approval before watching", () => {
		const done = { _id: "a", status: "completed", winnerInferenceId: "m" };
		expect(comparisonNextStep(done, { approval: "in_review", watched: true }).label).toBe("Awaiting approval");
		expect(comparisonNextStep(done, { approval: "approved", watched: true }).label).toBe("Approved · watching");
		expect(comparisonNextStep(done, { watched: true }).kind).toBe("watching");
		expect(comparisonNextStep(done, {}).kind).toBe("chosen");
	});
	it("names failures", () => {
		expect(comparisonNextStep({ _id: "a", status: "failed" }, {}).tone).toBe("danger");
	});
});

describe("comparison filters", () => {
	it("offers All plus filters that match something", () => {
		const items = [
			{ step: comparisonNextStep({ _id: "a", status: "completed" }, {}), watched: false },
			{ step: comparisonNextStep({ _id: "b", status: "completed", winnerInferenceId: "m" }, { watched: true }), watched: true },
		];
		expect(comparisonFilterCounts(items)).toEqual([
			{ id: "all", label: "All", count: 2 },
			{ id: "needs-choice", label: "Needs a choice", count: 1 },
			{ id: "watched", label: "Watched", count: 1 },
		]);
	});
	it("searches any text, ignoring case", () => {
		expect(matchesSearch("LUNA", ["tezt chat", "luna"])).toBe(true);
		expect(matchesSearch("  ", ["x"])).toBe(true);
		expect(matchesSearch("zzz", ["x", null])).toBe(false);
	});
});

describe("approvalsByComparison", () => {
	it("reads current no-benchmark decisions", () => {
		const pick = { quickCompareId: "q1", modelName: "M", reason: "r" };
		const benchmarks = [
			{ _id: "1", kind: "decision", recommendation: { status: "pending", withoutBenchmark: pick } },
			{ _id: "2", kind: "decision", approvedModel: { withoutBenchmark: { ...pick, quickCompareId: "q2" }, acceptedAt: "x" } },
			{ _id: "3", kind: "decision", approvedModel: { withoutBenchmark: { ...pick, quickCompareId: "q3" }, supersededAt: "y" } },
			{ _id: "4", kind: "definition" },
		] as unknown as ProjectBenchmark[];
		const map = approvalsByComparison(benchmarks);
		expect(map.get("q1")).toBe("in_review");
		expect(map.get("q2")).toBe("approved");
		expect(map.has("q3")).toBe(false);
	});
});

describe("watches", () => {
	it("flags a changed answer not yet accepted, and found models", () => {
		expect(watchAttention(watch({ enabled: true, lastCheck: check("changed") }))).toEqual(["answer-changed"]);
		expect(watchAttention(watch({ enabled: true, lastCheck: check("changed", undefined, "2026-12-17T13:00:00Z") }))).toEqual([]);
		expect(watchAttention(watch({ newModels: { enabled: true, since: "x", lastScanAt: null, found: [found] } }))).toEqual(["new-models"]);
		expect(watchAttention(watch({ enabled: false, lastCheck: check("failed") }))).toEqual([]);
		expect(watchAttention(watch({ enabled: true, lastCheck: check("skipped") }))).toEqual(["check-skipped"]);
	});
	it("summarises", () => {
		const list = [
			watch({ id: "a", enabled: true, lastCheck: check("same", "2026-12-17T09:00:00Z") }),
			watch({ id: "b", quickCompareId: "q2", newModels: { enabled: true, since: "x", lastScanAt: null, found: [found, found] }, updatedAt: "2026-12-17T11:00:00Z" }),
			watch({ id: "c", quickCompareId: "q3" }),
		];
		expect(watchSummary(list)).toEqual({ watching: 2, answerChanges: 0, newModels: 2, lastCheckAt: "2026-12-17T09:00:00Z" });
		expect(watchedComparisons(list)).toEqual(new Set(["q1", "q2"]));
	});
});

describe("tab counts", () => {
	it("counts approved models that are watched, and their new alerts", () => {
		const approvedModel = { modelId: "m", tier: "balanced", acceptedAt: "x" };
		const benchmarks = [
			{ _id: "1", approvedModel, driftWatch: { enabled: true } },
			{ _id: "2", approvedModel, driftWatch: { enabled: true } },
			{ _id: "3", approvedModel: { ...approvedModel, supersededAt: "y" }, driftWatch: { enabled: true } },
		] as unknown as ProjectBenchmark[];
		const alert = (benchmarkId: string, status: "new" | "acknowledged") =>
			({ _id: benchmarkId + status, type: "pricing" as const, status, message: "", detectedAt: "x", benchmarkId });
		expect(projectTabCounts({
			benchmarks,
			approvedAlerts: [alert("1", "new"), alert("1", "new"), alert("2", "acknowledged"), alert("3", "new")],
		})).toMatchObject({ watches: 2, watchAlerts: 1 });
	});
	it("counts comparisons, watch alerts and benchmarks needing attention", () => {
		const benchmarks = [
			{ _id: "1", status: "draft" },
			{ _id: "2", status: "active", runs: [{ status: "completed" }], approvedModel: { modelId: "m" } },
			{ _id: "3", status: "active", kind: "decision" },
		] as unknown as ProjectBenchmark[];
		expect(benchmarkNeedsAttention(benchmarks[0])).toBe(true);
		expect(projectTabCounts({ comparisons: 4, watches: [watch({ enabled: true, lastCheck: check("changed") })], benchmarks })).toEqual({
			comparisons: 4,
			watches: 1,
			watchAlerts: 1,
			benchmarks: 1,
		});
	});
});
