import { describe, expect, it } from "vitest";
import { getWorkspaceProgress, getWorkspaceResumeUrl } from "./workspace-progress";
import type { ScenarioWorkspace } from "./types";

const base: ScenarioWorkspace = {
	_id: "ws1",
	name: "PII Detection",
	teamId: null,
	createdAt: "2026-01-01",
	updatedAt: "2026-01-02",
};

describe("getWorkspaceProgress", () => {
	it("returns discovering when no model selection or evaluation", () => {
		expect(getWorkspaceProgress(base).stage).toBe("discovering");
	});

	it("returns models_selected when models are saved", () => {
		const ws = { ...base, shortlistedModelIds: ["m1", "m2"] };
		expect(getWorkspaceProgress(ws).stage).toBe("models_selected");
	});

	it("returns evaluated when last evaluation exists", () => {
		const ws = {
			...base,
			shortlistedModelIds: ["m1"],
			lastEvaluationId: "eval-1",
		};
		expect(getWorkspaceProgress(ws).stage).toBe("evaluated");
	});

	it("returns saved when validated selection exists", () => {
		const ws = {
			...base,
			validatedSelection: {
				evaluationId: "eval-1",
				modelId: "m1",
				tier: "production",
				acceptedAt: "2026-01-03",
			},
		};
		expect(getWorkspaceProgress(ws).stage).toBe("saved");
	});

	it("returns monitoring when drift watch is enabled on a saved model", () => {
		const ws = {
			...base,
			validatedSelection: {
				evaluationId: "eval-1",
				modelId: "m1",
				tier: "balanced",
				acceptedAt: "2026-01-03",
			},
			driftWatch: { enabled: true },
		};
		expect(getWorkspaceProgress(ws).stage).toBe("monitoring");
	});
});

describe("getWorkspaceResumeUrl", () => {
	it("links to candidates when discovering", () => {
		expect(getWorkspaceResumeUrl(base)).toBe("/app/workspaces/ws1/candidates");
	});

	it("links to evaluate when models are selected", () => {
		const ws = { ...base, scenarioId: "sc-1", shortlistedModelIds: ["m1"] };
		expect(getWorkspaceResumeUrl(ws)).toContain("/app/workspaces/ws1/evaluate");
		expect(getWorkspaceResumeUrl(ws)).toContain("modelIds=m1");
	});

	it("links to results when evaluated", () => {
		const ws = { ...base, lastEvaluationId: "eval-abc" };
		expect(getWorkspaceResumeUrl(ws)).toBe(
			"/app/workspaces/ws1/evaluations/eval-abc",
		);
	});

	it("links to saved page when model is saved", () => {
		const ws = {
			...base,
			validatedSelection: {
				evaluationId: "eval-1",
				modelId: "m1",
				tier: "balanced",
				acceptedAt: "2026-01-03",
			},
		};
		expect(getWorkspaceResumeUrl(ws)).toBe("/app/workspaces/ws1/saved");
	});
});
