import type { PresetDocument } from "../modules/presets/preset.schema";
import { getWorkspaceProgress } from "./workspace-progress";
import type { ScenarioWorkspace, WorkspaceEvaluation } from "./types";

export interface WorkspaceStats {
	total: number;
	inProgress: number;
	saved: number;
	monitoring: number;
}

export type WorkspaceListFilter = "in_progress" | "all" | "saved" | "archived";

/** Archived workspaces are hidden from every view except the explicit "archived" filter. */
export function isArchivedWorkspace(workspace: ScenarioWorkspace): boolean {
	return workspace.status === "archived";
}

/** True when preset is a workspace container. */
export function isWorkspacePreset(preset: Pick<PresetDocument, "presetKind">): boolean {
	return preset.presetKind === "workspace";
}

/** @deprecated Use {@link isWorkspacePreset}. */
export function isScenarioWorkspace(scenarioId?: string | null): boolean {
	return typeof scenarioId === "string" && scenarioId.trim().length > 0;
}

export function presetDocumentToWorkspace(preset: PresetDocument): ScenarioWorkspace {
	return {
		_id: preset._id.toString(),
		name: preset.name,
		description: preset.description,
		presetKind: preset.presetKind ?? "requirements_profile",
		teamId: preset.teamId != null ? preset.teamId.toString() : null,
		visibility: preset.visibility,
		createdBy: preset.createdBy.toString(),
		status: preset.status === "archived" ? "archived" : "active",
		createdAt: preset.createdAt.toISOString(),
		updatedAt: preset.updatedAt.toISOString(),
	};
}

export function filterScenarioWorkspaces(presets: PresetDocument[]): ScenarioWorkspace[] {
	return presets
		.filter((p) => p.presetKind === "workspace" || isScenarioWorkspace(p.scenarioId as string | undefined))
		.map(presetDocumentToWorkspace);
}

export function computeWorkspaceStats(
	workspaces: ScenarioWorkspace[],
	evaluationsByWorkspace: Record<string, WorkspaceEvaluation[]> = {},
): WorkspaceStats {
	let inProgress = 0;
	let saved = 0;
	let monitoring = 0;

	for (const workspace of workspaces) {
		if (isArchivedWorkspace(workspace)) continue;
		const stage = getWorkspaceProgress(
			workspace,
			evaluationsByWorkspace[workspace._id] ?? [],
		).stage;
		if (stage === "monitoring") {
			monitoring++;
		} else if (stage === "saved") {
			saved++;
		} else {
			inProgress++;
		}
	}

	return {
		total: inProgress + saved + monitoring,
		inProgress,
		saved,
		monitoring,
	};
}

export function workspaceMatchesFilter(
	workspace: ScenarioWorkspace,
	filter: WorkspaceListFilter,
	evaluations: WorkspaceEvaluation[] = [],
): boolean {
	// Archived workspaces only appear under the explicit "archived" filter.
	if (filter === "archived") {
		return isArchivedWorkspace(workspace);
	}
	if (isArchivedWorkspace(workspace)) {
		return false;
	}
	const stage = getWorkspaceProgress(workspace, evaluations).stage;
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
