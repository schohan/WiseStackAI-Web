import { taskTypeForScenarioCategory } from "./scenario-task-type";
import type {
	EvaluationScenarioSummary,
	PresetMatchResult,
	ScenarioWorkspace,
} from "./types";

function parseWorkspace(raw: Record<string, unknown>): ScenarioWorkspace {
	return {
		_id: String(raw._id),
		name: String(raw.name),
		description: raw.description ? String(raw.description) : undefined,
		scenarioId: raw.scenarioId ? String(raw.scenarioId) : undefined,
		teamId: raw.teamId != null ? String(raw.teamId) : null,
		requirements: raw.requirements
			? (raw.requirements as ScenarioWorkspace["requirements"])
			: undefined,
		shortlistedModelIds: Array.isArray(raw.shortlistedModelIds)
			? raw.shortlistedModelIds.map(String)
			: undefined,
		canonicalDataset: raw.canonicalDataset
			? {
					datasetId: String(
						(raw.canonicalDataset as Record<string, unknown>).datasetId,
					),
					datasetVersion: Number(
						(raw.canonicalDataset as Record<string, unknown>).datasetVersion,
					),
				}
			: undefined,
		lastEvaluationId: raw.lastEvaluationId ? String(raw.lastEvaluationId) : undefined,
		validatedSelection: raw.validatedSelection as ScenarioWorkspace["validatedSelection"],
		driftWatch: raw.driftWatch
			? {
					enabled: Boolean((raw.driftWatch as Record<string, unknown>).enabled),
					enabledAt: (raw.driftWatch as Record<string, unknown>).enabledAt
						? String((raw.driftWatch as Record<string, unknown>).enabledAt)
						: undefined,
					types: Array.isArray((raw.driftWatch as Record<string, unknown>).types)
						? ((raw.driftWatch as Record<string, unknown>).types as unknown[]).map(String)
						: undefined,
				}
			: undefined,
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}

export async function fetchScenarios(orgId: string): Promise<EvaluationScenarioSummary[]> {
	const res = await fetch(`/api/orgs/${orgId}/evaluation-scenarios`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load scenarios");
	}
	const data = (await res.json()) as { scenarios: EvaluationScenarioSummary[] };
	return data.scenarios;
}

export async function listWorkspaces(orgId: string, teamId: string): Promise<ScenarioWorkspace[]> {
	const url = `/api/orgs/${orgId}/presets?teamId=${encodeURIComponent(teamId)}`;
	const res = await fetch(url);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load scenarios");
	}
	const data = (await res.json()) as { presets: Record<string, unknown>[] };
	return data.presets
		.filter((p) => p.scenarioId)
		.map((p) => parseWorkspace(p));
}

export async function fetchWorkspace(
	orgId: string,
	workspaceId: string,
): Promise<{ workspace: ScenarioWorkspace; matches?: PresetMatchResult[] }> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Workspace not found");
	}
	const data = (await res.json()) as {
		preset?: Record<string, unknown>;
		matches?: PresetMatchResult[];
	};
	const raw = data.preset ?? (data as unknown as Record<string, unknown>);
	return {
		workspace: parseWorkspace(raw),
		matches: data.matches,
	};
}

export async function fetchWorkspaceMatches(
	orgId: string,
	workspaceId: string,
): Promise<PresetMatchResult[]> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}/match`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load matching models");
	}
	const data = (await res.json()) as { matches: PresetMatchResult[] };
	return data.matches ?? [];
}

/**
 * Create a new scenario workspace with a display name and stable `_id`.
 * Multiple workspaces may share the same catalog `scenarioId`; associations use `_id`.
 */
export async function createScenarioWorkspace(
	orgId: string,
	scenario: EvaluationScenarioSummary,
	options: { teamId: string; name: string },
): Promise<ScenarioWorkspace> {
	const name = options.name.trim();
	if (!name) {
		throw new Error("Workspace name is required");
	}

	const res = await fetch(`/api/orgs/${orgId}/presets`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			name,
			description: scenario.description,
			scenarioId: scenario.id,
			teamId: options.teamId,
			visibility: "team",
			requirements: {
				taskType: taskTypeForScenarioCategory(scenario.category),
			},
		}),
	});

	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to create scenario workspace");
	}

	const preset = (await res.json()) as Record<string, unknown>;
	return parseWorkspace(preset);
}

/**
 * @deprecated Prefer {@link createScenarioWorkspace}. Kept for callers that reopen by scenario.
 */
export async function ensureWorkspaceForScenario(
	orgId: string,
	scenario: EvaluationScenarioSummary,
	options: { teamId: string; name?: string },
): Promise<{ workspace: ScenarioWorkspace; created: boolean }> {
	const existing = (await listWorkspaces(orgId, options.teamId)).find(
		(w) => w.scenarioId === scenario.id,
	);
	if (existing) {
		return { workspace: existing, created: false };
	}

	const workspace = await createScenarioWorkspace(orgId, scenario, {
		teamId: options.teamId,
		name: options.name?.trim() || scenario.title,
	});
	return { workspace, created: true };
}

export async function updateWorkspace(
	orgId: string,
	workspaceId: string,
	payload: { name?: string; description?: string },
): Promise<ScenarioWorkspace> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(payload),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update workspace");
	}
	const preset = (await res.json()) as Record<string, unknown>;
	return parseWorkspace(preset);
}

/** Persist workspace model selection (`shortlistedModelIds` on preset). */
export async function updateWorkspaceModelSelection(
	orgId: string,
	workspaceId: string,
	modelIds: string[],
): Promise<ScenarioWorkspace> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ shortlistedModelIds: modelIds }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to save model selection");
	}
	const preset = (await res.json()) as Record<string, unknown>;
	return parseWorkspace(preset);
}

export async function updateWorkspaceDriftWatch(
	orgId: string,
	workspaceId: string,
	payload: { enabled: boolean; types?: string[] },
): Promise<ScenarioWorkspace> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}/drift-watch`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(payload),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update drift watch");
	}
	const data = (await res.json()) as { preset: Record<string, unknown> };
	return parseWorkspace(data.preset);
}
