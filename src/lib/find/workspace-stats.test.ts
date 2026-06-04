import { describe, expect, it } from "vitest";
import {
	computeWorkspaceStats,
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
	});
});
