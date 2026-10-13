import { describe, expect, it } from "vitest";
import {
	FIND_ROUTES,
	datasetsHref,
	evaluationsHref,
	isDatasetsPath,
	isWorkspacesPath,
	workspaceSectionFromPath,
} from "./routes";

describe("FIND_ROUTES", () => {
	it("exposes a top-level datasets route", () => {
		expect(FIND_ROUTES.datasets).toBe("/app/datasets");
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

	it("builds workspace-scoped evaluation results", () => {
		expect(FIND_ROUTES.evaluationResults("ev1", "ws1")).toBe(
			"/app/workspaces/ws1/evaluations/ev1",
		);
		expect(FIND_ROUTES.evaluationResults("ev1")).toBe("/app/evaluations/ev1");
	});
});

describe("scoped hrefs", () => {
	it("evaluations stay inside a workspace and fall back to the hub", () => {
		expect(evaluationsHref("ws1")).toBe("/app/workspaces/ws1/evaluations");
		expect(evaluationsHref()).toBe("/app/workspaces");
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

describe("workspaceSectionFromPath", () => {
	it("maps workspace routes onto column sections", () => {
		expect(workspaceSectionFromPath("/app/workspaces/ws1")).toBe("overview");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/evaluations")).toBe("evaluations");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/evaluations/ev1")).toBe(
			"evaluations",
		);
		expect(workspaceSectionFromPath("/app/workspaces/ws1/evaluations/new")).toBe(
			"evaluations",
		);
		expect(workspaceSectionFromPath("/app/workspaces/ws1/candidates")).toBe("evaluations");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/evaluate")).toBe("evaluations");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/model-matcher")).toBe("model-matcher");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/model-matcher/m1")).toBe("model-matcher");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/trials")).toBe("model-matcher");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/trials/tr1")).toBe("model-matcher");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/datasets")).toBe("overview");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/decisions")).toBe("overview");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/settings")).toBe("settings");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/prompts")).toBe("prompts");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/prompts/new")).toBe("prompts");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/prompts/p1")).toBe("prompts");
		expect(workspaceSectionFromPath("/app/workspaces/ws1/saved")).toBe("overview");
	});
});
