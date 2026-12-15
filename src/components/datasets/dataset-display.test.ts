import { describe, expect, it } from "vitest";
import { selectReadyDatasetVersion, type DatasetDisplay } from "./dataset-display";

const dataset: DatasetDisplay = {
	_id: "dataset",
	name: "Support tickets",
	projectId: "p1",
	currentVersion: 4,
	versions: [
		{ version: 1, sampleCount: 12 },
		{ version: 2, sampleCount: 20, status: "ready" },
		{ version: 3, sampleCount: 0, status: "error" },
		{ version: 4, sampleCount: 0, status: "processing" },
	],
};

describe("dataset version selection", () => {
	it("defaults to the newest ready version while a newer upload is processing", () => {
		expect(selectReadyDatasetVersion(dataset)?.version).toBe(2);
	});

	it("keeps an explicit version, including legacy version entries without a status", () => {
		expect(selectReadyDatasetVersion(dataset, 1)?.sampleCount).toBe(12);
	});

	it("does not substitute a different version when a requested version is unavailable", () => {
		expect(selectReadyDatasetVersion(dataset, 3)).toBeUndefined();
		expect(selectReadyDatasetVersion(dataset, 4)).toBeUndefined();
		expect(selectReadyDatasetVersion(dataset, 5)).toBeUndefined();
	});
});
