import { describe, expect, it } from "vitest";
import {
	FIND_ROUTES,
	datasetsHref,
	benchmarksHref,
	isDatasetsPath,
	isPromptsPath,
	isWorkspacesPath,
	workspaceSectionFromPath,
	workspaceTargetFromPath,
} from "./routes";

describe("FIND_ROUTES", () => {
	it("exposes a top-level datasets route", () => {
		expect(FIND_ROUTES.datasets).toBe("/app/datasets");
	});

	it("exposes the organization prompt library", () => {
		expect(FIND_ROUTES.prompts).toBe("/app/prompts");
		expect(FIND_ROUTES.prompt("p1")).toBe("/app/prompts/p1");
		expect(FIND_ROUTES.promptNew({ presetId: "ws1", returnTo: "/app/workspaces/ws1/quick-compare/new" })).toBe(
			"/app/prompts/new?presetId=ws1&returnTo=%2Fapp%2Fworkspaces%2Fws1%2Fquick-compare%2Fnew",
		);
		expect(FIND_ROUTES.promptsForWorkspace("ws1")).toBe("/app/prompts?workspace=ws1");
	});

	it("builds the hub filter URL", () => {
		expect(FIND_ROUTES.hubWithFilter("active")).toBe("/app/workspaces");
		expect(FIND_ROUTES.hubWithFilter("archived")).toBe("/app/workspaces?filter=archived");
		expect(FIND_ROUTES.hubWithFilter("all")).toBe("/app/workspaces");
	});

	it("builds a hub deep-link to a selected workspace", () => {
		expect(FIND_ROUTES.hubWorkspace("ws1")).toBe("/app/workspaces?workspace=ws1");
		expect(FIND_ROUTES.hubWorkspace("ws1", "archived")).toBe(
			"/app/workspaces?workspace=ws1&filter=archived",
		);
	});

	it("builds workspace-scoped benchmark results", () => {
		expect(FIND_ROUTES.benchmarkResults("ev1", "ws1")).toBe(
			"/app/workspaces/ws1/benchmarks/ev1",
		);
		expect(FIND_ROUTES.benchmarkResults("ev1")).toBe("/app/benchmarks/ev1");
	});
});

describe("scoped hrefs", () => {
	it("benchmarks stay inside a workspace and fall back to the hub", () => {
		expect(benchmarksHref("ws1")).toBe("/app/workspaces/ws1/benchmarks");
		expect(benchmarksHref()).toBe("/app/workspaces");
	});

	it("datasets always stay at the top level", () => {
		expect(datasetsHref()).toBe("/app/datasets");
		expect(datasetsHref("/app/workspaces/ws1")).toBe(
			"/app/datasets?returnTo=%2Fapp%2Fworkspaces%2Fws1",
		);
	});
});

describe("path matchers", () => {
	it("treats workspaces and legacy find/eval deep-links as the workspaces section", () => {
		expect(isWorkspacesPath("/app/workspaces")).toBe(true);
		expect(isWorkspacesPath("/app/workspaces/ws1/benchmarks")).toBe(true);
		expect(isWorkspacesPath("/app/benchmarks/ev1")).toBe(true);
		expect(isWorkspacesPath("/app/datasets")).toBe(false);
	});

	it("treats datasets as its own top-level section", () => {
		expect(isDatasetsPath("/app/datasets")).toBe(true);
		expect(isDatasetsPath("/app/datasets/ds1")).toBe(true);
		expect(isDatasetsPath("/app/workspaces")).toBe(false);
	});

	it("treats prompts as their own top-level section", () => {
		expect(isPromptsPath("/app/prompts")).toBe(true);
		expect(isPromptsPath("/app/prompts/new")).toBe(true);
		expect(isPromptsPath("/app/prompts/p1")).toBe(true);
		expect(isPromptsPath("/app/workspaces/ws1/prompts")).toBe(false);
		expect(isWorkspacesPath("/app/prompts")).toBe(false);
	});
});

describe("workspaceSectionFromPath", () => {
	it("maps workspace routes onto column sections", () => {
		expect(workspaceSectionFromPath("/app/workspaces/ws1")).toBe("overview");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/benchmarks")).toBe("benchmarks");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/benchmarks/ev1")).toBe(
			"benchmarks",
		);
		expect(workspaceSectionFromPath("/app/workspaces/ws1/benchmarks/new")).toBe(
			"benchmarks",
		);
		expect(workspaceSectionFromPath("/app/workspaces/ws1/candidates")).toBe("benchmarks");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/evaluate")).toBe("benchmarks");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/quick-compare")).toBe("quick-compare");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/quick-compare/m1")).toBe("quick-compare");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/datasets")).toBe("overview");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/decisions")).toBe("overview");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/settings")).toBe("settings");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/saved")).toBe("overview");
	});
});

describe("workspaceTargetFromPath", () => {
	it("identifies the open item and the library index", () => {
		expect(workspaceTargetFromPath("/app/workspaces/ws1/benchmarks")).toEqual({
			library: "benchmarks",
		});
		expect(workspaceTargetFromPath("/app/workspaces/ws1/benchmarks/ev1/runs/run1")).toEqual({
			benchmarkId: "ev1",
		});
		expect(workspaceTargetFromPath("/app/workspaces/ws1/benchmarks/new")).toEqual({});
		expect(workspaceTargetFromPath("/app/workspaces/ws1/quick-compare")).toEqual({
			library: "quick-compare",
		});
		expect(workspaceTargetFromPath("/app/workspaces/ws1/quick-compare/m1")).toEqual({
			matchId: "m1",
		});
		expect(workspaceTargetFromPath("/app/workspaces/ws1/quick-compare/new")).toEqual({});
	});
});
