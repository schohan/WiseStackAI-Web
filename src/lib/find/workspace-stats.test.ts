import { describe, expect, it } from "vitest";
import {
	computeWorkspaceStats,
	filterScenarioWorkspaces,
	isScenarioWorkspace,
	presetDocumentToWorkspace,
	workspaceMatchesFilter,
} from "./workspace-stats";
import type { PresetDocument } from "../modules/presets/preset.schema";
import { ObjectId } from "mongodb";

function makePreset(overrides: Partial<PresetDocument> = {}): PresetDocument {
	const id = new ObjectId();
	return {
		_id: id,
		organizationId: new ObjectId(),
		teamId: null,
		name: "Test workspace",
		requirements: { taskType: "chat" },
		visibility: "org",
		createdBy: new ObjectId(),
		createdAt: new Date("2026-01-01"),
		updatedAt: new Date("2026-01-02"),
		...overrides,
	};
}

describe("isScenarioWorkspace", () => {
	it("returns false for missing or empty scenarioId", () => {
		expect(isScenarioWorkspace(undefined)).toBe(false);
		expect(isScenarioWorkspace("")).toBe(false);
		expect(isScenarioWorkspace("   ")).toBe(false);
	});

	it("returns true when scenarioId is set", () => {
		expect(isScenarioWorkspace("PII_DETECTION")).toBe(true);
	});
});

describe("filterScenarioWorkspaces", () => {
	it("excludes legacy presets without scenarioId", () => {
		const presets = [
			makePreset({ scenarioId: "PII_DETECTION" }),
			makePreset({ name: "Legacy" }),
		];
		const workspaces = filterScenarioWorkspaces(presets);
		expect(workspaces).toHaveLength(1);
		expect(workspaces[0].scenarioId).toBe("PII_DETECTION");
	});
});

describe("computeWorkspaceStats", () => {
	it("counts in progress, saved, and monitoring consistently with list filters", () => {
		const presets = [
			makePreset({ scenarioId: "A" }),
			makePreset({
				scenarioId: "B",
				shortlistedModelIds: ["m1"],
			}),
			makePreset({
				scenarioId: "C",
				validatedSelection: {
					evaluationId: "eval-1",
					modelId: "m1",
					tier: "balanced",
					acceptedAt: new Date(),
					acceptedBy: new ObjectId(),
				},
			}),
			makePreset({
				scenarioId: "D",
				validatedSelection: {
					evaluationId: "eval-2",
					modelId: "m2",
					tier: "balanced",
					acceptedAt: new Date(),
					acceptedBy: new ObjectId(),
				},
				driftWatch: { enabled: true },
			}),
		];

		const workspaces = filterScenarioWorkspaces(presets);
		const stats = computeWorkspaceStats(workspaces);

		expect(stats.total).toBe(4);
		expect(stats.inProgress).toBe(2);
		expect(stats.saved).toBe(1);
		expect(stats.monitoring).toBe(1);

		const inProgressListed = workspaces.filter((w) =>
			workspaceMatchesFilter(w, "in_progress"),
		);
		const savedListed = workspaces.filter((w) => workspaceMatchesFilter(w, "saved"));
		expect(inProgressListed).toHaveLength(stats.inProgress);
		expect(savedListed).toHaveLength(stats.saved + stats.monitoring);
		expect(inProgressListed.length + savedListed.length).toBe(stats.total);
	});
});

describe("presetDocumentToWorkspace", () => {
	it("maps preset fields used for progress", () => {
		const preset = makePreset({
			scenarioId: "RAG_QA",
			lastEvaluationId: "eval-abc",
		});
		const ws = presetDocumentToWorkspace(preset);
		expect(ws.scenarioId).toBe("RAG_QA");
		expect(ws.lastEvaluationId).toBe("eval-abc");
	});
});
