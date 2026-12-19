import type { ProjectActivity, ProjectContents } from "../modules/projects/project-activity";
import type { ComplianceOptions } from "./model-filter";
import type {
	BenchmarkScenarioSummary,
	ProjectMatchResult,
	Project,
	ProjectCompliance,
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
): Project["creator"] {
	if (!raw || typeof raw !== "object") return undefined;
	const record = raw as Record<string, unknown>;
	const name = typeof record.name === "string" ? record.name.trim() : "";
	const email = typeof record.email === "string" ? record.email.trim() : "";
	if (!name && !email) return undefined;
	return { name: name || null, email: email || null };
}

function parsePinnedPrompt(raw: unknown): Project["pinnedPrompt"] {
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

function parseCompliance(raw: unknown): ProjectCompliance | undefined {
	const requirements = raw && typeof raw === "object" ? (raw as Record<string, unknown>).compliance : undefined;
	if (!requirements || typeof requirements !== "object") return undefined;
	const c = requirements as Record<string, unknown>;
	const regions = Array.isArray(c.dataResidency) ? c.dataResidency.filter((r): r is string => typeof r === "string") : [];
	return {
		hipaa: c.hipaa === true,
		gdpr: c.gdpr === true,
		soc2: c.soc2 === true,
		dataResidency: regions,
	};
}

function parseProject(raw: Record<string, unknown>): Project {
	return {
		_id: String(raw._id),
		name: String(raw.name),
		description: raw.description ? String(raw.description) : undefined,
		teamId: raw.teamId != null ? String(raw.teamId) : null,
		teamName: typeof raw.teamName === "string" ? raw.teamName : undefined,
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
		compliance: parseCompliance(raw.requirements),
	};
}

export async function listProjects(orgId: string, teamId: string): Promise<Project[]> {
	const url = `/api/orgs/${orgId}/projects?teamId=${encodeURIComponent(teamId)}`;
	const res = await fetch(url);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load projects");
	}
	const data = (await res.json()) as { projects: Record<string, unknown>[] };
	return data.projects.map((p) => parseProject(p));
}

export async function fetchProjectMatches(
	orgId: string,
	projectId: string,
): Promise<import("./types").ProjectMatchResult[]> {
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/match`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to load matching models");
	}
	const data = (await res.json()) as { matches: import("./types").ProjectMatchResult[] };
	return data.matches ?? [];
}

export async function fetchProject(
	orgId: string,
	projectId: string,
): Promise<{ project: Project; matches?: ProjectMatchResult[] }> {
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Project not found");
	}
	const data = (await res.json()) as {
		project?: Record<string, unknown>;
		matches?: ProjectMatchResult[];
	};
	const raw = data.project ?? (data as unknown as Record<string, unknown>);
	return {
		project: parseProject(raw),
		matches: data.matches,
	};
}

/** Set the project's default prompt. New benchmarks and Quick Compares start with it. */
export async function pinProjectPrompt(
	orgId: string,
	projectId: string,
	pin: { templateId: string; version: number },
): Promise<Project["pinnedPrompt"]> {
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/prompt-pin`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(pin),
	});
	const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not pin the prompt");
	return parsePinnedPrompt(data.pinnedPrompt);
}

export async function unpinProjectPrompt(orgId: string, projectId: string): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/prompt-pin`, { method: "DELETE" });
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Could not unpin the prompt");
	}
}

export async function createProject(
	orgId: string,
	options: {
		teamId: string;
		name: string;
		description?: string;
		visibility?: "private" | "team" | "org";
	},
): Promise<Project> {
	const name = options.name.trim();
	if (!name) {
		throw new Error("Project name is required");
	}

	const res = await fetch(`/api/orgs/${orgId}/projects`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			name,
			description: options.description?.trim() || undefined,
			teamId: options.teamId,
			visibility: options.visibility ?? "team",
		}),
	});

	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as {
			error?: string;
			code?: string;
		};
		const err = new Error(data.error ?? "Failed to create project");
		if (data.code) {
			(err as Error & { code: string }).code = data.code;
		}
		throw err;
	}

	const project = (await res.json()) as Record<string, unknown>;
	return parseProject(project);
}

/** @deprecated Use {@link createProject}. */
export async function createScenarioProject(
	orgId: string,
	_scenario: { id: string; description: string; category: string },
	options: { teamId: string; name: string },
): Promise<Project> {
	return createProject(orgId, {
		teamId: options.teamId,
		name: options.name,
	});
}

export async function updateProject(
	orgId: string,
	projectId: string,
	payload: {
		name?: string;
		description?: string;
		visibility?: "private" | "team" | "org";
		teamId?: string | null;
		/** Replaces the project's compliance requirements. */
		compliance?: ProjectCompliance;
	},
): Promise<Project> {
	const { compliance, ...rest } = payload;
	const body = compliance ? { ...rest, requirements: { compliance } } : rest;
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update project");
	}
	const project = (await res.json()) as Record<string, unknown>;
	return parseProject(project);
}

export async function setProjectStatus(
	orgId: string,
	projectId: string,
	status: "active" | "archived",
): Promise<Project> {
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ status }),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(data.error ?? "Failed to update project status");
	}
	const project = (await res.json()) as Record<string, unknown>;
	return parseProject(project);
}

async function getProjectPart<T>(orgId: string, projectId: string, part: string, failure: string): Promise<T> {
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/${part}`);
	const data = (await res.json().catch(() => ({}))) as T & { error?: string };
	if (!res.ok) throw new Error(data.error ?? failure);
	return data;
}

export interface ProjectActivityView {
	activity: ProjectActivity;
	contents: ProjectContents;
}

/** What archiving pauses, what blocks deleting, and what deleting would put out of reach. */
export const fetchProjectActivity = (orgId: string, projectId: string) =>
	getProjectPart<ProjectActivityView>(orgId, projectId, "activity", "Could not check what is running in this project");

/** Registry facts for showing a compliance requirement's effect before it is saved. */
export const fetchComplianceOptions = (orgId: string, projectId: string) =>
	getProjectPart<ComplianceOptions>(orgId, projectId, "compliance-options", "Could not check how many models meet this");

export async function deleteProject(orgId: string, projectId: string): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}`, {
		method: "DELETE",
	});
	if (res.status === 204) return;
	const data = (await res.json().catch(() => ({}))) as Record<string, string>;
	throw new Error(data.error ?? "Failed to delete project");
}
