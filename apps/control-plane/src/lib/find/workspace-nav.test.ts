import { describe, expect, it } from "vitest";
import { workspaceNavLinks, workspaceOpenHref } from "./workspace-nav";

const all = { quickCompare: true, benchmarks: true };

describe("workspaceNavLinks", () => {
	it("lists sections without a home page", () => {
		expect(workspaceNavLinks("ws1", all).map((link) => link.label)).toEqual([
			"Quick Compares",
			"Benchmarks",
		]);
	});

	it("hides sections the org cannot open", () => {
		expect(
			workspaceNavLinks("ws1", { quickCompare: false, benchmarks: false }).map((link) => link.id),
		).toEqual([]);
	});
});

describe("workspaceOpenHref", () => {
	it("opens the combined item list when either workflow is available", () => {
		expect(workspaceOpenHref("ws1", all)).toBe("/app/workspaces/ws1");
		expect(workspaceOpenHref("ws1", { quickCompare: false, benchmarks: true })).toBe(
			"/app/workspaces/ws1",
		);
	});

	it("falls back to settings when no workflow is available", () => {
		expect(workspaceOpenHref("ws1", { quickCompare: false, benchmarks: false })).toBe(
			"/app/workspaces/ws1/settings",
		);
	});
});
