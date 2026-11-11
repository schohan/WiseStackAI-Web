import { describe, expect, it } from "vitest";
import { workspaceNavLinks, workspaceOpenHref } from "./workspace-nav";

const all = { modelMatcher: true, evaluations: true, prompts: true };

describe("workspaceNavLinks", () => {
	it("lists sections without a home page", () => {
		expect(workspaceNavLinks("ws1", all).map((link) => link.label)).toEqual([
			"Model Matcher",
			"Evaluations",
			"Prompts",
		]);
	});

	it("hides sections the org cannot open", () => {
		expect(
			workspaceNavLinks("ws1", { modelMatcher: false, evaluations: false, prompts: false }).map(
				(link) => link.id,
			),
		).toEqual([]);
	});
});

describe("workspaceOpenHref", () => {
	it("opens the first available section", () => {
		expect(workspaceOpenHref("ws1", all)).toBe("/app/workspaces/ws1/model-matcher");
		expect(
			workspaceOpenHref("ws1", { modelMatcher: false, evaluations: true, prompts: true }),
		).toBe("/app/workspaces/ws1/evaluations");
	});

	it("falls back to settings when no workflow is available", () => {
		expect(
			workspaceOpenHref("ws1", { modelMatcher: false, evaluations: false, prompts: false }),
		).toBe("/app/workspaces/ws1/settings");
	});
});
