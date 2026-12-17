import { describe, expect, it } from "vitest";
import { buildProjectTabs, NO_ACCESS_REASON, projectSubTabs, sectionOfPage } from "./project-tabs";

const full = { quickCompare: true, benchmarks: true };

describe("buildProjectTabs", () => {
	it("lists the tabs simplest first, with no lock on any of them", () => {
		const tabs = buildProjectTabs("ws1", full);
		expect(tabs.map((tab) => [tab.id, tab.label, tab.href, tab.available])).toEqual([
			["comparisons", "Comparisons", "/app/projects/ws1", true],
			["watches", "Watches", "/app/projects/ws1/watches", true],
			["benchmarks", "Benchmarks", "/app/projects/ws1/benchmark", true],
			["settings", "Settings", "/app/projects/ws1/settings", true],
		]);
		expect(tabs.find((tab) => tab.id === "benchmarks")?.badge).toBe("Advanced");
	});

	it("keeps a tab the viewer cannot use visible, with the reason", () => {
		const tabs = buildProjectTabs("ws1", { quickCompare: false, benchmarks: false });
		for (const id of ["comparisons", "watches", "benchmarks"]) {
			expect(tabs.find((tab) => tab.id === id)).toMatchObject({ available: false, reason: NO_ACCESS_REASON });
		}
		expect(tabs.find((tab) => tab.id === "settings")?.available).toBe(true);
	});
});

describe("projectSubTabs", () => {
	it("puts datasets inside Benchmarks", () => {
		expect(projectSubTabs("ws1", "datasets").map((tab) => [tab.label, tab.href])).toEqual([
			["Benchmarks", "/app/projects/ws1/benchmark"],
			["Datasets", "/app/projects/ws1/datasets"],
		]);
	});

	it("puts prompts inside Settings", () => {
		expect(projectSubTabs("ws1", "prompts").map((tab) => [tab.label, tab.href])).toEqual([
			["General", "/app/projects/ws1/settings"],
			["Prompts", "/app/projects/ws1/prompts"],
		]);
	});

	it("has none for single-page tabs", () => {
		expect(projectSubTabs("ws1", "overview")).toEqual([]);
		expect(projectSubTabs("ws1", "watches")).toEqual([]);
	});
});

describe("sectionOfPage", () => {
	it("maps each page to its tab", () => {
		expect(sectionOfPage("overview")).toBe("comparisons");
		expect(sectionOfPage("datasets")).toBe("benchmarks");
		expect(sectionOfPage("prompts")).toBe("settings");
	});
});
