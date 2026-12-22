import { ObjectId, type Db } from "mongodb";
import { lookupUserEmailsById } from "../audit/audit-actor";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { MEMBERSHIPS_COLLECTION } from "../membership/membership.schema";
import { ORGANIZATIONS_COLLECTION } from "../organization/organization.schema";

/** Turns the names and emails support has into the ids the log lines carry, and back. */

export type LogPerson = { id: string; name: string };

const MAX_MATCHES = 25;

function containing(text: string) {
  return { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
}

/** Organizations by id, or by part of the name or slug. An id is used even when its record is gone. */
export async function findLogOrgs(db: Db, text: string): Promise<LogPerson[]> {
  const byId = ObjectId.isValid(text) && text.length === 24;
  const orgs = await db
    .collection<{ _id: ObjectId; name?: string }>(ORGANIZATIONS_COLLECTION)
    .find(byId ? { _id: new ObjectId(text) } : { $or: [{ name: containing(text) }, { slug: containing(text) }] }, {
      projection: { name: 1 },
      limit: MAX_MATCHES,
    })
    .toArray();
  if (byId && orgs.length === 0) return [{ id: text.toLowerCase(), name: text }];
  return orgs.map((org) => ({ id: org._id.toString(), name: org.name ?? org._id.toString() }));
}

/** Users by id, or by part of the email address. */
export async function findLogUsers(db: Db, text: string): Promise<LogPerson[]> {
  const byId = ObjectId.isValid(text) && text.length === 24;
  const users = await db
    .collection<{ _id: ObjectId; email?: string }>(AUTH_COLLECTIONS.users)
    .find(byId ? { _id: new ObjectId(text) } : { email: containing(text) }, { projection: { email: 1 }, limit: MAX_MATCHES })
    .toArray();
  if (byId && users.length === 0) return [{ id: text.toLowerCase(), name: text }];
  return users.map((user) => ({ id: user._id.toString(), name: user.email ?? user._id.toString() }));
}

export async function memberIdsOf(db: Db, orgIds: string[]): Promise<string[]> {
  if (orgIds.length === 0) return [];
  const ids: unknown[] = await db
    .collection(MEMBERSHIPS_COLLECTION)
    .distinct("userId", { organizationId: { $in: orgIds.map((id) => new ObjectId(id)) } });
  return ids.map(String);
}

/** Organization names and user emails for the ids on these rows. */
export async function namesFor(
  db: Db,
  rows: Array<{ orgId: string | null; userId: string | null }>,
): Promise<Record<string, string>> {
  const orgIds = [...new Set(rows.map((row) => row.orgId))].filter((id) => id !== null && ObjectId.isValid(id));
  const [emails, orgs] = await Promise.all([
    lookupUserEmailsById(db, rows.map((row) => row.userId)),
    db
      .collection<{ _id: ObjectId; name?: string }>(ORGANIZATIONS_COLLECTION)
      .find({ _id: { $in: orgIds.map((id) => new ObjectId(id!)) } }, { projection: { name: 1 } })
      .toArray(),
  ]);
  return Object.fromEntries([...emails, ...orgs.map((org) => [org._id.toString(), org.name ?? org._id.toString()])]);
}
