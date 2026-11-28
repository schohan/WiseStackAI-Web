import { describe, expect, it } from "vitest";
import {
	computeWorkspaceStats,
	countDriftMonitoredEvaluations,
	formatEvaluationCount,
	formatWorkspaceStatsSubtitle,
	isArchivedWorkspace,
	normalizeWorkspaceListFilter,
	sortWorkspacesForList,
	workspaceHasDriftMonitoring,
	workspaceMatchesFilter,
} from "./workspace-stats";
import type { ScenarioWorkspace, WorkspaceEvaluation } from "./types";

const base: ScenarioWorkspace = {
	_id: "ws1",
	name: "PII Detection",
	presetKind: "workspace",
	teamId: null,
	visibility: "team",
	createdBy: "user1",
	createdAt: "2026-01-01",
	updatedAt: "2026-01-02",
};

const archived: ScenarioWorkspace = {
	...base,
	_id: "ws-archived",
	name: "Old workspace",
	status: "archived",
};

describe("normalizeWorkspaceListFilter", () => {
	it("maps legacy filters to active", () => {
		expect(normalizeWorkspaceListFilter("all")).toBe("active");
		expect(normalizeWorkspaceListFilter("in_progress")).toBe("active");
		expect(normalizeWorkspaceListFilter("saved")).toBe("active");
		expect(normalizeWorkspaceListFilter(undefined)).toBe("active");
	});

	it("preserves archived", () => {
		expect(normalizeWorkspaceListFilter("archived")).toBe("archived");
	});
});

describe("isArchivedWorkspace", () => {
	it("is true only when status is archived", () => {
		expect(isArchivedWorkspace(archived)).toBe(true);
		expect(isArchivedWorkspace(base)).toBe(false);
		expect(isArchivedWorkspace({ ...base, status: "active" })).toBe(false);
	});
});

describe("workspaceMatchesFilter", () => {
	it("shows active workspaces under the active filter", () => {
		expect(workspaceMatchesFilter(base, "active")).toBe(true);
		expect(workspaceMatchesFilter(archived, "active")).toBe(false);
	});

	it("shows archived workspaces only under the archived filter", () => {
		expect(workspaceMatchesFilter(archived, "archived")).toBe(true);
		expect(workspaceMatchesFilter(base, "archived")).toBe(false);
	});
});

describe("computeWorkspaceStats", () => {
	it("counts active and archived workspaces separately", () => {
		const stats = computeWorkspaceStats([
			base,
			{ ...base, _id: "ws2" },
			archived,
		]);
		expect(stats.total).toBe(2);
		expect(stats.archived).toBe(1);
		expect(stats.evaluationCount).toBe(0);
	});

	it("sums evaluation counts across active workspaces", () => {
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

describe("drift monitoring helpers", () => {
	const monitoredEval = {
		_id: "e1",
		driftWatch: { enabled: true },
	} as WorkspaceEvaluation;

	it("detects drift monitoring on evaluations", () => {
		expect(workspaceHasDriftMonitoring([monitoredEval])).toBe(true);
		expect(workspaceHasDriftMonitoring([])).toBe(false);
		expect(countDriftMonitoredEvaluations([monitoredEval, { _id: "e2" } as WorkspaceEvaluation])).toBe(1);
	});
});

describe("sortWorkspacesForList", () => {
	const zeta = { ...base, _id: "zeta", name: "Zeta", updatedAt: "2026-03-01T00:00:00.000Z" };
	const alpha = { ...base, _id: "alpha", name: "alpha", updatedAt: "2026-01-01T00:00:00.000Z" };
	const mid = { ...base, _id: "mid", name: "Middle", updatedAt: "2026-02-01T00:00:00.000Z" };

	it("sorts alphabetically by default", () => {
		expect(sortWorkspacesForList([zeta, mid, alpha]).map((workspace) => workspace._id)).toEqual([
			"alpha",
			"mid",
			"zeta",
		]);
	});

	it("sorts by most recently updated when asked", () => {
		expect(sortWorkspacesForList([alpha, mid, zeta], "recent").map((workspace) => workspace._id)).toEqual([
			"zeta",
			"mid",
			"alpha",
		]);
	});

	it.each(["name-desc", "recent-asc"] as const)(
		"reverses the order with %s when both default sorts agree",
		(mode) => {
			const workspaces = [{ ...alpha, updatedAt: zeta.updatedAt }, { ...zeta, updatedAt: alpha.updatedAt }];
			expect(sortWorkspacesForList(workspaces, mode).map((workspace) => workspace._id)).toEqual([
				"zeta",
				"alpha",
			]);
		},
	);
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
				archived: 0,
				evaluationCount: 5,
			}),
		).toBe("5 evaluations");
	});

	it("returns null when no evaluations", () => {
		expect(
			formatWorkspaceStatsSubtitle({
				total: 2,
				archived: 0,
				evaluationCount: 0,
			}),
		).toBeNull();
	});
});
