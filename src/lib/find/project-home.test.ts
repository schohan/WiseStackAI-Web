import { describe, expect, it } from "vitest";
import type { ProjectBenchmark } from "./types";
import {
	approvedModelModelLabel,
	approvedModelTierLabel,
	creatorLabel,
	datasetsUsedByProject,
	formatProjectRelativeTime,
	groupApprovalsByScenario,
	matchDisplayTitle,
} from "./project-home";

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

	it("falls back to the run's models, then the name stored with the approval", () => {
		const approvedModel = { modelId: "m1", tier: "balanced", acceptedAt: "2026-01-01T00:00:00.000Z" };
		const run = { _id: "r", status: "completed", createdAt: "x", updatedAt: "x", modelSnapshots: [{ modelId: "m1", displayName: "Run name" }] };
		expect(approvedModelModelLabel(benchmark({ _id: "a", approvedModel, runs: [run] }))).toBe("Run name");
		const withoutBenchmark = { reason: "r", quickCompareId: "q", modelName: "Picked name" };
		expect(approvedModelModelLabel(benchmark({ _id: "b", approvedModel: { ...approvedModel, withoutBenchmark } }))).toBe("Picked name");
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

describe("match titles", () => {
	it("shortens a long first line and names the creator", () => {
		const prompt = `${"a".repeat(90)}\nsecond line`;
		expect(matchDisplayTitle(prompt)).toBe(`${"a".repeat(79)}…`);
		expect(matchDisplayTitle(" \n ")).toBe("Untitled comparison");
		expect(creatorLabel({ name: "Ada", email: "ada@example.com" })).toBe("Ada");
		expect(creatorLabel({ name: " ", email: "ada@example.com" })).toBe("ada@example.com");
	});

	it("labels a tier picked without a benchmark", () => {
		expect(approvedModelTierLabel("manual")).toBe("No dataset test");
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
});
