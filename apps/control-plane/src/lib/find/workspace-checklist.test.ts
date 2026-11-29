import { describe, expect, it } from "vitest";
import { buildWorkspaceChecklist, pickFocusBenchmark } from "./workspace-checklist";
import type { WorkspaceBenchmark } from "./types";

const evalBase: WorkspaceBenchmark = {
	_id: "eval-1",
	name: "Eval",
	status: "draft",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

const completedRun = [{ _id: "run-1", status: "completed", createdAt: "", updatedAt: "" }];

function doneIds(benchmarks: WorkspaceBenchmark[], matches = []) {
	return buildWorkspaceChecklist("ws1", benchmarks, matches)
		.steps.filter((s) => s.done)
		.map((s) => s.id);
}

describe("buildWorkspaceChecklist", () => {
	it("starts with only the workspace step done and shortlist next", () => {
		const list = buildWorkspaceChecklist("ws1");
		expect(list.completed).toBe(1);
		expect(list.total).toBe(6);
		expect(list.next?.id).toBe("shortlist");
		expect(list.next?.href).toBe("/app/workspaces/ws1/quick-compare/new");
	});

	it("marks shortlist done from a completed match, ignoring archived ones", () => {
		expect(
			doneIds([], [{ _id: "m1", status: "completed", archivedAt: "2024-01-02" }] as never),
		).not.toContain("shortlist");
		expect(doneIds([], [{ _id: "m1", status: "completed" }] as never)).toContain("shortlist");
	});

	it("marks shortlist done from a benchmark shortlist and points dataset at the draft", () => {
		const list = buildWorkspaceChecklist("ws1", [
			{ ...evalBase, shortlistedModelIds: ["a", "b"] },
		]);
		expect(list.next?.id).toBe("dataset");
		expect(list.next?.href).toBe("/app/workspaces/ws1/benchmarks/new?benchmarkId=eval-1");
	});

	it("walks through evaluate, recommendation and monitoring", () => {
		const evaluated: WorkspaceBenchmark = {
			...evalBase,
			status: "active",
			modelIds: ["a"],
			datasetId: "d1",
			runs: completedRun,
		};
		let list = buildWorkspaceChecklist("ws1", [evaluated]);
		expect(list.next?.id).toBe("recommendation");
		expect(list.next?.href).toBe("/app/workspaces/ws1/benchmarks/eval-1");

		const approvedModel = {
			...evaluated,
			approvedModel: { modelId: "a", tier: "balanced", acceptedAt: "2024-01-03" },
		};
		list = buildWorkspaceChecklist("ws1", [approvedModel]);
		expect(list.next?.id).toBe("approve_monitor");

		list = buildWorkspaceChecklist("ws1", [{ ...approvedModel, driftWatch: { enabled: true } }]);
		expect(list.next).toBeNull();
		expect(list.completed).toBe(6);
		expect(list.steps.every((s) => s.href === undefined)).toBe(true);
	});
});

describe("approval step", () => {
	const proposed: WorkspaceBenchmark = {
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
		const list = buildWorkspaceChecklist("ws1", [proposed]);
		expect(list.next?.id).toBe("approve_monitor");
		expect(list.next?.ctaLabel).toBe("Review decision");
		expect(list.next?.description).toMatch(/Waiting for a reviewer/);
	});

	it("reopens the recommendation step after a rejection", () => {
		const rejected = {
			...proposed,
			recommendation: { ...proposed.recommendation!, status: "rejected" as const },
		};
		expect(buildWorkspaceChecklist("ws1", [rejected]).next?.id).toBe("recommendation");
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
