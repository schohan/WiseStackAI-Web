import { type Db, ObjectId } from "mongodb";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";
import { approversFor } from "../../../../modules/notification/notification-recipients";

/**
 * Who approves model decisions in an organization, stored at
 * `organizations.settings.governance.approval`. Permissions still gate everything: submitting
 * needs `benchmark.run`, and reviewing someone else's choice needs `benchmark.approve`.
 */
export interface DecisionApprovalSettings {
  /** "role": anyone whose role grants benchmark.approve. "members": only the named members (who must also hold it). */
  approverMode: "role" | "members";
  approverIds: ObjectId[];
  /** Whether the proposer may approve their own decision. Off by default. */
  allowSelfApproval: boolean;
  /**
   * Off (the default): whoever may submit a decision finalizes it themselves, with a written reason,
   * and it is logged as self-approved. On: it waits for an approver, and the settings above apply.
   */
  requireApproval: boolean;
}

export const DEFAULT_APPROVAL_SETTINGS: DecisionApprovalSettings = {
  approverMode: "role",
  approverIds: [],
  allowSelfApproval: false,
  requireApproval: false,
};

const MAX_NAMED_APPROVERS = 50;

export async function getApprovalSettings(db: Db, orgId: ObjectId): Promise<DecisionApprovalSettings> {
  const org = await db
    .collection<{ _id: ObjectId; settings?: { governance?: { approval?: Partial<DecisionApprovalSettings> } } }>(
      ORGANIZATIONS_COLLECTION,
    )
    .findOne({ _id: orgId }, { projection: { "settings.governance.approval": 1 } });
  const stored = org?.settings?.governance?.approval ?? {};
  return {
    approverMode: stored.approverMode === "members" ? "members" : "role",
    approverIds: Array.isArray(stored.approverIds) ? stored.approverIds.map((id) => new ObjectId(id)) : [],
    allowSelfApproval: stored.allowSelfApproval === true,
    requireApproval: stored.requireApproval ?? DEFAULT_APPROVAL_SETTINGS.requireApproval,
  };
}

/** Validates a settings body; named approvers are checked against who can approve. */
export async function parseApprovalSettings(
  db: Db,
  orgId: ObjectId,
  body: Record<string, unknown>,
): Promise<DecisionApprovalSettings | { error: string }> {
  const mode = body.approverMode ?? "role";
  if (mode !== "role" && mode !== "members") return { error: 'approverMode must be "role" or "members"' };
  for (const key of ["allowSelfApproval", "requireApproval"] as const) {
    if (body[key] !== undefined && typeof body[key] !== "boolean") return { error: `${key} must be true or false` };
  }
  const rawIds = body.approverIds ?? [];
  if (!Array.isArray(rawIds) || rawIds.some((id) => typeof id !== "string" || !ObjectId.isValid(id))) {
    return { error: "approverIds must be a list of member ids" };
  }
  const ids = [...new Set(rawIds as string[])].map((id) => new ObjectId(id));
  if (ids.length > MAX_NAMED_APPROVERS) return { error: `Name at most ${MAX_NAMED_APPROVERS} approvers` };
  if (mode === "members") {
    if (ids.length === 0) return { error: "Name at least one approver, or let every approver role approve" };
    const eligible = new Set((await approversFor(db, orgId, null, { anyTeam: true })).map(String));
    const outsider = ids.find((id) => !eligible.has(id.toString()));
    if (outsider) return { error: "Every named approver needs a role that can approve decisions" };
  }
  return {
    approverMode: mode,
    approverIds: mode === "members" ? ids : [],
    allowSelfApproval: body.allowSelfApproval === true,
    // Left out, it stays on: naming approvers must not turn approvals off by accident.
    requireApproval: body.requireApproval !== false,
  };
}

export async function saveApprovalSettings(db: Db, orgId: ObjectId, settings: DecisionApprovalSettings): Promise<void> {
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne({ _id: orgId }, { $set: { "settings.governance.approval": settings, updatedAt: new Date() } });
}

/** Whether this person may finalize the open decision they proposed, without an approver. */
export function proposerMayFinalize(
  settings: DecisionApprovalSettings,
  proposal: { proposedBy: ObjectId } | undefined,
  userId: ObjectId,
): boolean {
  return !settings.requireApproval && Boolean(proposal?.proposedBy.equals(userId));
}

/** Who can approve decisions for a project's team under these settings. */
export async function decisionApprovers(
  db: Db,
  orgId: ObjectId,
  teamId: ObjectId | null | undefined,
  settings: DecisionApprovalSettings,
): Promise<ObjectId[]> {
  const byRole = await approversFor(db, orgId, teamId);
  if (settings.approverMode === "role") return byRole;
  const named = new Set(settings.approverIds.map(String));
  return byRole.filter((id) => named.has(id.toString()));
}

/**
 * Whether this person may approve under the settings, given they already hold
 * `benchmark.approve` (checked by the caller). Named-member mode narrows it to the list.
 */
export function settingsAllowApprover(settings: DecisionApprovalSettings, userId: ObjectId): boolean {
  return settings.approverMode === "role" || settings.approverIds.some((id) => id.equals(userId));
}
