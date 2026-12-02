import type {
	BenchmarkScenarioSummary,
	PresetMatchResult,
	ScenarioWorkspace,
} from "./types";

export async function fetchScenarios(orgId: string): Promise<BenchmarkScenarioSummary[]> {
	const res = await fetch(`/api/orgs/${orgId}/benchmark-scenarios`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load scenarios");
	}
	const data = (await res.json()) as { scenarios: BenchmarkScenarioSummary[] };
	return data.scenarios;
}

function parseCreator(
	raw: unknown,
): ScenarioWorkspace["creator"] {
	if (!raw || typeof raw !== "object") return undefined;
	const record = raw as Record<string, unknown>;
	const name = typeof record.name === "string" ? record.name.trim() : "";
	const email = typeof record.email === "string" ? record.email.trim() : "";
	if (!name && !email) return undefined;
	return { name: name || null, email: email || null };
}

function parsePinnedPrompt(raw: unknown): ScenarioWorkspace["pinnedPrompt"] {
	if (!raw || typeof raw !== "object") return undefined;
	const pin = raw as Record<string, unknown>;
	if (pin.templateId == null || typeof pin.version !== "number") return undefined;
	return {
		templateId: String(pin.templateId),
		version: pin.version,
		pinnedAt: String(pin.pinnedAt ?? ""),
		pinnedBy: String(pin.pinnedBy ?? ""),
	};
}

function parseWorkspace(raw: Record<string, unknown>): ScenarioWorkspace {
	return {
		_id: String(raw._id),
		name: String(raw.name),
		description: raw.description ? String(raw.description) : undefined,
		presetKind:
			raw.presetKind === "workspace" ? "workspace" : "requirements_profile",
		teamId: raw.teamId != null ? String(raw.teamId) : null,
		visibility:
			raw.visibility === "private" || raw.visibility === "team" || raw.visibility === "org"
				? raw.visibility
				: "team",
		createdBy: String(raw.createdBy),
		creator: parseCreator(raw.creator),
		ownerId: raw.ownerId ? String(raw.ownerId) : String(raw.createdBy),
		owner: parseCreator(raw.owner),
		status: raw.status === "archived" ? "archived" : "active",
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
		pinnedPrompt: parsePinnedPrompt(raw.pinnedPrompt),
		scenarioId: typeof raw.scenarioId === "string" && raw.scenarioId ? raw.scenarioId : undefined,
	};
}

export async function listWorkspaces(orgId: string, teamId: string): Promise<ScenarioWorkspace[]> {
	const url = `/api/orgs/${orgId}/presets?teamId=${encodeURIComponent(teamId)}`;
	const res = await fetch(url);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load workspaces");
	}
	const data = (await res.json()) as { presets: Record<string, unknown>[] };
	return data.presets
		.filter((p) => p.presetKind === "workspace")
		.map((p) => parseWorkspace(p));
}

export async function fetchWorkspaceMatches(
	orgId: string,
	workspaceId: string,
): Promise<import("./types").PresetMatchResult[]> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}/match`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load matching models");
	}
	const data = (await res.json()) as { matches: import("./types").PresetMatchResult[] };
	return data.matches ?? [];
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

/** Pin a prompt version to the workspace. Every Quick Compare and benchmark run here uses it. */
export async function pinWorkspacePrompt(
	orgId: string,
	workspaceId: string,
	pin: { templateId: string; version: number },
): Promise<ScenarioWorkspace["pinnedPrompt"]> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}/prompt-pin`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(pin),
	});
	const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not pin the prompt");
	return parsePinnedPrompt(data.pinnedPrompt);
}

export async function unpinWorkspacePrompt(orgId: string, workspaceId: string): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}/prompt-pin`, { method: "DELETE" });
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Could not unpin the prompt");
	}
}

export async function createWorkspace(
	orgId: string,
	options: {
		teamId: string;
		name: string;
		description?: string;
		visibility?: "private" | "team" | "org";
		scenarioId?: string;
	},
): Promise<ScenarioWorkspace> {
	const name = options.name.trim();
	if (!name) {
		throw new Error("Workspace name is required");
	}

	const res = await fetch(`/api/orgs/${orgId}/presets`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			presetKind: "workspace",
			name,
			description: options.description?.trim() || undefined,
			teamId: options.teamId,
			visibility: options.visibility ?? "team",
			scenarioId: options.scenarioId || undefined,
		}),
	});

	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as {
			error?: string;
			code?: string;
		};
		const err = new Error(data.error ?? "Failed to create workspace");
		if (data.code) {
			(err as Error & { code: string }).code = data.code;
		}
		throw err;
	}

	const preset = (await res.json()) as Record<string, unknown>;
	return parseWorkspace(preset);
}

/** @deprecated Use {@link createWorkspace}. */
export async function createScenarioWorkspace(
	orgId: string,
	_scenario: { id: string; description: string; category: string },
	options: { teamId: string; name: string },
): Promise<ScenarioWorkspace> {
	return createWorkspace(orgId, {
		teamId: options.teamId,
		name: options.name,
	});
}

export async function updateWorkspace(
	orgId: string,
	workspaceId: string,
	payload: {
		name?: string;
		description?: string;
		visibility?: "private" | "team" | "org";
		teamId?: string | null;
		scenarioId?: string | null;
	},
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

export async function setWorkspaceStatus(
	orgId: string,
	workspaceId: string,
	status: "active" | "archived",
): Promise<ScenarioWorkspace> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ status }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update workspace status");
	}
	const preset = (await res.json()) as Record<string, unknown>;
	return parseWorkspace(preset);
}

export async function deleteWorkspace(orgId: string, workspaceId: string): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}`, {
		method: "DELETE",
	});
	if (res.status === 204) return;
	const data = (await res.json().catch(() => ({}))) as Record<string, string>;
	throw new Error(data.error ?? "Failed to delete workspace");
}
