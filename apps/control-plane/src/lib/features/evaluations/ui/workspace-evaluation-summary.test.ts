import { describe, expect, it } from "vitest";
import {
	toRunViewModel,
	toWorkspaceEvaluationViewModel,
} from "./workspace-evaluation-summary";
import type { WorkspaceEvaluation } from "../../../find/types";

const definition: WorkspaceEvaluation = {
	_id: "def-1",
	name: "Support chat eval",
	status: "active",
	shortlistedModelIds: ["m1", "m2"],
	datasetId: "ds-1",
	datasetVersion: 1,
	defaultConfig: { metrics: ["accuracy"], runsPerSample: 1 },
	runs: [
		{
			_id: "run-2",
			status: "completed",
			runTrigger: "manual_rerun",
			createdAt: "2024-02-02T00:00:00.000Z",
			updatedAt: "2024-02-02T00:00:00.000Z",
		},
		{
			_id: "run-1",
			status: "completed",
			runTrigger: "initial",
			createdAt: "2024-02-01T00:00:00.000Z",
			updatedAt: "2024-02-01T00:00:00.000Z",
		},
	],
	createdAt: "2024-01-01T00:00:00.000Z",
	updatedAt: "2024-02-02T00:00:00.000Z",
};

describe("toWorkspaceEvaluationViewModel", () => {
	it("surfaces re-run secondary action for active definitions", () => {
		const view = toWorkspaceEvaluationViewModel("ws-1", definition);
		expect(view.runCount).toBe(2);
		expect(view.secondaryActionLabel).toBe("Re-run");
		expect(view.primaryActionLabel).toBe("View results");
	});

	it("hides re-run while a job is queued or running", () => {
		const view = toWorkspaceEvaluationViewModel("ws-1", {
			...definition,
			runs: [
				{
					_id: "run-live",
					status: "running",
					createdAt: "2024-02-03T00:00:00.000Z",
					updatedAt: "2024-02-03T00:00:00.000Z",
				},
				...definition.runs!,
			],
		});
		expect(view.activeRunCount).toBe(1);
		expect(view.secondaryActionLabel).toBeNull();
		expect(view.primaryActionLabel).toBe("View progress");
	});

	it("opens a copied draft on its saved results and keeps setup editable", () => {
		const view = toWorkspaceEvaluationViewModel("ws-1", {
			...definition,
			status: "draft",
			runs: [definition.runs![1]!],
		});
		expect(view.primaryActionLabel).toBe("View results");
		expect(view.primaryActionHref).toBe(
			"/app/workspaces/ws-1/evaluations/def-1/runs/run-1",
		);
		expect(view.secondaryActionLabel).toBe("Edit setup");
		expect(view.attentionLabel).toBe("Review recommendation");
	});

	it("keeps an unfinished draft on setup", () => {
		const view = toWorkspaceEvaluationViewModel("ws-1", {
			...definition,
			status: "draft",
			datasetId: undefined,
			runs: [],
		});
		expect(view.primaryActionLabel).toBe("Continue setup");
		expect(view.secondaryActionLabel).toBeNull();
		expect(view.attentionLabel).toBe("Ready for dataset");
	});

	it("hides re-run for archived evaluations", () => {
		const view = toWorkspaceEvaluationViewModel("ws-1", {
			...definition,
			status: "archived",
		});
		expect(view.statusLabel).toBe("Archived");
		expect(view.primaryActionLabel).toBe("View evaluation");
		expect(view.secondaryActionLabel).toBeNull();
		expect(view.attentionLabel).toBeNull();
	});

	it("explains a failed run without exposing an internal detail that was not stored", () => {
		const view = toRunViewModel(
			"ws-1",
			"def-1",
			{
				_id: "run-failed",
				status: "failed",
				createdAt: "2024-02-03T00:00:00.000Z",
				updatedAt: "2024-02-03T00:00:00.000Z",
			},
			1,
		);
		expect(view.failureMessage).toMatch(/Internal error/);
		expect(view.failureNeedsCredits).toBe(false);
	});

	it("keeps a credit failure specific", () => {
		const view = toRunViewModel(
			"ws-1",
			"def-1",
			{
				_id: "run-credits",
				status: "failed",
				errorMessage:
					"Insufficient credits for Acme: balance 0, required 12. Please top up or upgrade your plan.",
				createdAt: "2024-02-03T00:00:00.000Z",
				updatedAt: "2024-02-03T00:00:00.000Z",
			},
			1,
		);
		expect(view.failureMessage).toMatch(/Insufficient credits/);
		expect(view.failureNeedsCredits).toBe(true);
	});

	it("links completed run results to run results route", () => {
		const run = {
			...definition.runs![0]!,
			summary: { modelResults: [{ modelId: "m1", scores: { accuracy: 0.8 }, rank: 1 }] },
		};
		const view = toRunViewModel("ws-1", "def-1", run, 1);
		expect(view.primaryActionHref).toBe(
			"/app/workspaces/ws-1/evaluations/def-1/runs/run-2",
		);
		expect(view.triggerLabel).toBe("Manual run");
		expect(view.resultsLabel).toBe("1 model evaluated");
		expect(view.dateLabel).toBeTruthy();
	});

	it("labels copied example runs separately from manual runs", () => {
		const view = toRunViewModel("ws-1", "def-1", { ...definition.runs![0]!, runTrigger: "example_copy" }, 1);
		expect(view.triggerLabel).toBe("Saved example");
	});
});
