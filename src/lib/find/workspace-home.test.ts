import { describe, expect, it } from "vitest";
import type { WorkspaceEvaluation } from "./types";
import {
	buildWorkspaceHomeActivity,
	championModelLabel,
	championTierLabel,
	datasetsUsedByWorkspace,
	formatWorkspaceRelativeTime,
	latestChampion,
	type WorkspaceHomeActivity,
} from "./workspace-home";
import type { ModelMatcherRecord } from "../model-matcher-api";

function evaluation(
	overrides: Partial<WorkspaceEvaluation> & Pick<WorkspaceEvaluation, "_id">,
): WorkspaceEvaluation {
	return {
		name: overrides._id,
		status: "completed",
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
		...overrides,
	};
}

describe("datasetsUsedByWorkspace", () => {
	it("keeps datasets attached to the workspace or referenced by an evaluation", () => {
		const used = datasetsUsedByWorkspace(
			"ws1",
			[
				evaluation({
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

describe("latestChampion", () => {
	it("returns the most recently accepted champion", () => {
		const older = evaluation({
			_id: "older",
			championSelection: {
				modelId: "m1",
				tier: "budget",
				acceptedAt: "2026-01-01T00:00:00.000Z",
			},
		});
		const newer = evaluation({
			_id: "newer",
			championSelection: {
				modelId: "m2",
				tier: "performance",
				acceptedAt: "2026-03-01T00:00:00.000Z",
			},
			recommendations: {
				recommendations: [{ modelId: "m2", modelName: "GPT-4o", tier: "performance" }],
			},
		});
		const chosen = latestChampion([older, newer]);
		expect(chosen?._id).toBe("newer");
		expect(championModelLabel(chosen!)).toBe("GPT-4o");
		expect(championTierLabel(chosen?.championSelection?.tier)).toBe("Performance");
	});

	it("returns null when the recommendation name is missing", () => {
		const chosen = evaluation({
			_id: "ev",
			championSelection: {
				modelId: "m1",
				tier: "custom",
				acceptedAt: "2026-01-01T00:00:00.000Z",
			},
		});
		expect(championModelLabel(chosen)).toBeNull();
		expect(championTierLabel("custom")).toBe("custom");
	});
});

function match(
	overrides: Partial<ModelMatcherRecord> & Pick<ModelMatcherRecord, "_id" | "status" | "createdAt">,
): ModelMatcherRecord {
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
				evaluation({
					_id: "ev-done",
					name: "Claims accuracy",
					status: "completed",
					updatedAt: "2026-03-05T00:00:00.000Z",
				}),
				evaluation({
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
		expect(lists.inProgress[0]?.kindLabel).toBe("Match");
		expect(lists.inProgress[0]?.statusLabel).toBe("Queued");
		expect(lists.inProgress[1]?.statusLabel).toBe("1 running");
		expect(names(lists.recent)).toEqual(["Claims accuracy", "Untitled match"]);
		expect(lists.recent.every((item) => !item.inProgress)).toBe(true);
	});

	it("keeps every in-progress item and caps settled history", () => {
		const evaluations = Array.from({ length: 9 }, (_, index) =>
			evaluation({
				_id: `ev-${index}`,
				name: `Eval ${index}`,
				status: "completed",
				updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
			}),
		);
		evaluations.push(
			evaluation({
				_id: "ev-live",
				name: "Live eval",
				status: "running",
				updatedAt: "2026-02-01T00:00:00.000Z",
			}),
		);

		const lists = buildWorkspaceHomeActivity("ws1", evaluations, []);
		expect(names(lists.inProgress)).toEqual(["Live eval"]);
		expect(lists.recent).toHaveLength(8);
		expect(lists.recent[0]?.name).toBe("Eval 8");
		expect(lists.recent.some((item) => item.name === "Eval 0")).toBe(false);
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
