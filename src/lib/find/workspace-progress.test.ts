import { describe, expect, it } from "vitest";
import {
	formatWorkspaceCardSummary,
	getWorkspaceProgress,
	getWorkspaceResumeUrl,
} from "./workspace-progress";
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
		const progress = getWorkspaceProgress(base);
		expect(progress.stage).toBe("discovering");
		expect(progress.label).toBe("Models");
	});

	it("returns models_selected when models are saved", () => {
		const ws = { ...base, shortlistedModelIds: ["m1", "m2"] };
		const progress = getWorkspaceProgress(ws);
		expect(progress.stage).toBe("models_selected");
		expect(progress.label).toBe("Evaluate");
	});

	it("returns evaluated when last evaluation exists", () => {
		const ws = {
			...base,
			shortlistedModelIds: ["m1"],
			lastEvaluationId: "eval-1",
		};
		const progress = getWorkspaceProgress(ws);
		expect(progress.stage).toBe("evaluated");
		expect(progress.label).toBe("Results");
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
		const progress = getWorkspaceProgress(ws);
		expect(progress.stage).toBe("saved");
		expect(progress.label).toBe("Saved");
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
		const progress = getWorkspaceProgress(ws);
		expect(progress.stage).toBe("monitoring");
		expect(progress.label).toBe("Saved");
	});
});

describe("formatWorkspaceCardSummary", () => {
	it("describes model selection state", () => {
		expect(formatWorkspaceCardSummary(base)).toBe("No models selected");
		expect(formatWorkspaceCardSummary({ ...base, shortlistedModelIds: ["m1", "m2"] })).toBe(
			"2 models selected",
		);
	});

	it("describes evaluation and saved state", () => {
		expect(
			formatWorkspaceCardSummary({
				...base,
				shortlistedModelIds: ["m1"],
				lastEvaluationId: "eval-1",
			}),
		).toBe("1 model · evaluation run");
		const saved = {
			...base,
			validatedSelection: {
				evaluationId: "eval-1",
				modelId: "m1",
				tier: "production",
				acceptedAt: "2026-01-03",
			},
		};
		expect(formatWorkspaceCardSummary(saved)).toBe("production");
		expect(
			formatWorkspaceCardSummary({ ...saved, driftWatch: { enabled: true } }),
		).toBe("production · monitoring");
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
