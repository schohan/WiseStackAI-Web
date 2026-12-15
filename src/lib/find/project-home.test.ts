import { describe, expect, it } from "vitest";
import type { ProjectBenchmark } from "./types";
import {
	buildProjectHomeActivity,
	approvedModelModelLabel,
	approvedModelTierLabel,
	creatorLabel,
	datasetsUsedByProject,
	formatProjectRelativeTime,
	filterProjectWorkItems,
	jumpItemsForTarget,
	listProjectWorkItems,
	groupApprovalsByScenario,
	groupProjectWorkByScenario,
	matchDisplayTitle,
	type ProjectHomeActivity,
} from "./project-home";
import type { QuickCompareRecord } from "../quick-compare-api";

function benchmark(
	overrides: Partial<ProjectBenchmark> & Pick<ProjectBenchmark, "_id">,
): ProjectBenchmark {
	return {
		name: overrides._id,
		status: "completed",
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
		...overrides,
	};
}

describe("datasetsUsedByProject", () => {
	it("keeps datasets attached to the project or referenced by a benchmark", () => {
		const used = datasetsUsedByProject(
			"ws1",
			[
				benchmark({
					_id: "ev1",
					datasetId: "ds-eval",
					canonicalDataset: { datasetId: "ds-canonical", datasetVersion: 2 },
				}),
			],
			[
				{ _id: "ds-eval", name: "Claims" },
				{ _id: "ds-canonical", name: "Claims canonical" },
				{ _id: "ds-project", name: "Support", projectId: "ws1" },
				{ _id: "ds-other", name: "Other team set", projectId: "ws2" },
			],
		);
		expect(used.map((dataset) => dataset._id)).toEqual([
			"ds-eval",
			"ds-canonical",
			"ds-project",
		]);
	});
});

describe("approvedModelModelLabel", () => {
	it("returns the saved recommendation name for the accepted model", () => {
		const chosen = benchmark({
			_id: "newer",
			approvedModel: {
				modelId: "m2",
				tier: "performance",
				acceptedAt: "2026-03-01T00:00:00.000Z",
			},
			recommendations: {
				recommendations: [{ modelId: "m2", modelName: "GPT-4o", tier: "performance" }],
			},
		});
		expect(approvedModelModelLabel(chosen)).toBe("GPT-4o");
		expect(approvedModelTierLabel(chosen.approvedModel?.tier)).toBe("Performance");
	});

	it("returns null when the recommendation name is missing", () => {
		const chosen = benchmark({
			_id: "ev",
			approvedModel: {
				modelId: "m1",
				tier: "custom",
				acceptedAt: "2026-01-01T00:00:00.000Z",
			},
		});
		expect(approvedModelModelLabel(chosen)).toBeNull();
		expect(approvedModelTierLabel("custom")).toBe("custom");
	});
});

function match(
	overrides: Partial<QuickCompareRecord> & Pick<QuickCompareRecord, "_id" | "status" | "createdAt">,
): QuickCompareRecord {
	return {
		projectId: "ws1",
		categoryId: "chat",
		prompt: overrides._id,
		models: [],
		outputs: [],
		progress: { completed: 0, total: 0 },
		creditsEstimated: 0,
		creditsCharged: 0,
		...overrides,
	};
}

function names(items: ProjectHomeActivity[]): string[] {
	return items.map((item) => item.name);
}

describe("buildProjectHomeActivity", () => {
	it("pins queued and running work ahead of settled items", () => {
		const lists = buildProjectHomeActivity(
			"ws1",
			[
				benchmark({
					_id: "ev-done",
					name: "Claims accuracy",
					status: "completed",
					updatedAt: "2026-03-05T00:00:00.000Z",
				}),
				benchmark({
					_id: "ev-run",
					name: "Refund policy",
					status: "active",
					updatedAt: "2026-03-04T00:00:00.000Z",
					runs: [
						{
							_id: "run-1",
							status: "running",
							createdAt: "2026-03-04T00:00:00.000Z",
							updatedAt: "2026-03-04T00:00:00.000Z",
						},
					],
				}),
			],
			[
				match({
					_id: "m-run",
					prompt: "PII redaction",
					status: "queued",
					createdAt: "2026-03-06T00:00:00.000Z",
				}),
				match({
					_id: "m-done",
					prompt: "   ",
					status: "completed",
					createdAt: "2026-03-01T00:00:00.000Z",
					completedAt: "2026-03-02T00:00:00.000Z",
				}),
			],
		);

		expect(names(lists.inProgress)).toEqual(["PII redaction", "Refund policy"]);
		expect(lists.inProgress[0]?.kindLabel).toBe("Quick Compare");
		expect(lists.inProgress[0]?.statusLabel).toBe("Queued");
		expect(lists.inProgress[1]?.statusLabel).toBe("1 running");
		expect(names(lists.recent)).toEqual(["Claims accuracy", "Untitled Quick Compare"]);
		expect(lists.recent.every((item) => !item.inProgress)).toBe(true);
	});

	it("keeps every in-progress item and caps settled history", () => {
		const benchmarks = Array.from({ length: 9 }, (_, index) =>
			benchmark({
				_id: `ev-${index}`,
				name: `Eval ${index}`,
				status: "completed",
				updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
			}),
		);
		benchmarks.push(
			benchmark({
				_id: "ev-live",
				name: "Live eval",
				status: "running",
				updatedAt: "2026-02-01T00:00:00.000Z",
			}),
		);

		const lists = buildProjectHomeActivity("ws1", benchmarks, []);
		expect(names(lists.inProgress)).toEqual(["Live eval"]);
		expect(lists.recent).toHaveLength(8);
		expect(lists.recent[0]?.name).toBe("Eval 8");
		expect(lists.recent.some((item) => item.name === "Eval 0")).toBe(false);
	});

	it("uses the match's first line, creator, and updated time", () => {
		const lists = buildProjectHomeActivity(
			"ws1",
			[
				benchmark({
					_id: "ev1",
					name: "Claims",
					status: "archived",
					creator: { name: "Grace", email: "grace@example.com" },
				}),
			],
			[
				match({
					_id: "m1",
					prompt: "  Summarize the claim.\nIgnore the rest.",
					status: "completed",
					createdAt: "2026-03-01T00:00:00.000Z",
					updatedAt: "2026-03-08T00:00:00.000Z",
					creator: { name: "", email: "ada@example.com" },
				}),
				match({
					_id: "m-archived",
					prompt: "Hidden",
					status: "completed",
					createdAt: "2026-03-09T00:00:00.000Z",
					archivedAt: "2026-03-09T00:00:00.000Z",
				}),
			],
		);
		expect(lists.recent.map((item) => item.name)).toEqual(["Summarize the claim."]);
		expect(lists.recent[0]?.creatorLabel).toBe("ada@example.com");
		expect(lists.recent[0]?.at).toBe("2026-03-08T00:00:00.000Z");
		expect(lists.recent[0]?.createdAt).toBe("2026-03-01T00:00:00.000Z");
	});
});

describe("match titles and jump list", () => {
	it("shortens a long first line and names the creator", () => {
		const prompt = `${"a".repeat(90)}\nsecond line`;
		expect(matchDisplayTitle(prompt)).toBe(`${"a".repeat(79)}…`);
		expect(matchDisplayTitle(" \n ")).toBe("Untitled Quick Compare");
		expect(creatorLabel({ name: "Ada", email: "ada@example.com" })).toBe("Ada");
		expect(creatorLabel({ name: " ", email: "ada@example.com" })).toBe("ada@example.com");
	});

	it("leaves decisions made without a benchmark out of the work list, and labels their tier", () => {
		const items = listProjectWorkItems("ws1", [benchmark({ _id: "b1", name: "Real" }), benchmark({ _id: "d1", name: "Picked", kind: "decision" })], []);
		expect(items.map((item) => item.name)).toEqual(["Real"]);
		expect(approvedModelTierLabel("manual")).toBe("No benchmark");
	});

		it("keeps the open item when it is outside the newest five", () => {
		const benchmarks = Array.from({ length: 6 }, (_, index) =>
			benchmark({
				_id: `ev-${index}`,
				name: `Eval ${index}`,
				updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
			}),
		);
		const items = listProjectWorkItems("ws1", benchmarks, []);
		const jumped = jumpItemsForTarget(items, { benchmarkId: "ev-0" });
		expect(jumped.map((item) => item.name)).toEqual([
			"Eval 0",
			"Eval 5",
			"Eval 4",
			"Eval 3",
			"Eval 2",
			"Eval 1",
		]);
		expect(jumpItemsForTarget(items, {}).map((item) => item.name)).toEqual([
			"Eval 5",
			"Eval 4",
			"Eval 3",
			"Eval 2",
			"Eval 1",
		]);
	});

	it("filters the combined list by kind", () => {
		const items = listProjectWorkItems(
			"ws1",
			[benchmark({ _id: "ev1", name: "Claims" })],
			[match({ _id: "m1", prompt: "Summarize", status: "completed", createdAt: "2026-03-02T00:00:00.000Z" })],
		);
		expect(filterProjectWorkItems(items, "all").map((item) => item.kind)).toEqual([
			"match",
			"benchmark",
		]);
		expect(filterProjectWorkItems(items, "matches").map((item) => item.kind)).toEqual(["match"]);
		expect(filterProjectWorkItems(items, "benchmarks").map((item) => item.kind)).toEqual([
			"benchmark",
		]);
	});
});

describe("formatProjectRelativeTime", () => {
	const now = Date.parse("2026-03-10T12:00:00.000Z");

	it("formats minutes, hours, and days", () => {
		expect(formatProjectRelativeTime("2026-03-10T11:58:00.000Z", now)).toBe("2m ago");
		expect(formatProjectRelativeTime("2026-03-10T09:00:00.000Z", now)).toBe("3h ago");
		expect(formatProjectRelativeTime("2026-03-08T12:00:00.000Z", now)).toBe("2d ago");
		expect(formatProjectRelativeTime("not-a-date", now)).toBe("");
	});
});

describe("groupProjectWorkByScenario", () => {
	const match = (id: string, scenarioId: string | null, updatedAt: string) =>
		({ _id: id, projectId: "ws1", scenarioId, categoryId: "text-generation", prompt: id, models: [], outputs: [], status: "completed", createdAt: updatedAt, updatedAt }) as unknown as QuickCompareRecord;

	it("groups work by scenario, newest group first, with each scenario's latest approval", () => {
		const benchmarks = [
			benchmark({ _id: "b-old", scenarioId: "PII_DETECTION", updatedAt: "2026-02-01T00:00:00.000Z", approvedModel: { modelId: "m-old", tier: "budget", acceptedAt: "2026-02-01T00:00:00.000Z" } }),
			benchmark({ _id: "b-new", scenarioId: "PII_DETECTION", updatedAt: "2026-02-02T00:00:00.000Z", approvedModel: { modelId: "m-new", tier: "performance", acceptedAt: "2026-02-03T00:00:00.000Z" } }),
		];
		const items = listProjectWorkItems("ws1", benchmarks, [
			match("q-general", null, "2026-03-01T00:00:00.000Z"),
			match("q-pii", "PII_DETECTION", "2026-01-01T00:00:00.000Z"),
		]);
		const groups = groupProjectWorkByScenario(items, benchmarks);
		expect(groups.map((group) => group.label)).toEqual(["General", "PII Detection"]);
		expect(groups[0].approved).toBeNull();
		expect(groups[1].items.map((item) => item.id)).toEqual(["benchmark:b-new", "benchmark:b-old", "match:q-pii"]);
		expect(groups[1].approved).toEqual({ modelName: "m-new", tierLabel: "Performance", benchmarkId: "b-new" });
	});
});

describe("groupApprovalsByScenario", () => {
	const approval = (acceptedAt: string, supersededAt?: string) => ({
		modelId: `m-${acceptedAt}`,
		tier: "balanced",
		acceptedAt,
		...(supersededAt ? { supersededAt } : {}),
	});

	it("gives each scenario one current approval and lists replaced ones, newest first", () => {
		const groups = groupApprovalsByScenario([
			benchmark({ _id: "pii-1", scenarioId: "PII_DETECTION", approvedModel: approval("2026-01-01T00:00:00.000Z", "2026-02-01T00:00:00.000Z") }),
			benchmark({ _id: "pii-2", scenarioId: "PII_DETECTION", approvedModel: approval("2026-02-01T00:00:00.000Z") }),
			benchmark({ _id: "gen-1", kind: "decision", approvedModel: approval("2026-01-15T00:00:00.000Z") }),
			benchmark({ _id: "archived", scenarioId: "PII_DETECTION", status: "archived", approvedModel: approval("2026-03-01T00:00:00.000Z") }),
			benchmark({ _id: "none" }),
		]);
		expect(groups.map((group) => [group.label, group.current?._id ?? null, group.replaced.map((item) => item._id)])).toEqual([
			["PII Detection", "pii-2", ["pii-1"]],
			["General", "gen-1", []],
		]);
	});

	it("leaves a scenario with no current approval when every one was replaced", () => {
		const [group] = groupApprovalsByScenario([
			benchmark({ _id: "old", scenarioId: "DOC_QA", approvedModel: approval("2026-01-01T00:00:00.000Z", "2026-02-01T00:00:00.000Z") }),
		]);
		expect(group.current).toBeNull();
		expect(group.replaced.map((item) => item._id)).toEqual(["old"]);
	});

	it("does not show a replaced approval as the scenario's approved model in the overview", () => {
		const benchmarks = [
			benchmark({ _id: "old", scenarioId: "DOC_QA", approvedModel: approval("2026-03-01T00:00:00.000Z", "2026-03-02T00:00:00.000Z") }),
			benchmark({ _id: "current", scenarioId: "DOC_QA", approvedModel: approval("2026-02-01T00:00:00.000Z") }),
		];
		const [group] = groupProjectWorkByScenario(listProjectWorkItems("ws1", benchmarks, []), benchmarks);
		expect(group.approved?.benchmarkId).toBe("current");
	});
});
