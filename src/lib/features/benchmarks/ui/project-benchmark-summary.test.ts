import { describe, expect, it } from "vitest";
import {
	sortProjectBenchmarkViewModels,
	toRunViewModel,
	toProjectBenchmarkViewModel,
} from "./project-benchmark-summary";
import type { ProjectBenchmark } from "../../../find/types";

const definition: ProjectBenchmark = {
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

describe("toProjectBenchmarkViewModel", () => {
	it("surfaces re-run secondary action for active definitions", () => {
		const view = toProjectBenchmarkViewModel("ws-1", definition);
		expect(view.runCount).toBe(2);
		expect(view.secondaryActionLabel).toBe("Re-run");
		expect(view.primaryActionLabel).toBe("View results");
	});

	it("hides re-run while a job is queued or running", () => {
		const view = toProjectBenchmarkViewModel("ws-1", {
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
		const view = toProjectBenchmarkViewModel("ws-1", {
			...definition,
			status: "draft",
			runs: [definition.runs![1]!],
		});
		expect(view.primaryActionLabel).toBe("View results");
		expect(view.primaryActionHref).toBe(
			"/app/projects/ws-1/benchmark/def-1/runs/run-1",
		);
		expect(view.secondaryActionLabel).toBe("Edit setup");
		expect(view.attentionLabel).toBe("Review recommendation");
	});

	it("says a run's submitted model is awaiting approval, not waiting for review", () => {
		const [latest, ...rest] = definition.runs!;
		const view = toProjectBenchmarkViewModel("ws-1", {
			...definition,
			runs: [
				{ ...latest!, status: "completed", recommendation: { modelId: "m1", tier: "performance", status: "proposed", proposedAt: "2026-12-17T10:00:00Z", proposedBy: "u1" } },
				...rest,
			],
		});
		expect(view.attentionLabel).toBe("Awaiting approval");
	});

	it("keeps an unfinished draft on setup", () => {
		const view = toProjectBenchmarkViewModel("ws-1", {
			...definition,
			status: "draft",
			datasetId: undefined,
			runs: [],
		});
		expect(view.primaryActionLabel).toBe("Continue setup");
		expect(view.secondaryActionLabel).toBeNull();
		expect(view.attentionLabel).toBe("Ready for dataset");
	});

	it("hides re-run for archived benchmarks", () => {
		const view = toProjectBenchmarkViewModel("ws-1", {
			...definition,
			status: "archived",
		});
		expect(view.statusLabel).toBe("Archived");
		expect(view.primaryActionLabel).toBe("View benchmark");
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
			"/app/projects/ws-1/benchmark/def-1/runs/run-2",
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

describe("sortProjectBenchmarkViewModels", () => {
	const at = (id: string, updatedAt: string, patch: Partial<ProjectBenchmark>) =>
		toProjectBenchmarkViewModel("ws-1", { ...definition, _id: id, updatedAt, ...patch });
	const run = (status: string) => ({ _id: `run-${status}`, status, createdAt: "2024-03-01T00:00:00.000Z", updatedAt: "2024-03-01T00:00:00.000Z" });

	it("puts benchmarks that need the user ahead of settled ones, newest first within each group", () => {
		const settled = at("settled", "2024-03-09T00:00:00.000Z", { approvedModel: { modelId: "m1", tier: "balanced", acceptedAt: "2024-03-01T00:00:00.000Z" } as ProjectBenchmark["approvedModel"] });
		const review = at("review", "2024-03-08T00:00:00.000Z", {});
		const draft = at("draft", "2024-03-07T00:00:00.000Z", { status: "draft", runs: [] });
		const running = at("running", "2024-03-06T00:00:00.000Z", { runs: [run("running")] });
		const failed = at("failed", "2024-03-05T00:00:00.000Z", { runs: [run("failed")] });

		const order = sortProjectBenchmarkViewModels([settled, review, draft, running, failed]).map((view) => view.benchmark._id);

		expect(order).toEqual(["failed", "running", "draft", "review", "settled"]);
	});
});
