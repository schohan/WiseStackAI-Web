import { describe, expect, it } from "vitest";
import type { WorkspaceEvaluation } from "./types";
import {
	championModelLabel,
	championTierLabel,
	datasetsUsedByWorkspace,
	latestChampion,
} from "./workspace-home";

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
