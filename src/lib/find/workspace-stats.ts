import type { PresetDocument } from "../modules/presets/preset.schema";
import type { ScenarioWorkspace, WorkspaceEvaluation } from "./types";

export interface WorkspaceStats {
	/** Non-archived workspaces. */
	total: number;
	archived: number;
	evaluationCount: number;
}

export function formatEvaluationCount(count: number): string {
	if (count === 0) return "No evaluations yet";
	return `${count} evaluation${count === 1 ? "" : "s"}`;
}

export type WorkspaceListFilter = "active" | "archived";

/** @deprecated Legacy filter values map to active/archived. */
export type LegacyWorkspaceListFilter =
	| WorkspaceListFilter
	| "all"
	| "in_progress"
	| "saved";

export function normalizeWorkspaceListFilter(
	filter?: LegacyWorkspaceListFilter | null,
): WorkspaceListFilter {
	if (filter === "archived") return "archived";
	return "active";
}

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
	let total = 0;
	let archived = 0;
	let evaluationCount = 0;

	for (const workspace of workspaces) {
		if (isArchivedWorkspace(workspace)) {
			archived++;
			continue;
		}
		total++;
		evaluationCount += (evaluationsByWorkspace[workspace._id] ?? []).length;
	}

	return { total, archived, evaluationCount };
}

export function workspaceMatchesFilter(
	workspace: ScenarioWorkspace,
	filter: WorkspaceListFilter,
): boolean {
	if (filter === "archived") return isArchivedWorkspace(workspace);
	return !isArchivedWorkspace(workspace);
}

export function sortWorkspacesForList(workspaces: ScenarioWorkspace[]): ScenarioWorkspace[] {
	return [...workspaces].sort(
		(a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
	);
}

export function formatWorkspaceStatsSubtitle(stats: WorkspaceStats): string | null {
	if (stats.evaluationCount === 0) return null;
	return formatEvaluationCount(stats.evaluationCount);
}

export function workspaceHasDriftMonitoring(evaluations: WorkspaceEvaluation[] = []): boolean {
	return evaluations.some((evaluation) => evaluation.driftWatch?.enabled);
}

export function countDriftMonitoredEvaluations(evaluations: WorkspaceEvaluation[] = []): number {
	return evaluations.filter((evaluation) => evaluation.driftWatch?.enabled).length;
}
