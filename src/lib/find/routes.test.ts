import { describe, expect, it } from "vitest";
import {
	FIND_ROUTES,
	datasetsHref,
	decisionsHref,
	evaluationsHref,
	isDatasetsPath,
	isWorkspacesPath,
} from "./routes";

describe("FIND_ROUTES", () => {
	it("exposes a top-level datasets route", () => {
		expect(FIND_ROUTES.datasets).toBe("/app/datasets");
	});

	it("builds the hub filter URL", () => {
		expect(FIND_ROUTES.hubWithFilter("all")).toBe("/app/workspaces?filter=all");
		expect(FIND_ROUTES.hubWithFilter("in_progress")).toBe("/app/workspaces");
	});

	it("builds a hub deep-link to a selected workspace", () => {
		expect(FIND_ROUTES.hubWorkspace("ws1")).toBe("/app/workspaces?workspace=ws1");
		expect(FIND_ROUTES.hubWorkspace("ws1", "all")).toBe(
			"/app/workspaces?workspace=ws1&filter=all",
		);
	});

	it("builds workspace-scoped evaluation results", () => {
		expect(FIND_ROUTES.evaluationResults("ev1", "ws1")).toBe(
			"/app/workspaces/ws1/evaluations/ev1",
		);
		expect(FIND_ROUTES.evaluationResults("ev1")).toBe("/app/evaluations/ev1");
	});
});

describe("scoped hrefs", () => {
	it("evaluations/decisions stay inside a workspace, fall back to the hub", () => {
		expect(evaluationsHref("ws1")).toBe("/app/workspaces/ws1/evaluations");
		expect(evaluationsHref()).toBe("/app/workspaces?filter=all");
		expect(decisionsHref("ws1")).toBe("/app/workspaces/ws1/decisions");
		expect(decisionsHref()).toBe("/app/workspaces?filter=all");
	});

	it("datasets are top-level/reusable, workspace-scoped when given an id", () => {
		expect(datasetsHref()).toBe("/app/datasets");
		expect(datasetsHref("ws1")).toBe("/app/workspaces/ws1/datasets");
	});
});

describe("path matchers", () => {
	it("treats workspaces and legacy find/eval deep-links as the workspaces section", () => {
		expect(isWorkspacesPath("/app/workspaces")).toBe(true);
		expect(isWorkspacesPath("/app/workspaces/ws1/evaluations")).toBe(true);
		expect(isWorkspacesPath("/app/evaluations/ev1")).toBe(true);
		expect(isWorkspacesPath("/app/datasets")).toBe(false);
	});

	it("treats datasets as its own top-level section", () => {
		expect(isDatasetsPath("/app/datasets")).toBe(true);
		expect(isDatasetsPath("/app/datasets/ds1")).toBe(true);
		expect(isDatasetsPath("/app/workspaces")).toBe(false);
	});
});
