import { type Db, ObjectId } from "mongodb";
import { MEMBERSHIP_STATUS } from "../membership/membership.schema";
import type { OrganizationStatus } from "./organization.schema";

/**
 * Suspension cuts an organization off: its members, API keys and agents can't use it, and
 * scheduled work for it stops. Superadmins keep access so they can inspect and reactivate it.
 * Jobs already running still report back, so their credits settle.
 *
 * Enforced in middleware.ts (org APIs and app pages), lib/middleware/auth.ts (API keys) and
 * the drift scheduler. Runbook: docs/runbooks/12-org-suspension-and-deletion.md.
 */
export const BLOCKED_ORG_STATUSES: readonly OrganizationStatus[] = ["suspended", "deactivated"];

export const ORG_SUSPENDED_CODE = "ORG_SUSPENDED";
export const ORG_SUSPENDED_MESSAGE =
  "This organization is suspended. Contact support to restore access.";

/** Where members of a suspended organization are sent. */
export const SUSPENDED_PAGE_PATH = "/app/suspended";

export function orgSuspendedResponse(): Response {
  return new Response(JSON.stringify({ error: ORG_SUSPENDED_MESSAGE, code: ORG_SUSPENDED_CODE }), {
    status: 403,
    headers: { "Content-Type": "application/json" },
  });
}

/** True when the organization exists and is suspended or deactivated. */
export async function isOrgSuspended(db: Db, orgId: ObjectId): Promise<boolean> {
  const org = await db
    .collection("organizations")
    .findOne({ _id: orgId, status: { $in: [...BLOCKED_ORG_STATUSES] } }, { projection: { _id: 1 } });
  return org !== null;
}

/** Ids (as strings) of the given organizations that are suspended or deactivated. */
export async function suspendedOrgIds(db: Db, orgIds: ObjectId[]): Promise<Set<string>> {
  if (orgIds.length === 0) return new Set();
  const docs = await db
    .collection("organizations")
    .find({ _id: { $in: orgIds }, status: { $in: [...BLOCKED_ORG_STATUSES] } }, { projection: { _id: 1 } })
    .toArray();
  return new Set(docs.map((doc) => doc._id.toString()));
}

export interface OrgMembershipDoc {
  organizationId: ObjectId;
  roleId: ObjectId;
  teamId?: ObjectId | null;
}

/**
 * The membership whose organization the app opens for this user. Prefers an organization
 * that isn't suspended; `suspended` is true when every one of the user's organizations is.
 */
export async function chooseOrgMembership(
  db: Db,
  userId: ObjectId,
): Promise<{ membership: OrgMembershipDoc; suspended: boolean } | null> {
  const memberships = await db
    .collection("memberships")
    .find<OrgMembershipDoc>({ userId, organizationId: { $exists: true, $ne: null }, $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }] })
    .toArray();
  if (memberships.length === 0) return null;
  const suspended = await suspendedOrgIds(db, memberships.map((m) => m.organizationId));
  const usable = memberships.find((m) => !suspended.has(m.organizationId.toString()));
  return usable ? { membership: usable, suspended: false } : { membership: memberships[0], suspended: true };
}

export async function isSuperadminUser(db: Db, userId: ObjectId): Promise<boolean> {
  const role = await db.collection("roles").findOne({ name: "superadmin" }, { projection: { _id: 1 } });
  if (!role) return false;
  const membership = await db
    .collection("memberships")
    .findOne({ userId, roleId: role._id }, { projection: { _id: 1 } });
  return membership !== null;
}

export interface SuspensionGuardDeps {
  /** Session or API key for an API request; a Response when neither is valid. */
  requireAuth(request: Request): Promise<{ user: { id: string }; apiKey?: unknown } | Response>;
  /** Signed-in session for a page request, or null. */
  getSession(request: Request): Promise<{ user: { id: string } } | null>;
}

/**
 * Request guard, run by middleware.ts before every route. Returns a response to send instead
 * of the route, or null to carry on.
 * - /api/orgs/<id>/...: a suspended organization answers 403 ORG_SUSPENDED (superadmins pass).
 * - /app pages: a member whose every organization is suspended goes to /app/suspended.
 * API keys of a suspended organization are refused earlier, in requireAuth.
 */
export async function guardSuspendedOrgs(
  db: Db,
  pathname: string,
  request: Request,
  deps: SuspensionGuardDeps,
): Promise<Response | null> {
  const orgApi = pathname.match(/^\/api\/orgs\/([^/]+)(\/|$)/);
  if (orgApi) {
    if (!ObjectId.isValid(orgApi[1])) return null;
    // Active organizations pay one indexed lookup; auth is resolved only for suspended ones.
    if (!(await isOrgSuspended(db, new ObjectId(orgApi[1])))) return null;
    const session = await deps.requireAuth(request);
    if (session instanceof Response) return session;
    const isSuperadmin =
      !("apiKey" in session && session.apiKey) &&
      ObjectId.isValid(session.user.id) &&
      (await isSuperadminUser(db, new ObjectId(session.user.id)));
    return isSuperadmin ? null : orgSuspendedResponse();
  }

  if ((pathname === "/app" || pathname.startsWith("/app/")) && pathname !== SUSPENDED_PAGE_PATH) {
    const session = await deps.getSession(request);
    if (!session || !ObjectId.isValid(session.user.id)) return null;
    const userId = new ObjectId(session.user.id);
    const chosen = await chooseOrgMembership(db, userId);
    if (!chosen?.suspended || (await isSuperadminUser(db, userId))) return null;
    return Response.redirect(new URL(SUSPENDED_PAGE_PATH, request.url), 302);
  }

  return null;
}
