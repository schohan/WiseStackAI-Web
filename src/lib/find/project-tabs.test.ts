import { describe, expect, it } from "vitest";
import { buildProjectTabs, NO_ACCESS_REASON, projectSubTabs, sectionOfPage } from "./project-tabs";

const full = { quickCompare: true, benchmarks: true };

describe("buildProjectTabs", () => {
	it("lists the tabs simplest first, with no lock on any of them", () => {
		const tabs = buildProjectTabs("ws1", full);
		expect(tabs.map((tab) => [tab.id, tab.label, tab.href, tab.available])).toEqual([
			["comparisons", "Model Comparison", "/app/projects/ws1", true],
			["watches", "Watches", "/app/projects/ws1/watches", true],
			["datasets", "Datasets", "/app/projects/ws1/datasets", true],
			["settings", "Settings", "/app/projects/ws1/settings", true],
		]);
	});

	it("keeps a tab the viewer cannot use visible, with the reason", () => {
		const tabs = buildProjectTabs("ws1", { quickCompare: false, benchmarks: false });
		for (const id of ["comparisons", "watches", "datasets"]) {
			expect(tabs.find((tab) => tab.id === id)).toMatchObject({ available: false, reason: NO_ACCESS_REASON });
		}
		expect(tabs.find((tab) => tab.id === "settings")?.available).toBe(true);
	});

	it("opens Model Comparison for someone who can use only one half of it", () => {
		for (const access of [{ quickCompare: true, benchmarks: false }, { quickCompare: false, benchmarks: true }]) {
			expect(buildProjectTabs("ws1", access)[0].available).toBe(true);
		}
	});
});

describe("projectSubTabs", () => {
	it("puts prompts inside Settings", () => {
		expect(projectSubTabs("ws1", "prompts").map((tab) => [tab.label, tab.href])).toEqual([
			["General", "/app/projects/ws1/settings"],
			["Prompts", "/app/projects/ws1/prompts"],
		]);
	});

	it("has none for single-page tabs", () => {
		expect(projectSubTabs("ws1", "overview")).toEqual([]);
		expect(projectSubTabs("ws1", "datasets")).toEqual([]);
		expect(projectSubTabs("ws1", "watches")).toEqual([]);
	});
});

describe("sectionOfPage", () => {
	it("maps each page to its tab", () => {
		expect(sectionOfPage("overview")).toBe("comparisons");
		expect(sectionOfPage("datasets")).toBe("datasets");
		expect(sectionOfPage("prompts")).toBe("settings");
	});
});
