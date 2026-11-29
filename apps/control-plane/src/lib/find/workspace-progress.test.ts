import { describe, expect, it } from "vitest";
import {
	formatWorkspaceCardSummary,
	getBenchmarkProgress,
	getWorkspaceProgress,
	getWorkspaceResumeUrl,
} from "./workspace-progress";
import type { ScenarioWorkspace, WorkspaceBenchmark } from "./types";

const base: ScenarioWorkspace = {
	_id: "ws1",
	name: "Test",
	presetKind: "workspace",
	teamId: "team1",
	visibility: "team",
	createdBy: "user1",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

const evalBase: WorkspaceBenchmark = {
	_id: "eval-1",
	name: "Chat eval",
	scenarioId: "CHAT",
	status: "draft",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

describe("getBenchmarkProgress", () => {
	it("returns proposed while a decision awaits approval, saved once approved", () => {
		const ev: WorkspaceBenchmark = {
			...evalBase,
			status: "completed",
			recommendation: {
				modelId: "m1",
				tier: "balanced",
				status: "proposed",
				proposedAt: "2024-01-02",
				proposedBy: "u1",
			},
		};
		expect(getBenchmarkProgress(ev).stage).toBe("proposed");
		expect(
			getBenchmarkProgress({
				...ev,
				approvedModel: { modelId: "m1", tier: "balanced", acceptedAt: "2024-01-03" },
				recommendation: { ...ev.recommendation!, status: "approved" },
			}).stage,
		).toBe("saved");
	});

	it("returns models_selected when models are saved", () => {
		const ev = { ...evalBase, shortlistedModelIds: ["m1", "m2"] };
		expect(getBenchmarkProgress(ev).stage).toBe("models_selected");
	});

	it("returns evaluated when a run completed", () => {
		const ev = {
			...evalBase,
			status: "active",
			runs: [{ _id: "run-1", status: "completed", createdAt: "", updatedAt: "" }],
		};
		expect(getBenchmarkProgress(ev).stage).toBe("evaluated");
	});

	it("returns saved when approved model exists", () => {
		const ev = {
			...evalBase,
			approvedModel: {
				modelId: "m1",
				tier: "balanced",
				acceptedAt: "2024-01-02T00:00:00.000Z",
			},
		};
		expect(getBenchmarkProgress(ev).stage).toBe("saved");
	});

	it("returns monitoring when drift watch enabled", () => {
		const ev = {
			...evalBase,
			approvedModel: {
				modelId: "m1",
				tier: "balanced",
				acceptedAt: "2024-01-02T00:00:00.000Z",
			},
			driftWatch: { enabled: true },
		};
		expect(getBenchmarkProgress(ev).stage).toBe("monitoring");
	});
});

describe("getWorkspaceProgress", () => {
	it("returns discovering with no benchmarks", () => {
		expect(getWorkspaceProgress(base, []).stage).toBe("discovering");
	});

	it("aggregates from benchmarks", () => {
		const evs = [
			{ ...evalBase, shortlistedModelIds: ["m1"] },
			{
				...evalBase,
				_id: "eval-2",
				approvedModel: {
					modelId: "m2",
					tier: "performance",
					acceptedAt: "2024-01-02T00:00:00.000Z",
				},
			},
		];
		expect(getWorkspaceProgress(base, evs).stage).toBe("saved");
	});
});

describe("formatWorkspaceCardSummary", () => {
	it("describes empty workspace", () => {
		expect(formatWorkspaceCardSummary(base, [])).toBe("No benchmarks yet");
	});

	it("describes benchmark count", () => {
		expect(formatWorkspaceCardSummary(base, [evalBase])).toBe("1 benchmark");
	});

	it("includes running count when applicable", () => {
		const evs = [
			{
				...evalBase,
				runs: [{ _id: "run-1", status: "running", createdAt: "", updatedAt: "" }],
			},
		];
		expect(formatWorkspaceCardSummary(base, evs)).toBe("1 benchmark · 1 running");
	});
});

describe("getWorkspaceResumeUrl", () => {
	it("links to workspace when no benchmarks", () => {
		expect(getWorkspaceResumeUrl(base, [])).toBe("/app/workspaces/ws1");
	});

	it("links to wizard when draft has models selected", () => {
		const evs = [{ ...evalBase, shortlistedModelIds: ["m1"], scenarioId: "sc-1" }];
		expect(getWorkspaceResumeUrl(base, evs)).toContain(
			"/app/workspaces/ws1/benchmarks/new?benchmarkId=eval-1",
		);
	});

	it("links to benchmark detail when a run is active", () => {
		const evs = [
			{
				...evalBase,
				status: "active",
				runs: [{ _id: "run-1", status: "queued", createdAt: "", updatedAt: "" }],
			},
		];
		expect(getWorkspaceResumeUrl(base, evs)).toBe(
			"/app/workspaces/ws1/benchmarks/eval-1",
		);
	});

	it("links to workspace overview when evaluated but idle", () => {
		const evs = [
			{
				...evalBase,
				_id: "eval-abc",
				status: "active",
				runs: [{ _id: "run-1", status: "completed", createdAt: "", updatedAt: "" }],
			},
		];
		expect(getWorkspaceResumeUrl(base, evs)).toBe("/app/workspaces/ws1");
	});
});
