import { describe, expect, it } from "vitest";
import {
	sortWorkspaceEvaluationViewModels,
	summarizeWorkspaceEvaluations,
	toWorkspaceEvaluationViewModel,
} from "./workspace-evaluation-summary";
import type { WorkspaceEvaluation } from "./types";

const baseEvaluation: WorkspaceEvaluation = {
	_id: "eval-1",
	name: "Support chat",
	scenarioId: "CHAT_SUPPORT",
	status: "draft",
	createdAt: "2026-01-01T00:00:00.000Z",
	updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("toWorkspaceEvaluationViewModel", () => {
	it("sends empty drafts to the evaluation wizard", () => {
		const view = toWorkspaceEvaluationViewModel("ws1", baseEvaluation);

		expect(view.primaryActionLabel).toBe("Continue setup");
		expect(view.primaryActionHref).toBe(
			"/app/workspaces/ws1/evaluations/new?evaluationId=eval-1&scenarioId=CHAT_SUPPORT",
		);
		expect(view.attentionLabel).toBe("Needs model shortlist");
	});

	it("sends drafts with models to the evaluation wizard", () => {
		const view = toWorkspaceEvaluationViewModel("ws1", {
			...baseEvaluation,
			shortlistedModelIds: ["m1", "m2"],
		});

		expect(view.primaryActionLabel).toBe("Attach dataset & run");
		expect(view.primaryActionHref).toContain("/app/workspaces/ws1/evaluations/new");
		expect(view.modelsLabel).toBe("2 models");
	});

	it("summarizes completed evaluations with report and drift state", () => {
		const view = toWorkspaceEvaluationViewModel("ws1", {
			...baseEvaluation,
			status: "completed",
			datasetId: "ds1",
			datasetVersion: 3,
			summary: { modelResults: [{ modelId: "m1", rank: 1, scores: {} }] },
			recommendations: { recommendations: [{ tier: "balanced" }] },
			championSelection: {
				modelId: "m1",
				tier: "balanced",
				acceptedAt: "2026-01-02T00:00:00.000Z",
			},
			driftWatch: { enabled: true, types: ["pricing", "workload"] },
		});

		expect(view.datasetLabel).toBe("Dataset v3");
		expect(view.resultsLabel).toBe("1 result");
		expect(view.reportLabel).toBe("1 recommendation");
		expect(view.driftLabel).toBe("Monitoring 2 signals");
		expect(view.primaryActionLabel).toBe("Review drift");
	});
});

describe("summarizeWorkspaceEvaluations", () => {
	it("counts workspace-level evaluation states", () => {
		const stats = summarizeWorkspaceEvaluations([
			baseEvaluation,
			{ ...baseEvaluation, _id: "eval-2", status: "running" },
			{
				...baseEvaluation,
				_id: "eval-3",
				status: "completed",
				championSelection: {
					modelId: "m1",
					tier: "performance",
					acceptedAt: "2026-01-02T00:00:00.000Z",
				},
				driftWatch: { enabled: true },
			},
		]);

		expect(stats).toMatchObject({
			total: 3,
			drafts: 1,
			running: 1,
			completed: 1,
			champions: 1,
			monitored: 1,
		});
		expect(stats.needsAttention).toBeGreaterThan(0);
	});
});

describe("sortWorkspaceEvaluationViewModels", () => {
	it("puts actionable evaluations before completed history", () => {
		const sorted = sortWorkspaceEvaluationViewModels([
			toWorkspaceEvaluationViewModel("ws1", {
				...baseEvaluation,
				_id: "done",
				status: "completed",
			}),
			toWorkspaceEvaluationViewModel("ws1", {
				...baseEvaluation,
				_id: "failed",
				status: "failed",
			}),
			toWorkspaceEvaluationViewModel("ws1", {
				...baseEvaluation,
				_id: "draft",
				status: "draft",
			}),
		]);

		expect(sorted.map((view) => view.evaluation._id)).toEqual([
			"failed",
			"draft",
			"done",
		]);
	});
});
