import { describe, expect, it } from "vitest";
import {
	computeWorkspaceStats,
	formatEvaluationCount,
	formatWorkspaceStatsSubtitle,
	isArchivedWorkspace,
	workspaceMatchesFilter,
} from "./workspace-stats";
import type { ScenarioWorkspace } from "./types";

const base: ScenarioWorkspace = {
	_id: "ws1",
	name: "PII Detection",
	teamId: null,
	createdAt: "2026-01-01",
	updatedAt: "2026-01-02",
};

const archived: ScenarioWorkspace = {
	...base,
	_id: "ws-archived",
	name: "Old workspace",
	status: "archived",
};

describe("isArchivedWorkspace", () => {
	it("is true only when status is archived", () => {
		expect(isArchivedWorkspace(archived)).toBe(true);
		expect(isArchivedWorkspace(base)).toBe(false);
		expect(isArchivedWorkspace({ ...base, status: "active" })).toBe(false);
	});
});

describe("workspaceMatchesFilter", () => {
	it("hides archived workspaces from in_progress, all, and saved", () => {
		expect(workspaceMatchesFilter(archived, "in_progress")).toBe(false);
		expect(workspaceMatchesFilter(archived, "all")).toBe(false);
		expect(workspaceMatchesFilter(archived, "saved")).toBe(false);
	});

	it("shows archived workspaces only under the archived filter", () => {
		expect(workspaceMatchesFilter(archived, "archived")).toBe(true);
		expect(workspaceMatchesFilter(base, "archived")).toBe(false);
	});

	it("keeps active workspaces in the all view", () => {
		expect(workspaceMatchesFilter(base, "all")).toBe(true);
	});
});

describe("computeWorkspaceStats", () => {
	it("excludes archived workspaces from totals", () => {
		const stats = computeWorkspaceStats([
			base,
			{ ...base, _id: "ws2" },
			archived,
		]);
		expect(stats.total).toBe(2);
		expect(stats.inProgress).toBe(2);
		expect(stats.evaluationCount).toBe(0);
	});

	it("sums evaluation counts across workspaces", () => {
		const stats = computeWorkspaceStats(
			[base, { ...base, _id: "ws2" }],
			{
				ws1: [{ _id: "e1" } as never, { _id: "e2" } as never],
				ws2: [{ _id: "e3" } as never],
			},
		);
		expect(stats.evaluationCount).toBe(3);
	});
});

describe("formatEvaluationCount", () => {
	it("formats zero, one, and many", () => {
		expect(formatEvaluationCount(0)).toBe("No evaluations yet");
		expect(formatEvaluationCount(1)).toBe("1 evaluation");
		expect(formatEvaluationCount(3)).toBe("3 evaluations");
	});
});

describe("formatWorkspaceStatsSubtitle", () => {
	it("returns evaluation count when present", () => {
		expect(
			formatWorkspaceStatsSubtitle({
				total: 2,
				evaluationCount: 5,
				inProgress: 1,
				saved: 1,
				monitoring: 0,
			}),
		).toBe("5 evaluations");
	});

	it("returns null when no evaluations", () => {
		expect(
			formatWorkspaceStatsSubtitle({
				total: 2,
				evaluationCount: 0,
				inProgress: 2,
				saved: 0,
				monitoring: 0,
			}),
		).toBeNull();
	});
});
