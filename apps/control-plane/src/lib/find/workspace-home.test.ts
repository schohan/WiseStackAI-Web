import { describe, expect, it } from "vitest";
import type { WorkspaceBenchmark } from "./types";
import {
	buildWorkspaceHomeActivity,
	approvedModelModelLabel,
	approvedModelTierLabel,
	creatorLabel,
	datasetsUsedByWorkspace,
	formatWorkspaceRelativeTime,
	filterWorkspaceWorkItems,
	jumpItemsForTarget,
	listWorkspaceWorkItems,
	matchDisplayTitle,
	type WorkspaceHomeActivity,
} from "./workspace-home";
import type { QuickCompareRecord } from "../quick-compare-api";

function benchmark(
	overrides: Partial<WorkspaceBenchmark> & Pick<WorkspaceBenchmark, "_id">,
): WorkspaceBenchmark {
	return {
		name: overrides._id,
		status: "completed",
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
		...overrides,
	};
}

describe("datasetsUsedByWorkspace", () => {
	it("keeps datasets attached to the workspace or referenced by a benchmark", () => {
		const used = datasetsUsedByWorkspace(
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
				{ _id: "ds-preset", name: "Support", presetId: "ws1" },
				{ _id: "ds-other", name: "Other team set", presetId: "ws2" },
			],
		);
		expect(used.map((dataset) => dataset._id)).toEqual([
			"ds-eval",
			"ds-canonical",
			"ds-preset",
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
		presetId: "ws1",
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

function names(items: WorkspaceHomeActivity[]): string[] {
	return items.map((item) => item.name);
}

describe("buildWorkspaceHomeActivity", () => {
	it("pins queued and running work ahead of settled items", () => {
		const lists = buildWorkspaceHomeActivity(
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

		const lists = buildWorkspaceHomeActivity("ws1", benchmarks, []);
		expect(names(lists.inProgress)).toEqual(["Live eval"]);
		expect(lists.recent).toHaveLength(8);
		expect(lists.recent[0]?.name).toBe("Eval 8");
		expect(lists.recent.some((item) => item.name === "Eval 0")).toBe(false);
	});

	it("uses the match's first line, creator, and updated time", () => {
		const lists = buildWorkspaceHomeActivity(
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
		const items = listWorkspaceWorkItems("ws1", [benchmark({ _id: "b1", name: "Real" }), benchmark({ _id: "d1", name: "Picked", kind: "decision" })], []);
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
		const items = listWorkspaceWorkItems("ws1", benchmarks, []);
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
		const items = listWorkspaceWorkItems(
			"ws1",
			[benchmark({ _id: "ev1", name: "Claims" })],
			[match({ _id: "m1", prompt: "Summarize", status: "completed", createdAt: "2026-03-02T00:00:00.000Z" })],
		);
		expect(filterWorkspaceWorkItems(items, "all").map((item) => item.kind)).toEqual([
			"match",
			"benchmark",
		]);
		expect(filterWorkspaceWorkItems(items, "matches").map((item) => item.kind)).toEqual(["match"]);
		expect(filterWorkspaceWorkItems(items, "benchmarks").map((item) => item.kind)).toEqual([
			"benchmark",
		]);
	});
});

describe("formatWorkspaceRelativeTime", () => {
	const now = Date.parse("2026-03-10T12:00:00.000Z");

	it("formats minutes, hours, and days", () => {
		expect(formatWorkspaceRelativeTime("2026-03-10T11:58:00.000Z", now)).toBe("2m ago");
		expect(formatWorkspaceRelativeTime("2026-03-10T09:00:00.000Z", now)).toBe("3h ago");
		expect(formatWorkspaceRelativeTime("2026-03-08T12:00:00.000Z", now)).toBe("2d ago");
		expect(formatWorkspaceRelativeTime("not-a-date", now)).toBe("");
	});
});
