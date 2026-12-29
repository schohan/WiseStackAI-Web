import { describe, expect, it } from "vitest";
import {
	comparisonTests,
	datasetScores,
	datasetTestName,
	promptTakesCases,
	savedPromptOf,
	scoringSentence,
	startingTicks,
	testCandidates,
} from "./comparison-dataset-test";
import type { ProjectBenchmark } from "./find/types";
import type { QuickCompareRecord } from "./quick-compare-api";

const model = (id: string) => ({ inferenceId: id, displayName: id.toUpperCase(), providerSlug: "p", rank: 1, finalScore: 0 });
const answer = (id: string) => ({ inferenceId: id, text: "Hi" });
const trial = (over: Partial<QuickCompareRecord> = {}) => ({
	_id: "q1", prompt: "Hello", status: "completed",
	models: [model("a"), model("b"), model("c")],
	outputs: [answer("a"), answer("b"), { inferenceId: "c", error: "Timed out" }],
	...over,
}) as unknown as QuickCompareRecord;

describe("models offered for a dataset test", () => {
	it("lists models that answered, finalists first, with ones kept from an earlier run", () => {
		const earlier = { id: "r1", models: [model("z")], outputs: [answer("z")] };
		const list = testCandidates(trial({ finalistInferenceIds: ["b", "z", "deleted"], runs: [earlier] as never }));
		expect(list.map((item) => [item.displayName, item.finalist])).toEqual([["B", true], ["Z", true], ["A", false]]);
	});

	it("ticks every finalist, else the choice, else the leader", () => {
		const none = testCandidates(trial());
		expect(startingTicks(testCandidates(trial({ finalistInferenceIds: ["b", "a"] })), { chosenId: "a" })).toEqual(["b", "a"]);
		expect(startingTicks(none, { chosenId: "b", leaderId: "a" })).toEqual(["b"]);
		expect(startingTicks(none, { chosenId: "gone", leaderId: "a" })).toEqual(["a"]);
		expect(startingTicks(none, {})).toEqual([]);
	});
});

describe("the comparison's prompt in a dataset test", () => {
	it("carries the saved version only when it was sent as saved", () => {
		expect(savedPromptOf(trial({ promptTemplateId: "t", promptTemplateVersion: 3 }))).toEqual({ templateId: "t", version: 3 });
		expect(savedPromptOf(trial({ promptTemplateId: "t", promptTemplateVersion: 3, promptTemplateEdited: true }))).toBeNull();
		expect(savedPromptOf(trial())).toBeNull();
	});

	it("needs a blank for each case to fill", () => {
		expect(promptTakesCases("Answer {{question}} politely")).toBe(true);
		expect(promptTakesCases("Write an apology")).toBe(false);
	});
});

describe("words", () => {
	it("keeps the dataset in a long test's name", () => {
		expect(datasetTestName("Support", "Tickets")).toBe("Support: Tickets");
		const name = datasetTestName("x".repeat(200), "Tickets");
		expect(name).toHaveLength(120);
		expect(name.endsWith(": Tickets")).toBe(true);
	});

	it("says what is scored and by whom", () => {
		expect(scoringSentence(["accuracy"], null)).toBe("Scored on Reference overlap.");
		expect(scoringSentence(["accuracy", "relevance"], "Opus")).toMatch(/^Scored on Reference overlap and .+\. Opus is the judge\.$/);
		expect(scoringSentence([], null)).toBe("No scores chosen yet.");
	});
});

describe("comparisonTests", () => {
	const run = (over: object) => ({ _id: "r", status: "completed", createdAt: "2026-01-02", modelSnapshots: [{ modelId: "m1", displayName: "One" }, { modelId: "m2", displayName: "Two" }], ...over });
	const record = (id: string, createdAt: string, over: object = {}) => ({ _id: id, name: id, status: "active", createdAt, sourceMatch: { matchId: "q1" }, ...over }) as unknown as ProjectBenchmark;

	it("numbers this comparison's tests in order and shows the newest first", () => {
		const tests = comparisonTests([
			record("two", "2026-02-01", { status: "draft" }),
			record("one", "2026-01-01", { runs: [run({ status: "queued" })] }),
			record("other", "2026-01-01", { sourceMatch: { matchId: "q2" } }),
			record("decision", "2026-01-01", { kind: "decision" }),
			record("archived", "2026-01-01", { archivedAt: "2026-03-01" }),
		], "q1");
		expect(tests.map((test) => [test.id, test.label, test.state])).toEqual([["two", "Dataset test 2", "draft"], ["one", "Dataset test 1", "running"]]);
	});

	it("ranks the latest run's models by the score that decides", () => {
		const [test] = comparisonTests([record("one", "2026-01-01", { runs: [
			run({ _id: "old", createdAt: "2026-01-01", status: "failed" }),
			run({ summary: { modelResults: [{ modelId: "m2", rank: 2, scores: {} }, { modelId: "m1", rank: 1, scores: { accuracy: 0.5, "field:total": 1 } }] } }),
		] })], "q1");
		expect(test).toMatchObject({ state: "completed", scoreLabel: "Reference overlap" });
		expect(test!.rows).toEqual([{ modelId: "m1", name: "One", rank: 1, score: "50.0%", value: 0.5 }, { modelId: "m2", name: "Two", rank: 2, score: null, value: null }]);
	});

	const models = [{ inferenceId: "lab/one", displayName: "One" }, { inferenceId: "lab/two", displayName: "Two" }, { inferenceId: "lab/three", displayName: "Three" }];
	const scoredRun = (id: string, scores: Record<string, number>, over: object = {}) => run({
		_id: id, datasetId: "d1", datasetVersion: 1, progress: { completed: 24, total: 12 * Object.keys(scores).length },
		modelSnapshots: Object.keys(scores).map((modelId) => ({ modelId, displayName: { m1: "One", m2: "Two", m9: "Gone" }[modelId] })),
		summary: { modelResults: Object.entries(scores).map(([modelId, accuracy], index) => ({ modelId, rank: index + 1, scores: { accuracy } })) },
		...over,
	});
	const scoresOf = (...records: ProjectBenchmark[]) => datasetScores(comparisonTests(records, "q1"), models, new Map([["m1", "lab/one"]]));

	it("puts scores beside votes, and fills in models from earlier tests of the same thing", () => {
		const scores = scoresOf(
			record("new", "2026-02-01", { runs: [scoredRun("r2", { m1: 0.9 })] }),
			record("old", "2026-01-01", { runs: [scoredRun("r1", { m1: 0.2, m2: 0.6, m9: 0.1 })] }),
		)!;
		expect([...scores.byModel].map(([id, score]) => [id, score.text, score.cases, score.runId])).toEqual([["lab/one", "90.0%", 12, "r2"], ["lab/two", "60.0%", 12, "r1"]]);
		expect(scores).toMatchObject({ label: "Reference overlap", best: { displayName: "One" }, others: 1 });
	});

	it("never mixes scores from another dataset, version or prompt", () => {
		const newest = record("new", "2026-02-01", { runs: [scoredRun("r2", { m1: 0.9 })] });
		for (const other of [{ datasetId: "d2" }, { datasetVersion: 2 }, { promptSnapshot: { templateId: "p", version: 1, name: "P" } }]) {
			const scores = scoresOf(newest, record("old", "2026-01-01", { runs: [scoredRun("r1", { m2: 0.95 }, other)] }))!;
			expect([...scores.byModel.keys()]).toEqual(["lab/one"]);
			expect(scores.best).toBeNull();
		}
	});

	it("names no best model on a tie, and has nothing to show before a test finishes", () => {
		expect(scoresOf(record("one", "2026-01-01", { runs: [scoredRun("r1", { m1: 0.5, m2: 0.5 })] }))!.best).toBeNull();
		expect(scoresOf(record("one", "2026-01-01", { runs: [run({ status: "running" })] }))).toBeNull();
	});
});
