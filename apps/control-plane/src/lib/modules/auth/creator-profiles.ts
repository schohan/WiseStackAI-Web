import { ObjectId, type Db } from "mongodb";
import { AUTH_COLLECTIONS } from "./auth.schema";

export interface CreatorProfile {
	name: string | null;
	email: string | null;
}

/** Display name and email for a user document. Empty profiles are omitted. */
export function creatorProfileFromUser(
	user: { name?: unknown; email?: unknown } | null | undefined,
): CreatorProfile | null {
	if (!user) return null;
	const name = typeof user.name === "string" ? user.name.trim() : "";
	const email = typeof user.email === "string" ? user.email.trim() : "";
	if (!name && !email) return null;
	return { name: name || null, email: email || null };
}

export function creatorIdFrom(value: unknown): string | null {
	if (value instanceof ObjectId) return value.toHexString();
	if (typeof value === "string" && ObjectId.isValid(value)) return value;
	return null;
}

/** Resolve creator ids to profiles in one query. Ids with no usable profile are absent. */
export async function loadCreatorProfiles(
	db: Db,
	userIds: readonly unknown[],
): Promise<Map<string, CreatorProfile>> {
	const ids = [...new Set(userIds.map(creatorIdFrom).filter((id): id is string => id !== null))];
	if (ids.length === 0) return new Map();
	const users = await db
		.collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
		.find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { name: 1, email: 1 } })
		.toArray();
	const creators = new Map<string, CreatorProfile>();
	for (const user of users) {
		const profile = creatorProfileFromUser(user);
		if (profile) creators.set(user._id.toString(), profile);
	}
	return creators;
}

export function withCreator<T extends Record<string, unknown>>(
	row: T,
	creators: Map<string, CreatorProfile>,
): T & { creator: CreatorProfile | null } {
	const id = creatorIdFrom(row.createdBy);
	return { ...row, creator: id ? (creators.get(id) ?? null) : null };
}

export async function attachCreators<T extends Record<string, unknown>>(
	db: Db,
	rows: T[],
): Promise<Array<T & { creator: CreatorProfile | null }>> {
	const creators = await loadCreatorProfiles(
		db,
		rows.map((row) => row.createdBy),
	);
	return rows.map((row) => withCreator(row, creators));
}
