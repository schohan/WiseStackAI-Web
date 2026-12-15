import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";

export async function lookupUserEmailsById(
  db: Db,
  userIds: Array<ObjectId | string | null | undefined>,
): Promise<Map<string, string>> {
  const uniqueIds = [
    ...new Set(
      userIds
        .map((id) => (id == null ? "" : id.toString()))
        .filter((id) => id.length > 0 && ObjectId.isValid(id)),
    ),
  ];
  if (uniqueIds.length === 0) return new Map();

  const users = await db
    .collection<{ _id: ObjectId; email?: string }>(AUTH_COLLECTIONS.users)
    .find(
      { _id: { $in: uniqueIds.map((id) => new ObjectId(id)) } },
      { projection: { email: 1 } },
    )
    .toArray();

  const emails = new Map<string, string>();
  for (const user of users) {
    if (typeof user.email === "string" && user.email.trim()) {
      emails.set(user._id.toString(), user.email);
    }
  }
  return emails;
}
