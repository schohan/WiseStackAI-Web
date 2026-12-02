import { describe, expect, it } from "vitest";
import { projectNavLinks, projectOpenHref } from "./project-nav";

const all = { quickCompare: true, benchmarks: true };

describe("projectNavLinks", () => {
	it("lists sections without a home page", () => {
		expect(projectNavLinks("ws1", all).map((link) => link.label)).toEqual([
			"Shortlist",
			"Benchmark",
		]);
	});

	it("hides sections the org cannot open", () => {
		expect(
			projectNavLinks("ws1", { quickCompare: false, benchmarks: false }).map((link) => link.id),
		).toEqual([]);
	});
});

describe("projectOpenHref", () => {
	it("opens the combined item list when either workflow is available", () => {
		expect(projectOpenHref("ws1", all)).toBe("/app/projects/ws1");
		expect(projectOpenHref("ws1", { quickCompare: false, benchmarks: true })).toBe(
			"/app/projects/ws1",
		);
	});

	it("still opens the overview when no workflow is available, where stages show as locked", () => {
		expect(projectOpenHref("ws1", { quickCompare: false, benchmarks: false })).toBe("/app/projects/ws1");
	});
});
