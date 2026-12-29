import { describe, expect, it } from "vitest";
import {
	FIND_ROUTES,
	legacyBenchmarkHref,
	isProjectsPath,
	legacyProjectPreviewHref,
	legacyProjectStageHref,
	projectSectionFromPath,
	projectSectionHref,
	projectTargetFromPath,
} from "./routes";

describe("FIND_ROUTES", () => {
	it("puts datasets inside the project", () => {
		expect(FIND_ROUTES.projectDatasets("ws1")).toBe("/app/projects/ws1/datasets");
		expect(FIND_ROUTES.projectDatasets("ws1", { dataset: "ds1" })).toBe("/app/projects/ws1/datasets?dataset=ds1");
		expect(FIND_ROUTES.projectDetailTab("ws1", "datasets")).toBe("/app/projects/ws1/datasets");
	});

	it("puts prompts inside the project", () => {
		expect(FIND_ROUTES.prompt("ws1", "p1")).toBe("/app/projects/ws1/prompts/p1");
		expect(FIND_ROUTES.promptNew("ws1")).toBe("/app/projects/ws1/prompts/new");
		expect(FIND_ROUTES.promptNew("ws1", { returnTo: "/app/projects/ws1/compare/new" })).toBe(
			"/app/projects/ws1/prompts/new?returnTo=%2Fapp%2Fprojects%2Fws1%2Fcompare%2Fnew",
		);
	});

	it("puts comparisons on the project home and under /compare", () => {
		expect(FIND_ROUTES.projectQuickCompare("ws1")).toBe("/app/projects/ws1");
		expect(FIND_ROUTES.projectQuickCompareNew("ws1")).toBe("/app/projects/ws1/compare/new");
		expect(FIND_ROUTES.projectQuickCompareDetail("ws1", "m1")).toBe("/app/projects/ws1/compare/m1");
		expect(FIND_ROUTES.projectWatches("ws1")).toBe("/app/projects/ws1/watches");
		expect(FIND_ROUTES.driftAlert({ id: "a1", projectId: "ws1" })).toBe("/app/projects/ws1/watches?driftAlert=a1");
		expect(FIND_ROUTES.driftAlert({ id: "a1" })).toBe("/app/projects");
		expect(FIND_ROUTES.projectPrompts("ws1")).toBe("/app/projects/ws1/prompts");
	});

	it("sends retired stage URLs to where they moved, keeping the query", () => {
		expect(legacyProjectStageHref("ws1", "shortlist")).toBe("/app/projects/ws1");
		expect(legacyProjectStageHref("ws1", "shortlist", "", "?view=archived")).toBe("/app/projects/ws1?view=archived");
		expect(legacyProjectStageHref("ws1", "shortlist", "new", "?scenarioId=DOC_QA")).toBe(
			"/app/projects/ws1/compare/new?scenarioId=DOC_QA",
		);
		expect(legacyProjectStageHref("ws1", "shortlist", "m1/")).toBe("/app/projects/ws1/compare/m1");
		expect(legacyProjectStageHref("ws1", "monitor")).toBe("/app/projects/ws1/watches");
		expect(legacyProjectStageHref("ws1", "prompt")).toBe("/app/projects/ws1/prompts");
		expect(legacyProjectStageHref("a/b", "monitor")).toBe("/app/projects/a%2Fb/watches");
		expect(legacyProjectStageHref("ws1", "decide")).toBe("/app/projects/ws1");
		expect(legacyProjectStageHref("ws1", "watches")).toBeNull();
	});

	it("builds the hub filter URL", () => {
		expect(FIND_ROUTES.hubWithFilter("active")).toBe("/app/projects");
		expect(FIND_ROUTES.hubWithFilter("archived")).toBe("/app/projects?filter=archived");
		expect(FIND_ROUTES.hubWithFilter("all")).toBe("/app/projects");
	});

	it("sends a retired ?project= preview link to the project page", () => {
		const href = (query: string) => legacyProjectPreviewHref(new URLSearchParams(query));
		expect(href("project=ws1")).toBe("/app/projects/ws1");
		expect(href("project=ws1&filter=archived")).toBe("/app/projects/ws1");
		expect(href("project=ws1&tab=benchmark")).toBe("/app/projects/ws1");
		expect(href("project=ws1&tab=settings")).toBe("/app/projects/ws1/settings");
		expect(href("project=ws1&tab=overview")).toBe("/app/projects/ws1");
		expect(href("project=ws1&tab=shortlist")).toBe("/app/projects/ws1");
		expect(href("project=ws1&tab=monitor")).toBe("/app/projects/ws1/watches");
		expect(href("project=ws1&tab=prompt")).toBe("/app/projects/ws1/prompts");
		expect(href("project=ws1&tab=nope")).toBe("/app/projects/ws1");
		expect(href("project=a/b")).toBe("/app/projects/a%2Fb");
		expect(href("filter=archived")).toBeNull();
		expect(href("project=")).toBeNull();
	});

	it("builds project-scoped benchmark results", () => {
		expect(FIND_ROUTES.benchmarkResults("ev1", "ws1")).toBe(
			"/app/projects/ws1/benchmark/ev1",
		);
		expect(FIND_ROUTES.benchmarkResults("ev1")).toBe("/app/benchmarks/ev1");
	});
});

describe("legacyBenchmarkHref", () => {
	it("sends the retired Benchmarks list and setup to Model Comparison", () => {
		expect(legacyBenchmarkHref("ws1", "list")).toBe("/app/projects/ws1?show=tests");
		expect(legacyBenchmarkHref("ws1", "list", "?view=attention")).toBe("/app/projects/ws1?show=tests");
		expect(legacyBenchmarkHref("ws1", "list", "?view=archived")).toBe("/app/projects/ws1?view=archived");
		expect(legacyBenchmarkHref("ws1", "new")).toBe("/app/projects/ws1/compare/dataset");
		expect(legacyBenchmarkHref("ws1", "new", "?benchmarkId=b1")).toBe("/app/projects/ws1/compare/dataset?benchmarkId=b1");
		expect(legacyBenchmarkHref("a/b", "new")).toBe("/app/projects/a%2Fb/compare/dataset");
	});
});

describe("path matchers", () => {
	it("treats projects and legacy find/eval deep-links as the projects section", () => {
		expect(isProjectsPath("/app/projects")).toBe(true);
		expect(isProjectsPath("/app/projects/ws1/benchmark")).toBe(true);
		expect(isProjectsPath("/app/benchmarks/ev1")).toBe(true);
		expect(isProjectsPath("/app/projects/ws1/datasets")).toBe(true);
		expect(isProjectsPath("/app/registry")).toBe(false);
	});
});

describe("projectSectionFromPath", () => {
	it("maps project routes onto the four tabs", () => {
		expect(projectSectionFromPath("/app/projects/ws1")).toBe("comparisons");
		expect(projectSectionFromPath("/app/projects/ws1/compare/new")).toBe("comparisons");
		expect(projectSectionFromPath("/app/projects/ws1/compare/m1")).toBe("comparisons");
		expect(projectSectionFromPath("/app/projects/ws1/watches/")).toBe("watches");
		expect(projectSectionFromPath("/app/projects/ws1/benchmark")).toBe("comparisons");
		expect(projectSectionFromPath("/app/projects/ws1/benchmark/ev1/runs/r1")).toBe("comparisons");
		expect(projectSectionFromPath("/app/projects/ws1/datasets")).toBe("datasets");
		expect(projectSectionFromPath("/app/projects/ws1/settings")).toBe("settings");
		expect(projectSectionFromPath("/app/projects/ws1/prompts")).toBe("settings");
		expect(projectSectionFromPath("/app/projects/ws1/prompts/p1")).toBe("settings");
	});
});

describe("projectTargetFromPath", () => {
	it("identifies the open item", () => {
		expect(projectTargetFromPath("/app/projects/ws1/benchmark/ev1/runs/run1")).toEqual({
			benchmarkId: "ev1",
		});
		expect(projectTargetFromPath("/app/projects/ws1/benchmark/new")).toEqual({});
		expect(projectTargetFromPath("/app/projects/ws1/compare/dataset")).toEqual({});
		expect(projectTargetFromPath("/app/projects/ws1/compare/m1")).toEqual({
			matchId: "m1",
		});
		expect(projectTargetFromPath("/app/projects/ws1/compare/new")).toEqual({});
	});
});

describe("projectSectionHref", () => {
	it("keeps the section when switching project", () => {
		expect(projectSectionHref("/app/projects/a/watches", "b")).toBe("/app/projects/b/watches");
		expect(projectSectionHref("/app/projects/a/settings", "b")).toBe("/app/projects/b/settings");
		expect(projectSectionHref("/app/projects/a/datasets?dataset=d1", "b")).toBe("/app/projects/b/datasets");
	});

	it("goes to the list from a page inside a section", () => {
		expect(projectSectionHref("/app/projects/a/benchmark/x/runs/r", "b")).toBe("/app/projects/b");
		expect(projectSectionHref("/app/projects/a/prompts/p1", "b")).toBe("/app/projects/b/prompts");
		expect(projectSectionHref("/app/projects/a/compare/c1", "b")).toBe("/app/projects/b");
	});

	it("goes to the project home from its home or an unknown page", () => {
		expect(projectSectionHref("/app/projects/a", "b")).toBe("/app/projects/b");
		expect(projectSectionHref("/app/projects/a/shortlist/s1", "b")).toBe("/app/projects/b");
		expect(projectSectionHref("/app/projects/a/monitor", "b")).toBe("/app/projects/b/watches");
	});
});
