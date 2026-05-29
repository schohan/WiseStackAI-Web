import { describe, expect, it } from "vitest";
import {
	FIND_ROUTES,
	evaluationsHref,
	migrateLibraryPath,
	parseWorkspaceHubTab,
} from "./routes";

describe("FIND_ROUTES", () => {
	it("builds hub library tabs", () => {
		expect(FIND_ROUTES.hubLibraryTab("evaluations")).toBe("/app/workspaces?tab=evaluations");
		expect(FIND_ROUTES.hubLibraryTab("datasets")).toBe("/app/workspaces?tab=datasets");
	});

	it("builds workspace-scoped evaluation results", () => {
		expect(FIND_ROUTES.evaluationResults("ev1", "ws1")).toBe(
			"/app/workspaces/ws1/evaluations/ev1",
		);
		expect(FIND_ROUTES.evaluationResults("ev1")).toBe("/app/evaluations/ev1");
	});

	it("evaluationsHref prefers workspace tab when scoped", () => {
		expect(evaluationsHref("ws1")).toBe("/app/workspaces/ws1/evaluations");
		expect(evaluationsHref()).toBe("/app/workspaces?tab=evaluations");
	});
});

describe("migrateLibraryPath", () => {
	it("redirects legacy library paths to workspaces hub", () => {
		const datasets = migrateLibraryPath("/app/datasets", "?view=upload");
		expect(datasets).toMatch(/^\/app\/workspaces\?/);
		expect(new URLSearchParams(datasets!.split("?")[1]).get("tab")).toBe("datasets");
		expect(new URLSearchParams(datasets!.split("?")[1]).get("view")).toBe("upload");

		const evals = migrateLibraryPath("/app/evaluations", "?workspaceId=abc");
		expect(new URLSearchParams(evals!.split("?")[1]).get("tab")).toBe("evaluations");
		expect(new URLSearchParams(evals!.split("?")[1]).get("workspaceId")).toBe("abc");
	});
});

describe("parseWorkspaceHubTab", () => {
	it("parses tab query param", () => {
		expect(parseWorkspaceHubTab("?tab=datasets")).toBe("datasets");
		expect(parseWorkspaceHubTab("")).toBe("workspaces");
	});
});
