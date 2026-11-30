import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openBenchmarkCreationDraft, type BenchmarkCreationDraft } from "./benchmark-creation-draft";

const scope = { userId: "user", orgId: "org", workspaceId: "workspace", teamId: "team" };
const modelsDraft: BenchmarkCreationDraft = {
	benchmarkId: null,
	step: "models",
	name: "My benchmark",
	description: "",
	modelIds: ["first-model"],
	datasetId: "",
	datasetVersion: 0,
	metrics: [],
	metricsDatasetKey: null,
	judgeModelId: "",
	runConfig: { runsPerSample: 1 },
};

const runDraft: BenchmarkCreationDraft = {
	...modelsDraft,
	benchmarkId: "new-benchmark",
	step: "run",
	description: "Check performance on support requests",
	datasetId: "support-dataset",
	datasetVersion: 2,
	metrics: ["accuracy", "faithfulness"],
	metricsDatasetKey: "support-dataset:2",
	judgeModelId: "judge-model",
	parametersText: "{\"max_tokens\": ",
	runConfig: { runsPerSample: 2, temperature: 0.5, parameters: { max_tokens: 500 } },
};

beforeEach(() => {
	const storage = new Map<string, string>();
	vi.stubGlobal("window", {
		localStorage: {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => storage.set(key, value),
			removeItem: (key: string) => storage.delete(key),
		},
	});
});

afterEach(() => vi.unstubAllGlobals());

describe("benchmark creation drafts", () => {
	it("restores the shortlist before a server definition exists", () => {
		const { store, draft } = openBenchmarkCreationDraft(scope);
		expect(draft).toBeNull();
		expect(store.save(modelsDraft)).toBe(true);
		expect(openBenchmarkCreationDraft(scope).draft).toEqual(modelsDraft);
		expect(openBenchmarkCreationDraft({ ...scope, teamId: "other-team" }).draft).toBeNull();
	});

	it("restores the same setup through the new page and its generated benchmark link", () => {
		openBenchmarkCreationDraft(scope).store.save(runDraft);
		const resumed = openBenchmarkCreationDraft(scope, "new-benchmark");
		expect(resumed.draft).toEqual(runDraft);
		expect(openBenchmarkCreationDraft(scope).draft).toEqual(runDraft);
		resumed.store.clear();
		expect(openBenchmarkCreationDraft(scope).draft).toBeNull();
	});

	it("keeps edits to a different server draft separate", () => {
		openBenchmarkCreationDraft(scope).store.save(runDraft);
		const existing = openBenchmarkCreationDraft(scope, "existing-benchmark");
		expect(existing.draft).toBeNull();
		const expected = { ...runDraft, benchmarkId: "existing-benchmark", modelIds: ["different-model"] };
		existing.store.save(expected);
		expect(openBenchmarkCreationDraft(scope, "existing-benchmark").draft).toEqual(expected);
		expect(openBenchmarkCreationDraft(scope).draft).toEqual(runDraft);
	});
});
