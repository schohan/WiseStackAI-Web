/**
 * Monthly credit limits by role, project and person. What was spent is read from the ledger, so
 * there is no second count to keep in step. An organization without limits skips all of this.
 */
import type { ClientSession, Db, ObjectId } from "mongodb";
import {
  MEMBERSHIPS_COLLECTION,
  MEMBERSHIP_STATUS,
  type MembershipDocument,
} from "../../../../modules/membership/membership.schema";
import { PROJECTS_COLLECTION, type ProjectDocument } from "../../../../modules/projects/project.schema";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
  CreditLimitReachedError,
  type BillingAccountDocument,
  type CreditUsageReason,
  type CreditUsageRecordDocument,
} from "./billing.schema";
import { creditLevel } from "./credit-level";
import type { CreditLimitUsage, CreditRequestScope, SpendableCredits } from "./credit-limit-view";

export const CREDIT_LIMITS_COLLECTION = "creditLimits";
export const MAX_CREDIT_LIMIT = 10_000_000;
export type CreditLimitScope = "role" | "project" | "user";

export interface CreditLimitDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** `role` limits each person with the role, `project` everyone in it together, `user` one person. */
  scope: CreditLimitScope;
  targetId: ObjectId;
  /** Null, for a person only, means no limit whatever their role says. */
  monthlyCredits: number | null;
  updatedBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const CREDIT_REQUESTS_COLLECTION = "creditRequests";

/** A member's request for credits. An approved one is what raises a limit for its month. */
export interface CreditRequestDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  userId: ObjectId;
  scope: CreditRequestScope;
  /** The person, the project, or for `balance` the organization. */
  targetId: ObjectId;
  amount: number;
  reason?: string;
  /** The month it is for, e.g. 2026-12. Null for the balance, which has no month. */
  month: string | null;
  status: "open" | "approved" | "declined" | "done";
  approvedCredits?: number;
  note?: string;
  decidedBy?: ObjectId;
  decidedAt?: Date;
  createdAt: Date;
}

/** Who and what a charge is for. */
export interface CreditSpender {
  userId?: ObjectId | null;
  projectId?: ObjectId | null;
}

/** A limit that applies to a charge, before looking at what was used. */
export interface CreditCap {
  scope: CreditLimitUsage["scope"];
  /** The person or the project. */
  targetId: ObjectId;
  limit: number;
  projectName?: string;
}

/** Credits that left without being used by a run. */
export const NOT_USAGE: CreditUsageReason[] = ["adjustment", "payment_refund", "payment_dispute"];

/** Ledger rows that count as spending: charges, and refunds of failed runs, which take them back. */
export const SPENDING = {
  $or: [{ amount: { $lt: 0 }, reason: { $nin: NOT_USAGE } }, { reason: "refund" as const }],
};

/** Limits run by calendar month, UTC. */
export function creditMonthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function creditMonth(): string {
  return creditMonthStart().toISOString().slice(0, 7);
}

/** Credits approved on top of limits this month, by person or project. */
export async function creditRaises(db: Db, orgId: ObjectId): Promise<Map<string, number>> {
  const rows = await db
    .collection<CreditRequestDocument>(CREDIT_REQUESTS_COLLECTION)
    .find({ organizationId: orgId, month: creditMonth(), status: "approved" })
    .toArray();
  const raises = new Map<string, number>();
  for (const { targetId, approvedCredits = 0 } of rows) {
    raises.set(targetId.toString(), (raises.get(targetId.toString()) ?? 0) + approvedCredits);
  }
  return raises;
}

/** Permissions whose work costs credits. */
export const SPENDING_PERMISSIONS = ["benchmark.run", "quickCompare.run", "dataset.create"] as const;

/**
 * Which of these roles manage billing (they set the limits, so they have none of their own) and which
 * can spend. A role that can't, like Viewer, says nothing about how much someone may.
 */
export async function creditRoles(
  db: Db,
  roleIds: ObjectId[],
): Promise<{ managers: Set<string>; spenders: Set<string> }> {
  const permissions = await db
    .collection<{ _id: ObjectId; key: string }>("permissions")
    .find({ key: { $in: ["billing.manage", ...SPENDING_PERMISSIONS] } })
    .toArray();
  const grants = await db
    .collection<{ roleId: ObjectId; permissionId: ObjectId }>("rolePermissions")
    .find({ permissionId: { $in: permissions.map((row) => row._id) }, roleId: { $in: roleIds } })
    .toArray();
  const manage = permissions.find((row) => row.key === "billing.manage")?._id;
  const managers = new Set<string>();
  const spenders = new Set<string>();
  for (const grant of grants) {
    (manage?.equals(grant.permissionId) ? managers : spenders).add(grant.roleId.toString());
  }
  return { managers, spenders };
}

/**
 * One person's limit from the organization's limits and their roles: their own, else the highest of
 * the roles they spend with. Null means no limit, which one such role without a limit is enough for.
 */
export function personLimit(limits: CreditLimitDocument[], userId: ObjectId, roleIds: ObjectId[]): number | null {
  const own = limits.find((row) => row.scope === "user" && row.targetId.equals(userId));
  if (own) return own.monthlyCredits;
  let highest: number | null = null;
  for (const roleId of roleIds) {
    const role = limits.find((row) => row.scope === "role" && row.targetId.equals(roleId));
    if (role?.monthlyCredits == null) return null;
    highest = Math.max(highest ?? 0, role.monthlyCredits);
  }
  return highest;
}

/** Someone who left still has the roles they had, so work they scheduled doesn't lose its limit. */
async function rolesOf(db: Db, orgId: ObjectId, userId: ObjectId): Promise<ObjectId[]> {
  const memberships = await db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({ organizationId: orgId, userId })
    .toArray();
  const active = memberships.filter((row) => (row.status ?? MEMBERSHIP_STATUS.active) === MEMBERSHIP_STATUS.active);
  return (active.length > 0 ? active : memberships).map((row) => row.roleId);
}

/** The limits that apply to a charge, the person's first. */
export async function creditCapsFor(db: Db, orgId: ObjectId, spender: CreditSpender): Promise<CreditCap[]> {
  const limits = await db
    .collection<CreditLimitDocument>(CREDIT_LIMITS_COLLECTION)
    .find({ organizationId: orgId })
    .toArray();
  if (limits.length === 0) return [];

  const caps: CreditCap[] = [];
  const { userId, projectId } = spender;
  if (userId && limits.some((row) => row.scope !== "project")) {
    const roleIds = await rolesOf(db, orgId, userId);
    const { managers, spenders } = await creditRoles(db, roleIds);
    const spending = roleIds.filter((id) => spenders.has(id.toString()));
    const limit = managers.size > 0 ? null : personLimit(limits, userId, spending);
    if (limit !== null) caps.push({ scope: "person", targetId: userId, limit });
  }
  const projectLimit = projectId
    ? limits.find((row) => row.scope === "project" && row.targetId.equals(projectId))?.monthlyCredits
    : null;
  if (projectId && projectLimit != null) {
    const project = await db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .findOne({ _id: projectId, organizationId: orgId }, { projection: { name: 1 } });
    caps.push({ scope: "project", targetId: projectId, limit: projectLimit, projectName: project?.name });
  }
  if (caps.length === 0) return caps;
  const raises = await creditRaises(db, orgId);
  return caps.map((cap) => ({ ...cap, limit: cap.limit + (raises.get(cap.targetId.toString()) ?? 0) }));
}

/** How much of a limit is used this month. Inside a charge, pass its session. */
export async function creditCapUsage(
  db: Db,
  orgId: ObjectId,
  cap: CreditCap,
  session?: ClientSession,
): Promise<CreditLimitUsage> {
  const [row] = await db
    .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
    .aggregate<{ used: number }>(
      [
        {
          $match: {
            organizationId: orgId,
            [cap.scope === "person" ? "createdBy" : "projectId"]: cap.targetId,
            createdAt: { $gte: creditMonthStart() },
            ...SPENDING,
          },
        },
        { $group: { _id: null, used: { $sum: { $multiply: ["$amount", -1] } } } },
      ],
      { session },
    )
    .toArray();
  const used = Math.max(0, row?.used ?? 0);
  return {
    scope: cap.scope,
    limit: cap.limit,
    used,
    left: Math.max(0, cap.limit - used),
    ...(cap.scope === "project"
      ? { projectId: cap.targetId.toString(), projectName: cap.projectName ?? "this project" }
      : {}),
  };
}

/** What someone can spend now, for a project when one is given. Read before a run; the charge itself checks again. */
export async function spendableCredits(db: Db, orgId: ObjectId, spender: CreditSpender): Promise<SpendableCredits> {
  const [account, usage] = await Promise.all([
    db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId }, { projection: { creditBalance: 1, plan: 1 } }),
    creditCapsFor(db, orgId, spender).then((caps) =>
      Promise.all(caps.map((cap) => creditCapUsage(db, orgId, cap))),
    ),
  ]);
  const balance = account?.creditBalance ?? 0;
  return {
    balance,
    level: creditLevel(balance, account?.plan ?? "free"),
    available: Math.max(0, Math.min(balance, ...usage.map((row) => row.left))),
    person: usage.find((row) => row.scope === "person") ?? null,
    project: usage.find((row) => row.scope === "project") ?? null,
  };
}

/** Refuses a charge that doesn't fit a limit. For work that is only charged once it is done. */
export async function assertWithinCreditLimits(
  db: Db,
  orgId: ObjectId,
  spender: CreditSpender,
  amount: number,
): Promise<void> {
  const { person, project } = await spendableCredits(db, orgId, spender);
  for (const usage of [person, project]) {
    if (usage && usage.left < amount) throw new CreditLimitReachedError(usage, amount);
  }
}

/** Who paid for a run or job, so its refund goes back to the same person's limit. */
export async function chargedTo(db: Db, orgId: ObjectId, referenceId: string): Promise<ObjectId | undefined> {
  const charge = await db
    .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
    .findOne({ organizationId: orgId, referenceId, amount: { $lt: 0 } }, { sort: { createdAt: -1 } });
  return charge?.createdBy;
}
