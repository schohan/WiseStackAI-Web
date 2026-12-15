import { describe, expect, it } from "vitest";
import {
	formatProjectCardSummary,
	getBenchmarkProgress,
	getProjectProgress,
	getProjectResumeUrl,
} from "./project-progress";
import type { Project, ProjectBenchmark } from "./types";

const base: Project = {
	_id: "ws1",
	name: "Test",
	teamId: "team1",
	visibility: "team",
	createdBy: "user1",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

const evalBase: ProjectBenchmark = {
	_id: "eval-1",
	name: "Chat eval",
	scenarioId: "CHAT",
	status: "draft",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

describe("getBenchmarkProgress", () => {
	it("returns proposed while a decision awaits approval, saved once approved", () => {
		const ev: ProjectBenchmark = {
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

describe("getProjectProgress", () => {
	it("returns discovering with no benchmarks", () => {
		expect(getProjectProgress(base, []).stage).toBe("discovering");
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
		expect(getProjectProgress(base, evs).stage).toBe("saved");
	});
});

describe("formatProjectCardSummary", () => {
	it("describes empty project", () => {
		expect(formatProjectCardSummary(base, [])).toBe("No benchmarks yet");
	});

	it("describes benchmark count", () => {
		expect(formatProjectCardSummary(base, [evalBase])).toBe("1 benchmark");
	});

	it("includes running count when applicable", () => {
		const evs = [
			{
				...evalBase,
				runs: [{ _id: "run-1", status: "running", createdAt: "", updatedAt: "" }],
			},
		];
		expect(formatProjectCardSummary(base, evs)).toBe("1 benchmark · 1 running");
	});
});

describe("getProjectResumeUrl", () => {
	it("links to project when no benchmarks", () => {
		expect(getProjectResumeUrl(base, [])).toBe("/app/projects/ws1");
	});

	it("links to wizard when draft has models selected", () => {
		const evs = [{ ...evalBase, shortlistedModelIds: ["m1"], scenarioId: "sc-1" }];
		expect(getProjectResumeUrl(base, evs)).toContain(
			"/app/projects/ws1/benchmark/new?benchmarkId=eval-1",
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
		expect(getProjectResumeUrl(base, evs)).toBe(
			"/app/projects/ws1/benchmark/eval-1",
		);
	});

	it("links to project overview when evaluated but idle", () => {
		const evs = [
			{
				...evalBase,
				_id: "eval-abc",
				status: "active",
				runs: [{ _id: "run-1", status: "completed", createdAt: "", updatedAt: "" }],
			},
		];
		expect(getProjectResumeUrl(base, evs)).toBe("/app/projects/ws1");
	});
});
