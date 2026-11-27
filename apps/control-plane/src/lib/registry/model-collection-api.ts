export type ModelCollectionVisibility = "private" | "team" | "org";

export interface ModelCollectionSummary {
	_id: string;
	name: string;
	description?: string;
	inferenceIds: string[];
	modelIds: string[];
	shareToken?: string;
	visibility: ModelCollectionVisibility;
	teamId: string | null;
	teamName?: string | null;
	createdBy: string;
	creator?: {
		name?: string | null;
		email?: string | null;
	};
	createdAt: string;
	updatedAt: string;
}

export interface CollectionTeamOption {
	id: string;
	name: string;
}

export interface CollectionModelEntry {
	inferenceId: string;
	catalogModelId?: string;
	displayName?: string;
	identifier?: string;
	providerName?: string;
}

export interface CollectionEvalModelsResponse {
	collection: ModelCollectionSummary;
	modelIds: string[];
	unresolvedInferenceIds: string[];
	models: Array<{
		_id: string;
		displayName: string;
		identifier: string;
		providerName: string;
	}>;
	entries?: CollectionModelEntry[];
}

function formatApiError(data: Record<string, string>, fallback: string): string {
	if (data.code === "NO_ACTIVE_TEAM") {
		return "Select a team from the header before saving collections.";
	}
	if (data.code === "TEAM_MISMATCH") {
		return "Your active team changed. Refresh the page and try again.";
	}
	if (data.error === "Forbidden" || data.code === "INSUFFICIENT_PERMISSION") {
		return "You do not have permission to manage model collections. Contact your org admin.";
	}
	return data.error ?? fallback;
}

function parseCreator(
	raw: unknown,
): ModelCollectionSummary["creator"] {
	if (!raw || typeof raw !== "object") return undefined;
	const record = raw as Record<string, unknown>;
	const name = typeof record.name === "string" ? record.name.trim() : "";
	const email = typeof record.email === "string" ? record.email.trim() : "";
	if (!name && !email) return undefined;
	return { name: name || null, email: email || null };
}

function parseCollection(raw: Record<string, unknown>): ModelCollectionSummary {
	return {
		_id: String(raw._id),
		name: String(raw.name),
		description: raw.description ? String(raw.description) : undefined,
		inferenceIds: Array.isArray(raw.inferenceIds)
			? raw.inferenceIds.map(String)
			: [],
		modelIds: Array.isArray(raw.modelIds) ? raw.modelIds.map(String) : [],
		shareToken: raw.shareToken ? String(raw.shareToken) : undefined,
		visibility: raw.visibility as ModelCollectionVisibility,
		teamId: raw.teamId != null ? String(raw.teamId) : null,
		teamName: raw.teamName ? String(raw.teamName) : undefined,
		createdBy: raw.createdBy ? String(raw.createdBy) : "",
		creator: parseCreator(raw.creator),
		createdAt: String(raw.createdAt),
		updatedAt: String(raw.updatedAt),
	};
}

export async function listModelCollections(
	orgId: string,
	teamId: string,
): Promise<ModelCollectionSummary[]> {
	const url = `/api/orgs/${orgId}/model-collections?teamId=${encodeURIComponent(teamId)}`;
	const res = await fetch(url);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to load collections"));
	}
	const data = (await res.json()) as { collections: Record<string, unknown>[] };
	return (data.collections ?? []).map(parseCollection);
}

export async function listAccessibleModelCollections(orgId: string): Promise<{
	collections: ModelCollectionSummary[];
	teams: CollectionTeamOption[];
}> {
	const res = await fetch(`/api/orgs/${orgId}/model-collections?scope=accessible`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to load collections"));
	}
	const data = (await res.json()) as {
		collections: Record<string, unknown>[];
		teams?: { id?: string; name?: string }[];
	};
	return {
		collections: (data.collections ?? []).map(parseCollection),
		teams: (data.teams ?? [])
			.filter((team) => team.id)
			.map((team) => ({ id: String(team.id), name: team.name?.trim() || "Team" })),
	};
}

export async function getModelCollection(
	orgId: string,
	collectionId: string,
): Promise<ModelCollectionSummary> {
	const res = await fetch(`/api/orgs/${orgId}/model-collections/${collectionId}`);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to load collection"));
	}
	const data = (await res.json()) as { collection: Record<string, unknown> };
	return parseCollection(data.collection);
}

export async function createModelCollection(
	orgId: string,
	input: {
		name: string;
		description?: string;
		inferenceIds: string[];
		modelIds?: string[];
		visibility?: ModelCollectionVisibility;
	},
): Promise<ModelCollectionSummary> {
	const res = await fetch(`/api/orgs/${orgId}/model-collections`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to create collection"));
	}
	const data = (await res.json()) as { collection: Record<string, unknown> };
	return parseCollection(data.collection);
}

export async function updateModelCollection(
	orgId: string,
	collectionId: string,
	input: {
		name?: string;
		description?: string;
		visibility?: ModelCollectionVisibility;
		addInferenceIds?: string[];
		addModelIds?: string[];
		removeInferenceIds?: string[];
		removeModelIds?: string[];
	},
): Promise<ModelCollectionSummary> {
	const res = await fetch(`/api/orgs/${orgId}/model-collections/${collectionId}`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to update collection"));
	}
	const data = (await res.json()) as { collection: Record<string, unknown> };
	return parseCollection(data.collection);
}

export async function deleteModelCollection(
	orgId: string,
	collectionId: string,
): Promise<void> {
	const res = await fetch(`/api/orgs/${orgId}/model-collections/${collectionId}`, {
		method: "DELETE",
	});
	if (!res.ok && res.status !== 204) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to delete collection"));
	}
}

export async function addModelsToCollection(
	orgId: string,
	collectionId: string,
	inferenceIds: string[],
	modelIds?: string[],
): Promise<ModelCollectionSummary> {
	return updateModelCollection(orgId, collectionId, {
		addInferenceIds: inferenceIds,
		addModelIds: modelIds,
	});
}

export async function fetchCollectionEvalModels(
	orgId: string,
	collectionId: string,
): Promise<CollectionEvalModelsResponse> {
	const res = await fetch(
		`/api/orgs/${orgId}/model-collections/${collectionId}/eval-models`,
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to resolve collection models"));
	}
	return (await res.json()) as CollectionEvalModelsResponse;
}

export async function fetchCollectionByShareToken(
	orgId: string,
	shareToken: string,
): Promise<CollectionEvalModelsResponse> {
	const res = await fetch(
		`/api/orgs/${orgId}/model-collections/by-share/${encodeURIComponent(shareToken)}`,
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Shared collection not found"));
	}
	return (await res.json()) as CollectionEvalModelsResponse;
}

export async function createCollectionShareLink(
	orgId: string,
	collectionId: string,
): Promise<{ shareUrl: string; collection: ModelCollectionSummary }> {
	const res = await fetch(
		`/api/orgs/${orgId}/model-collections/${collectionId}/share`,
		{ method: "POST" },
	);
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as Record<string, string>;
		throw new Error(formatApiError(data, "Failed to create share link"));
	}
	const data = (await res.json()) as {
		shareUrl: string;
		collection: Record<string, unknown>;
	};
	return {
		shareUrl: data.shareUrl,
		collection: parseCollection(data.collection),
	};
}

export function collectionExportUrl(orgId: string, collectionId: string): string {
	return `/api/orgs/${orgId}/model-collections/${collectionId}/export`;
}

export function collectionsContainingModel<
	T extends { inferenceIds: string[]; modelIds: string[] },
>(collections: readonly T[], inferenceId: string, catalogModelId?: string): T[] {
	const catalogId = catalogModelId?.trim();
	return collections.filter(
		(collection) =>
			collection.inferenceIds.includes(inferenceId) ||
			(catalogId ? collection.modelIds.includes(catalogId) : false),
	);
}
