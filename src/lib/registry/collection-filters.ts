export interface CollectionListFilter {
	/** Words matched against the collection name and description. */
	query: string;
	/** Creator user id. Empty means every owner. */
	ownerId: string;
	/** Team id, empty for every team, or {@link ORG_WIDE_TEAM} for lists with no team. */
	teamId: string;
}

export const ALL_OWNERS = "";
export const ALL_TEAMS = "";
/** Collections stored without a team (organization-wide lists). */
export const ORG_WIDE_TEAM = "__org__";

export interface CollectionFilterSource {
	name: string;
	description?: string;
	teamId: string | null;
	createdBy: string;
	creator?: {
		name?: string | null;
		email?: string | null;
	};
	teamName?: string | null;
}

export function collectionOwnerLabel(collection: CollectionFilterSource): string {
	const name = collection.creator?.name?.trim();
	const email = collection.creator?.email?.trim();
	return name || email || "Unknown owner";
}

export function collectionTeamLabel(collection: CollectionFilterSource): string {
	if (!collection.teamId) return "Organization";
	return collection.teamName?.trim() || "Team";
}

function keywordTokens(query: string): string[] {
	return query
		.trim()
		.toLowerCase()
		.split(/\s+/)
		.filter((token) => token.length > 0);
}

/** Every keyword must appear in the collection name or description. */
export function collectionMatchesListFilter(
	collection: CollectionFilterSource,
	filter: CollectionListFilter,
): boolean {
	if (filter.ownerId && collection.createdBy !== filter.ownerId) return false;

	if (filter.teamId === ORG_WIDE_TEAM) {
		if (collection.teamId) return false;
	} else if (filter.teamId && collection.teamId !== filter.teamId) {
		return false;
	}

	const tokens = keywordTokens(filter.query);
	if (tokens.length === 0) return true;

	const haystack = `${collection.name} ${collection.description ?? ""}`.toLowerCase();
	return tokens.every((token) => haystack.includes(token));
}

export function filterModelCollections<T extends CollectionFilterSource>(
	collections: readonly T[],
	filter: CollectionListFilter,
): T[] {
	return collections
		.filter((collection) => collectionMatchesListFilter(collection, filter))
		.slice()
		.sort(
			(a, b) =>
				a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) ||
				a.createdBy.localeCompare(b.createdBy),
		);
}
