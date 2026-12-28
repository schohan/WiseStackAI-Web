/** Settings → Credit limits: what is set, how much is used, and changing it. */
import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import {
  MEMBERSHIPS_COLLECTION,
  MEMBERSHIP_STATUS,
  type MembershipDocument,
} from "../../../../modules/membership/membership.schema";
import { PROJECTS_COLLECTION, type ProjectDocument } from "../../../../modules/projects/project.schema";
import { openCreditRequests, type OpenCreditRequest } from "./credit-requests";
import { BillingRepository } from "./billing.repository";
import { CREDIT_USAGE_RECORDS_COLLECTION, type CreditUsageRecordDocument } from "./billing.schema";
import {
  CREDIT_LIMITS_COLLECTION,
  MAX_CREDIT_LIMIT,
  creditMonthStart,
  creditRaises,
  creditRoles,
  personLimit,
  SPENDING,
  type CreditLimitDocument,
  type CreditLimitScope,
} from "./credit-limits";

export interface CreditLimitsOverview {
  balance: number;
  requests: OpenCreditRequest[];
  roles: Array<{ id: string; name: string; limit: number | null }>;
  /** `raise` is what was approved on top of the limit for this month. */
  projects: Array<{ id: string; name: string; limit: number | null; raise: number; used: number }>;
  people: Array<{
    id: string;
    name: string;
    email: string;
    roles: string[];
    /** What applies to them. */
    limit: number | null;
    /** Where it comes from: their own setting, their role, nowhere, or an admin, who has none. */
    source: "own" | "role" | "none" | "admin";
    raise: number;
    used: number;
  }>;
}

export class CreditLimitInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CreditLimitInputError";
  }
}

async function usedBy(db: Db, orgId: ObjectId, field: "createdBy" | "projectId"): Promise<Map<string, number>> {
  const rows = await db
    .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
    .aggregate<{ _id: ObjectId | null; used: number }>([
      { $match: { organizationId: orgId, createdAt: { $gte: creditMonthStart() }, ...SPENDING } },
      { $group: { _id: `$${field}`, used: { $sum: { $multiply: ["$amount", -1] } } } },
    ])
    .toArray();
  return new Map(rows.filter((row) => row._id).map((row) => [row._id!.toString(), Math.max(0, row.used)]));
}

/** Roles that can spend, and the active people in the organization with the roles they have. */
async function rolesAndPeople(db: Db, orgId: ObjectId) {
  const [roles, memberships] = await Promise.all([
    db.collection<{ _id: ObjectId; name: string }>("roles").find({ name: { $ne: "superadmin" } }).toArray(),
    db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .find({
        organizationId: orgId,
        $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
      })
      .toArray(),
  ]);
  const people = new Map<string, ObjectId[]>();
  for (const { userId, roleId } of memberships) {
    const held = people.get(userId.toString()) ?? [];
    if (!held.some((id) => id.equals(roleId))) held.push(roleId);
    people.set(userId.toString(), held);
  }
  return { roles, people, ...(await creditRoles(db, roles.map((role) => role._id))) };
}

export async function getCreditLimits(db: Db, orgId: ObjectId): Promise<CreditLimitsOverview> {
  const [limits, { roles, people, managers, spenders }, projects, byPerson, byProject, balance, raises, requests] = await Promise.all([
    db.collection<CreditLimitDocument>(CREDIT_LIMITS_COLLECTION).find({ organizationId: orgId }).toArray(),
    rolesAndPeople(db, orgId),
    db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .find({ organizationId: orgId, status: { $ne: "archived" } }, { projection: { name: 1 } })
      .sort({ name: 1 })
      .toArray(),
    usedBy(db, orgId, "createdBy"),
    usedBy(db, orgId, "projectId"),
    new BillingRepository(db, orgId).getBalance(),
    creditRaises(db, orgId),
    openCreditRequests(db, orgId),
  ]);
  const users = await db
    .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
    .find({ _id: { $in: [...people.keys()].map((id) => new ObjectId(id)) } }, { projection: { name: 1, email: 1 } })
    .toArray();
  const limitOf = (scope: CreditLimitScope, id: ObjectId) =>
    limits.find((row) => row.scope === scope && row.targetId.equals(id));

  return {
    balance,
    requests,
    roles: roles
      .filter((role) => spenders.has(role._id.toString()) && !managers.has(role._id.toString()))
      .map((role) => ({ id: role._id.toString(), name: role.name, limit: limitOf("role", role._id)?.monthlyCredits ?? null })),
    projects: projects.map((project) => ({
      id: project._id.toString(),
      name: project.name,
      limit: limitOf("project", project._id)?.monthlyCredits ?? null,
      raise: raises.get(project._id.toString()) ?? 0,
      used: byProject.get(project._id.toString()) ?? 0,
    })),
    people: users
      .map((user) => {
        const held = people.get(user._id.toString()) ?? [];
        const admin = held.some((id) => managers.has(id.toString()));
        const limit = admin ? null : personLimit(limits, user._id, held.filter((id) => spenders.has(id.toString())));
        const own = limitOf("user", user._id) !== undefined;
        const source: CreditLimitsOverview["people"][number]["source"] = admin
          ? "admin"
          : own ? "own" : limit === null ? "none" : "role";
        return {
          id: user._id.toString(),
          name: user.name?.trim() || user.email || "Unnamed member",
          email: user.email ?? "",
          roles: held
            .map((id) => roles.find((role) => role._id.equals(id))?.name)
            .filter((name): name is string => Boolean(name)),
          limit,
          source,
          raise: raises.get(user._id.toString()) ?? 0,
          used: byPerson.get(user._id.toString()) ?? 0,
        };
      })
      .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name)),
  };
}

/** The role, project or person a limit is for, when this organization may set one for it. */
async function limitTarget(
  db: Db,
  orgId: ObjectId,
  scope: unknown,
  targetId: unknown,
): Promise<Pick<CreditLimitDocument, "scope" | "targetId">> {
  if (scope !== "role" && scope !== "project" && scope !== "user") {
    throw new CreditLimitInputError("scope must be role, project or user");
  }
  if (typeof targetId !== "string" || !ObjectId.isValid(targetId)) {
    throw new CreditLimitInputError("targetId is required");
  }
  const _id = new ObjectId(targetId);
  if (scope === "project") {
    const project = await db
      .collection(PROJECTS_COLLECTION)
      .findOne({ _id, organizationId: orgId }, { projection: { _id: 1 } });
    if (!project) throw new CreditLimitInputError("That project isn't in this organization.");
    return { scope, targetId: _id };
  }
  const { people, managers, spenders } = await rolesAndPeople(db, orgId);
  const held = scope === "role" ? [_id] : people.get(_id.toString());
  if (!held) throw new CreditLimitInputError("That person isn't in this organization.");
  if (held.some((id) => managers.has(id.toString()))) {
    throw new CreditLimitInputError("Organization admins have no personal limit. Limit the project instead.");
  }
  if (scope === "role" && !spenders.has(_id.toString())) {
    throw new CreditLimitInputError("That role can't use credits.");
  }
  return { scope, targetId: _id };
}

/** Sets a limit. Leave `monthlyCredits` out to take the limit away; null, for a person, means no limit. */
export async function saveCreditLimit(
  db: Db,
  orgId: ObjectId,
  input: { scope?: unknown; targetId?: unknown; monthlyCredits?: unknown },
  ctx: { headers: Headers; actorId: ObjectId },
): Promise<void> {
  const target = await limitTarget(db, orgId, input.scope, input.targetId);
  const { monthlyCredits } = input;
  let limit: number | null | undefined;
  if (monthlyCredits === undefined || (monthlyCredits === null && target.scope === "user")) {
    limit = monthlyCredits;
  } else if (
    typeof monthlyCredits === "number" &&
    Number.isInteger(monthlyCredits) &&
    monthlyCredits >= 1 &&
    monthlyCredits <= MAX_CREDIT_LIMIT
  ) {
    limit = monthlyCredits;
  } else {
    throw new CreditLimitInputError(
      `Enter a whole number of credits from 1 to ${MAX_CREDIT_LIMIT.toLocaleString("en-US")}.`,
    );
  }

  const col = db.collection<CreditLimitDocument>(CREDIT_LIMITS_COLLECTION);
  const filter = { organizationId: orgId, ...target };
  const now = new Date();
  const before =
    limit === undefined
      ? await col.findOneAndDelete(filter)
      : await col.findOneAndUpdate(
          filter,
          { $set: { monthlyCredits: limit, updatedBy: ctx.actorId, updatedAt: now }, $setOnInsert: { createdAt: now } },
          { upsert: true, returnDocument: "before" },
        );
  const describe = (monthly: number | null | undefined) =>
    monthly === undefined
      ? null
      : { scope: target.scope, targetId: target.targetId.toString(), monthlyCredits: monthly };
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "billing.credit_limit_update",
      resourceType: "billingAccount",
      resourceId: null,
      before: describe(before?.monthlyCredits),
      after: describe(limit),
      headers: ctx.headers,
    }),
  );
}
