import { describe, expect, it } from "vitest";
import {
	countDriftMonitoredBenchmarks,
	formatBenchmarkCount,
	isArchivedProject,
	normalizeProjectListFilter,
	sortProjectsForList,
	projectHasDriftMonitoring,
	projectMatchesFilter,
} from "./project-stats";
import type { Project, ProjectBenchmark } from "./types";

const base: Project = {
	_id: "ws1",
	name: "PII Detection",
	teamId: null,
	visibility: "team",
	createdBy: "user1",
	createdAt: "2026-01-01",
	updatedAt: "2026-01-02",
};

const archived: Project = {
	...base,
	_id: "ws-archived",
	name: "Old project",
	status: "archived",
};

describe("normalizeProjectListFilter", () => {
	it("maps legacy filters to active", () => {
		expect(normalizeProjectListFilter("all")).toBe("active");
		expect(normalizeProjectListFilter("in_progress")).toBe("active");
		expect(normalizeProjectListFilter("saved")).toBe("active");
		expect(normalizeProjectListFilter(undefined)).toBe("active");
	});

	it("preserves archived", () => {
		expect(normalizeProjectListFilter("archived")).toBe("archived");
	});
});

describe("isArchivedProject", () => {
	it("is true only when status is archived", () => {
		expect(isArchivedProject(archived)).toBe(true);
		expect(isArchivedProject(base)).toBe(false);
		expect(isArchivedProject({ ...base, status: "active" })).toBe(false);
	});
});

describe("projectMatchesFilter", () => {
	it("shows active projects under the active filter", () => {
		expect(projectMatchesFilter(base, "active")).toBe(true);
		expect(projectMatchesFilter(archived, "active")).toBe(false);
	});

	it("shows archived projects only under the archived filter", () => {
		expect(projectMatchesFilter(archived, "archived")).toBe(true);
		expect(projectMatchesFilter(base, "archived")).toBe(false);
	});
});

describe("drift monitoring helpers", () => {
	const monitoredEval = {
		_id: "e1",
		driftWatch: { enabled: true },
	} as ProjectBenchmark;

	it("detects drift monitoring on benchmarks", () => {
		expect(projectHasDriftMonitoring([monitoredEval])).toBe(true);
		expect(projectHasDriftMonitoring([])).toBe(false);
		expect(countDriftMonitoredBenchmarks([monitoredEval, { _id: "e2" } as ProjectBenchmark])).toBe(1);
	});
});

describe("sortProjectsForList", () => {
	const zeta = { ...base, _id: "zeta", name: "Zeta", updatedAt: "2026-03-01T00:00:00.000Z" };
	const alpha = { ...base, _id: "alpha", name: "alpha", updatedAt: "2026-01-01T00:00:00.000Z" };
	const mid = { ...base, _id: "mid", name: "Middle", updatedAt: "2026-02-01T00:00:00.000Z" };

	it("sorts alphabetically by default", () => {
		expect(sortProjectsForList([zeta, mid, alpha]).map((project) => project._id)).toEqual([
			"alpha",
			"mid",
			"zeta",
		]);
	});

	it("sorts by most recently updated when asked", () => {
		expect(sortProjectsForList([alpha, mid, zeta], "recent").map((project) => project._id)).toEqual([
			"zeta",
			"mid",
			"alpha",
		]);
	});

	it.each(["name-desc", "recent-asc"] as const)(
		"reverses the order with %s when both default sorts agree",
		(mode) => {
			const projects = [{ ...alpha, updatedAt: zeta.updatedAt }, { ...zeta, updatedAt: alpha.updatedAt }];
			expect(sortProjectsForList(projects, mode).map((project) => project._id)).toEqual([
				"zeta",
				"alpha",
			]);
		},
	);
});

describe("formatBenchmarkCount", () => {
	it("formats zero, one, and many", () => {
		expect(formatBenchmarkCount(0)).toBe("No benchmarks yet");
		expect(formatBenchmarkCount(1)).toBe("1 benchmark");
		expect(formatBenchmarkCount(3)).toBe("3 benchmarks");
	});
});
