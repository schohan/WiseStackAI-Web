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

export type WorkspaceSortMode = "name" | "name-desc" | "recent" | "recent-asc";

export const WORKSPACE_SORT_STORAGE_KEY = "ws-workspace-sort";

export function isWorkspaceSortMode(value: unknown): value is WorkspaceSortMode {
	return value === "name" || value === "name-desc" || value === "recent" || value === "recent-asc";
}

/** Workspaces default to alphabetical order. Recent defaults to newest first. */
export function sortWorkspacesForList(
	workspaces: ScenarioWorkspace[],
	mode: WorkspaceSortMode = "name",
): ScenarioWorkspace[] {
	const copy = [...workspaces];
	if (mode === "recent" || mode === "recent-asc") {
		const direction = mode === "recent" ? -1 : 1;
		return copy.sort(
			(a, b) =>
				direction * (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) ||
				a._id.localeCompare(b._id),
		);
	}
	const direction = mode === "name-desc" ? -1 : 1;
	return copy.sort(
		(a, b) =>
			direction * a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) ||
			a._id.localeCompare(b._id),
	);
}

export function readWorkspaceSortMode(): WorkspaceSortMode {
	if (typeof localStorage === "undefined") return "name";
	try {
		const mode = localStorage.getItem(WORKSPACE_SORT_STORAGE_KEY);
		return isWorkspaceSortMode(mode) ? mode : "name";
	} catch {
		return "name";
	}
}

export function writeWorkspaceSortMode(mode: WorkspaceSortMode): void {
	try {
		localStorage.setItem(WORKSPACE_SORT_STORAGE_KEY, mode);
	} catch {
		/* private browsing */
	}
	if (typeof window !== "undefined") {
		window.dispatchEvent(new CustomEvent("ws-workspace-sort", { detail: mode }));
	}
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
