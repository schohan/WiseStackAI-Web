import type { PresetDocument } from "../modules/presets/preset.schema";
import { getWorkspaceProgress } from "./workspace-progress";
import type { ScenarioWorkspace } from "./types";

export interface WorkspaceStats {
	total: number;
	inProgress: number;
	saved: number;
	monitoring: number;
}

export type WorkspaceListFilter = "in_progress" | "all" | "saved";

/** True when preset is a scenario workspace (excludes legacy requirement-only presets). */
export function isScenarioWorkspace(scenarioId?: string | null): boolean {
	return typeof scenarioId === "string" && scenarioId.trim().length > 0;
}

export function presetDocumentToWorkspace(preset: PresetDocument): ScenarioWorkspace {
	return {
		_id: preset._id.toString(),
		name: preset.name,
		description: preset.description,
		scenarioId: preset.scenarioId,
		teamId: preset.teamId != null ? preset.teamId.toString() : null,
		requirements: preset.requirements
			? {
					taskType: preset.requirements.taskType,
					maxLatency: preset.requirements.maxLatency,
					maxBudget: preset.requirements.maxBudget,
					compliance: preset.requirements.compliance,
					minContextWindow: preset.requirements.minContextWindow,
				}
			: undefined,
		shortlistedModelIds: preset.shortlistedModelIds?.map(String),
		canonicalDataset: preset.canonicalDataset
			? {
					datasetId: preset.canonicalDataset.datasetId.toString(),
					datasetVersion: preset.canonicalDataset.datasetVersion,
				}
			: undefined,
		lastEvaluationId: preset.lastEvaluationId?.toString(),
		validatedSelection: preset.validatedSelection
			? {
					evaluationId: String(preset.validatedSelection.evaluationId),
					modelId: preset.validatedSelection.modelId,
					tier: preset.validatedSelection.tier,
					acceptedAt:
						preset.validatedSelection.acceptedAt instanceof Date
							? preset.validatedSelection.acceptedAt.toISOString()
							: String(preset.validatedSelection.acceptedAt),
				}
			: undefined,
		driftWatch: preset.driftWatch
			? {
					enabled: preset.driftWatch.enabled,
					enabledAt: preset.driftWatch.enabledAt?.toISOString(),
					types: preset.driftWatch.types,
				}
			: undefined,
		createdAt: preset.createdAt.toISOString(),
		updatedAt: preset.updatedAt.toISOString(),
	};
}

export function filterScenarioWorkspaces(presets: PresetDocument[]): ScenarioWorkspace[] {
	return presets.filter((p) => isScenarioWorkspace(p.scenarioId)).map(presetDocumentToWorkspace);
}

export function computeWorkspaceStats(workspaces: ScenarioWorkspace[]): WorkspaceStats {
	let inProgress = 0;
	let saved = 0;
	let monitoring = 0;

	for (const workspace of workspaces) {
		const stage = getWorkspaceProgress(workspace).stage;
		if (stage === "monitoring") {
			monitoring++;
		} else if (stage === "saved") {
			saved++;
		} else {
			inProgress++;
		}
	}

	return {
		total: workspaces.length,
		inProgress,
		saved,
		monitoring,
	};
}

export function workspaceMatchesFilter(
	workspace: ScenarioWorkspace,
	filter: WorkspaceListFilter,
): boolean {
	const stage = getWorkspaceProgress(workspace).stage;
	if (filter === "in_progress") {
		return stage !== "saved" && stage !== "monitoring";
	}
	if (filter === "saved") {
		return stage === "saved" || stage === "monitoring";
	}
	return true;
}

export function formatWorkspaceStatsSubtitle(stats: WorkspaceStats): string | null {
	const parts: string[] = [];
	if (stats.inProgress > 0) parts.push(`${stats.inProgress} in progress`);
	const savedAndMonitoring = stats.saved + stats.monitoring;
	if (savedAndMonitoring > 0) parts.push(`${savedAndMonitoring} saved`);
	return parts.length > 0 ? parts.join(" · ") : null;
}
