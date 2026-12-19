import { describe, expect, it } from "vitest";
import type { QuickCompareRecord } from "./quick-compare-api";
import {
	listQuickCompareRuns,
	parseWinnerChoice,
	recordedWinner,
	successfulRunModels,
	unansweredRunModels,
	winnerChoiceKey,
	winnerIsOnCurrentRun,
	winnerKeyFrom,
} from "./quick-compare-runs";

function trial(overrides: Partial<QuickCompareRecord> = {}): QuickCompareRecord {
	return {
		_id: "match",
		projectId: "project",
		categoryId: "text-generation",
		prompt: "second prompt",
		currentRunId: "run-2",
		models: [
			{
				inferenceId: "acme/beta",
				displayName: "Beta",
				providerSlug: "acme",
				rank: 1,
				finalScore: 1,
			},
		],
		outputs: [{ inferenceId: "acme/beta", text: "from the second run" }],
		runs: [
			{
				id: "run-1",
				prompt: "first prompt",
				status: "completed",
				createdAt: "2026-11-09T00:00:00.000Z",
				models: [
					{
						inferenceId: "acme/alpha",
						displayName: "Alpha",
						providerSlug: "acme",
						rank: 1,
						finalScore: 2,
					},
				],
				outputs: [{ inferenceId: "acme/alpha", text: "from the first run" }],
			},
		],
		status: "completed",
		progress: { completed: 1, total: 1 },
		winnerInferenceId: "acme/alpha",
		winnerRunId: "run-1",
		creditsEstimated: 1,
		creditsCharged: 1,
		createdAt: "2026-11-09T01:00:00.000Z",
		...overrides,
	};
}

describe("Quick Compare runs", () => {
	it("numbers finished runs before the latest run and keeps each model's name", () => {
		const runs = listQuickCompareRuns(trial());
		expect(runs.map((run) => run.number)).toEqual([1, 2]);
		expect(runs[0]?.models.map((model) => model.displayName)).toEqual(["Alpha"]);
		expect(runs[1]?.isCurrent).toBe(true);
		expect(runs[1]?.models.map((model) => model.displayName)).toEqual(["Beta"]);
		expect(successfulRunModels(runs[0]!).map((model) => model.inferenceId)).toEqual([
			"acme/alpha",
		]);
	});

	it("points the winner key at the run that produced the selected model", () => {
		const record = trial();
		expect(winnerKeyFrom(record)).toBe(winnerChoiceKey("run-1", "acme/alpha"));
		expect(parseWinnerChoice(winnerKeyFrom(record))).toEqual({
			runId: "run-1",
			inferenceId: "acme/alpha",
		});
		expect(winnerIsOnCurrentRun(record)).toBe(false);
		expect(recordedWinner(record)?.model.displayName).toBe("Alpha");
		expect(recordedWinner(record)?.run.prompt).toBe("first prompt");
	});
});

describe("which models answered", () => {
	const model = (id: string) => ({ inferenceId: id, displayName: id.toUpperCase(), providerSlug: "acme", rank: 1, finalScore: 1 });
	const run = {
		models: ["text", "image", "blank", "failed", "missing"].map(model),
		outputs: [
			{ inferenceId: "text", text: "hello" },
			{ inferenceId: "image", assets: [{ kind: "image" as const, url: "/a.png" }] },
			{ inferenceId: "blank", text: "  " },
			{ inferenceId: "failed", text: "partial", error: "Timed out" },
		],
	};

	it("counts text or files without an error", () => {
		expect(successfulRunModels(run).map((item) => item.inferenceId)).toEqual(["text", "image"]);
	});

	it("says why the others gave nothing to compare", () => {
		expect(unansweredRunModels(run).map((item) => [item.displayName, item.reason])).toEqual([
			["BLANK", "No answer was recorded."],
			["FAILED", "Timed out"],
			["MISSING", "No answer was recorded."],
		]);
	});
});
