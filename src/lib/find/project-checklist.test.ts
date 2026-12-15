import { describe, expect, it } from "vitest";
import { buildProjectChecklist, pickFocusBenchmark } from "./project-checklist";
import type { ProjectBenchmark } from "./types";

const evalBase: ProjectBenchmark = {
	_id: "eval-1",
	name: "Eval",
	status: "draft",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

const pinned = { hasPinnedPrompt: true };

const completedRun = [{ _id: "run-1", status: "completed", createdAt: "", updatedAt: "" }];

function doneIds(benchmarks: ProjectBenchmark[], matches = []) {
	return buildProjectChecklist("ws1", benchmarks, matches, pinned)
		.steps.filter((s) => s.done)
		.map((s) => s.id);
}

describe("buildProjectChecklist", () => {
	it("starts with only the project step done and pinning the prompt next", () => {
		const list = buildProjectChecklist("ws1");
		expect(list.completed).toBe(1);
		expect(list.total).toBe(7);
		expect(list.next?.id).toBe("prompt");
		expect(list.next?.href).toBe("/app/projects/ws1/prompt");
	});

	it("moves on to the shortlist once a prompt is pinned", () => {
		const list = buildProjectChecklist("ws1", [], [], { hasPinnedPrompt: true });
		expect(list.completed).toBe(2);
		expect(list.next?.id).toBe("shortlist");
		expect(list.next?.href).toBe("/app/projects/ws1/shortlist/new");
	});

	it("marks shortlist done from a completed match, ignoring archived ones", () => {
		expect(
			doneIds([], [{ _id: "m1", status: "completed", archivedAt: "2024-01-02" }] as never),
		).not.toContain("shortlist");
		expect(doneIds([], [{ _id: "m1", status: "completed" }] as never)).toContain("shortlist");
	});

	it("marks shortlist done from a benchmark shortlist and points dataset at the draft", () => {
		const list = buildProjectChecklist("ws1", [
			{ ...evalBase, shortlistedModelIds: ["a", "b"] },
		], [], pinned);
		expect(list.next?.id).toBe("dataset");
		expect(list.next?.href).toBe("/app/projects/ws1/benchmark/new?benchmarkId=eval-1");
	});

	it("walks through evaluate, recommendation and monitoring", () => {
		const evaluated: ProjectBenchmark = {
			...evalBase,
			status: "active",
			modelIds: ["a"],
			datasetId: "d1",
			runs: completedRun,
		};
		let list = buildProjectChecklist("ws1", [evaluated], [], pinned);
		expect(list.next?.id).toBe("recommendation");
		expect(list.next?.href).toBe("/app/projects/ws1/benchmark/eval-1");

		const approvedModel = {
			...evaluated,
			approvedModel: { modelId: "a", tier: "balanced", acceptedAt: "2024-01-03" },
		};
		list = buildProjectChecklist("ws1", [approvedModel], [], pinned);
		expect(list.next?.id).toBe("approve_monitor");

		list = buildProjectChecklist("ws1", [{ ...approvedModel, driftWatch: { enabled: true } }], [], pinned);
		expect(list.next).toBeNull();
		expect(list.completed).toBe(7);
		expect(list.steps.every((s) => s.href === undefined)).toBe(true);
	});
});

describe("approval step", () => {
	const proposed: ProjectBenchmark = {
		...evalBase,
		status: "active",
		modelIds: ["a"],
		datasetId: "d1",
		runs: completedRun,
		recommendation: {
			modelId: "a",
			tier: "balanced",
			status: "proposed",
			proposedAt: "2024-01-03",
			proposedBy: "u1",
		},
	};

	it("treats a pending proposal as recommendation done and awaits approval", () => {
		const list = buildProjectChecklist("ws1", [proposed], [], pinned);
		expect(list.next?.id).toBe("approve_monitor");
		expect(list.next?.ctaLabel).toBe("Review decision");
		expect(list.next?.description).toMatch(/Waiting for a reviewer/);
	});

	it("reopens the recommendation step after a rejection", () => {
		const rejected = {
			...proposed,
			recommendation: { ...proposed.recommendation!, status: "rejected" as const },
		};
		expect(buildProjectChecklist("ws1", [rejected], [], pinned).next?.id).toBe("recommendation");
	});
});

describe("pickFocusBenchmark", () => {
	it("prefers the most advanced benchmark over the most recent", () => {
		const advanced = { ...evalBase, _id: "old", status: "active", runs: completedRun };
		const recentDraft = { ...evalBase, _id: "new", updatedAt: "2025-01-01T00:00:00.000Z" };
		expect(pickFocusBenchmark([recentDraft, advanced])?._id).toBe("old");
	});

	it("breaks ties by updatedAt", () => {
		const a = { ...evalBase, _id: "a" };
		const b = { ...evalBase, _id: "b", updatedAt: "2025-01-01T00:00:00.000Z" };
		expect(pickFocusBenchmark([a, b])?._id).toBe("b");
	});
});

describe("decisions made without a benchmark", () => {
	const decision: ProjectBenchmark = {
		...evalBase,
		_id: "decision-1",
		kind: "decision",
		status: "active",
		shortlistedModelIds: ["m1"],
		modelIds: ["m1"],
		approvedModel: {
			modelId: "m1",
			tier: "manual",
			acceptedAt: "2026-11-30T00:00:00.000Z",
			withoutBenchmark: { reason: "Internal tool with low risk", quickCompareId: "q1", modelName: "Model one" },
		},
	};

	it("count toward deciding, and mark the dataset and benchmark steps skipped rather than done", () => {
		const list = buildProjectChecklist("ws1", [decision], [{ _id: "q1", status: "completed" }], pinned);
		const byId = Object.fromEntries(list.steps.map((step) => [step.id, step]));
		expect(byId.dataset).toMatchObject({ done: false, skipped: true });
		expect(byId.evaluate).toMatchObject({ done: false, skipped: true });
		expect(byId.recommendation.done).toBe(true);
		expect(list.next?.id).toBe("approve_monitor");
	});

	it("never count as a benchmark while only proposed", () => {
		const proposed: ProjectBenchmark = {
			...decision,
			approvedModel: undefined,
			recommendation: { modelId: "m1", tier: "manual", status: "proposed", proposedAt: "2026-11-30", proposedBy: "u1" },
		};
		const list = buildProjectChecklist("ws1", [proposed], [{ _id: "q1", status: "completed" }], pinned);
		const byId = Object.fromEntries(list.steps.map((step) => [step.id, step]));
		expect(byId.evaluate).toMatchObject({ done: false });
		expect(byId.evaluate.skipped).toBeUndefined();
	});
});
