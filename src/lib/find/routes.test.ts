import { describe, expect, it } from "vitest";
import {
	FIND_ROUTES,
	benchmarksHref,
	isProjectsPath,
	legacyProjectPreviewHref,
	projectSectionFromPath,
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
		expect(FIND_ROUTES.promptNew("ws1", { returnTo: "/app/projects/ws1/shortlist/new" })).toBe(
			"/app/projects/ws1/prompts/new?returnTo=%2Fapp%2Fprojects%2Fws1%2Fshortlist%2Fnew",
		);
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
		expect(href("project=ws1&tab=benchmark")).toBe("/app/projects/ws1/benchmark");
		expect(href("project=ws1&tab=settings")).toBe("/app/projects/ws1/settings");
		expect(href("project=ws1&tab=overview")).toBe("/app/projects/ws1");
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

describe("scoped hrefs", () => {
	it("benchmarks stay inside a project and fall back to the hub", () => {
		expect(benchmarksHref("ws1")).toBe("/app/projects/ws1/benchmark");
		expect(benchmarksHref()).toBe("/app/projects");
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
	it("maps project routes onto stages", () => {
		expect(projectSectionFromPath("/app/projects/ws1")).toBe("overview");
		expect(projectSectionFromPath("/app/projects/ws1/prompt")).toBe("prompt");
		expect(projectSectionFromPath("/app/projects/ws1/shortlist")).toBe("shortlist");
		expect(projectSectionFromPath("/app/projects/ws1/shortlist/m1")).toBe("shortlist");
		expect(projectSectionFromPath("/app/projects/ws1/benchmark")).toBe("benchmark");
		expect(projectSectionFromPath("/app/projects/ws1/benchmark/ev1/runs/r1")).toBe("benchmark");
		expect(projectSectionFromPath("/app/projects/ws1/benchmark/new")).toBe("benchmark");
		expect(projectSectionFromPath("/app/projects/ws1/decide")).toBe("decide");
		expect(projectSectionFromPath("/app/projects/ws1/monitor/")).toBe("monitor");
		expect(projectSectionFromPath("/app/projects/ws1/settings")).toBe("settings");
		expect(projectSectionFromPath("/app/projects/ws1/datasets")).toBe("datasets");
		expect(projectSectionFromPath("/app/projects/ws1/prompts/p1")).toBe("prompt");
	});
});

describe("projectTargetFromPath", () => {
	it("identifies the open item and the library index", () => {
		expect(projectTargetFromPath("/app/projects/ws1/benchmark")).toEqual({
			library: "benchmark",
		});
		expect(projectTargetFromPath("/app/projects/ws1/benchmark/ev1/runs/run1")).toEqual({
			benchmarkId: "ev1",
		});
		expect(projectTargetFromPath("/app/projects/ws1/benchmark/new")).toEqual({});
		expect(projectTargetFromPath("/app/projects/ws1/shortlist")).toEqual({
			library: "shortlist",
		});
		expect(projectTargetFromPath("/app/projects/ws1/shortlist/m1")).toEqual({
			matchId: "m1",
		});
		expect(projectTargetFromPath("/app/projects/ws1/shortlist/new")).toEqual({});
	});
});
