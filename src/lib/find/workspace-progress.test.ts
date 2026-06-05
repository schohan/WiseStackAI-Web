import { describe, expect, it } from "vitest";
import {
	formatWorkspaceCardSummary,
	getEvaluationProgress,
	getWorkspaceProgress,
	getWorkspaceResumeUrl,
} from "./workspace-progress";
import type { ScenarioWorkspace, WorkspaceEvaluation } from "./types";

const base: ScenarioWorkspace = {
	_id: "ws1",
	name: "Test",
	presetKind: "workspace",
	teamId: "team1",
	visibility: "team",
	createdBy: "user1",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

const evalBase: WorkspaceEvaluation = {
	_id: "eval-1",
	name: "Chat eval",
	scenarioId: "CHAT",
	status: "draft",
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-01-01T00:00:00.000Z",
};

describe("getEvaluationProgress", () => {
	it("returns models_selected when models are saved", () => {
		const ev = { ...evalBase, shortlistedModelIds: ["m1", "m2"] };
		expect(getEvaluationProgress(ev).stage).toBe("models_selected");
	});

	it("returns evaluated when completed", () => {
		const ev = { ...evalBase, status: "completed" };
		expect(getEvaluationProgress(ev).stage).toBe("evaluated");
	});

	it("returns saved when champion exists", () => {
		const ev = {
			...evalBase,
			championSelection: {
				modelId: "m1",
				tier: "balanced",
				acceptedAt: "2024-01-02T00:00:00.000Z",
			},
		};
		expect(getEvaluationProgress(ev).stage).toBe("saved");
	});

	it("returns monitoring when drift watch enabled", () => {
		const ev = {
			...evalBase,
			championSelection: {
				modelId: "m1",
				tier: "balanced",
				acceptedAt: "2024-01-02T00:00:00.000Z",
			},
			driftWatch: { enabled: true },
		};
		expect(getEvaluationProgress(ev).stage).toBe("monitoring");
	});
});

describe("getWorkspaceProgress", () => {
	it("returns discovering with no evaluations", () => {
		expect(getWorkspaceProgress(base, []).stage).toBe("discovering");
	});

	it("aggregates from evaluations", () => {
		const evs = [
			{ ...evalBase, shortlistedModelIds: ["m1"] },
			{
				...evalBase,
				_id: "eval-2",
				championSelection: {
					modelId: "m2",
					tier: "performance",
					acceptedAt: "2024-01-02T00:00:00.000Z",
				},
			},
		];
		expect(getWorkspaceProgress(base, evs).stage).toBe("saved");
	});
});

describe("formatWorkspaceCardSummary", () => {
	it("describes empty workspace", () => {
		expect(formatWorkspaceCardSummary(base, [])).toBe("No evaluations yet");
	});

	it("describes evaluation count", () => {
		expect(formatWorkspaceCardSummary(base, [evalBase])).toBe("1 evaluation");
	});

	it("includes running count when applicable", () => {
		const evs = [
			evalBase,
			{ ...evalBase, _id: "eval-2", status: "running" as const },
		];
		expect(formatWorkspaceCardSummary(base, evs)).toBe("2 evaluations · 1 running");
	});
});

describe("getWorkspaceResumeUrl", () => {
	it("links to workspace when no evaluations", () => {
		expect(getWorkspaceResumeUrl(base, [])).toBe("/app/workspaces/ws1");
	});

	it("links to candidates when draft has models selected", () => {
		const evs = [{ ...evalBase, shortlistedModelIds: ["m1"], scenarioId: "sc-1" }];
		expect(getWorkspaceResumeUrl(base, evs)).toContain(
			"/app/workspaces/ws1/candidates?evaluationId=eval-1",
		);
	});

	it("links to evaluate when models are selected on a non-draft evaluation", () => {
		const evs = [
			{
				...evalBase,
				status: "queued",
				shortlistedModelIds: ["m1"],
				scenarioId: "sc-1",
			},
		];
		expect(getWorkspaceResumeUrl(base, evs)).toContain("/app/workspaces/ws1/evaluate");
	});

	it("links to results when evaluated", () => {
		const evs = [{ ...evalBase, _id: "eval-abc", status: "completed" }];
		expect(getWorkspaceResumeUrl(base, evs)).toBe(
			"/app/workspaces/ws1/evaluations/eval-abc",
		);
	});
});
