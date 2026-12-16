import { type Db, ObjectId } from "mongodb";
import { ensureDefaultTeamMembership } from "../../db/backfill-team-scoped-data.js";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { MembershipRepository } from "../membership/membership.repository";
import { InviteRepository, findActiveInvitesByEmail } from "./invite.repository";
import { effectiveLimitsForOrg, limitReached } from "../../features/billing/workflows/accounts/effective-limits";
import { authPublicBaseURL, auth } from "../../config";
import { sendInvitationEmail } from "../../shared/email/invitation-email";
import { isSuperadminUser } from "../organization/org-suspension";
import {
  ORG_SCOPED_ROLES,
  TEAM_SCOPED_ROLES,
  type CreateInviteInput,
  type InviteDocument,
  type InviteQueryOptions,
  type InviteRole,
  InviteNotFoundError,
  InviteExpiredError,
  InviteAlreadyAcceptedError,
  DuplicateInviteError,
  AlreadyMemberError,
  SeatLimitError,
  InvalidRoleScopeError,
  InviteEmailMismatchError,
} from "./invite.schema";

// ── Types ────────────────────────────────────────────────────────────

interface InviteContext {
  headers: Headers;
  actorId: ObjectId;
}

export interface InvitePublicDetails {
  email: string;
  role: InviteRole;
  organizationName: string;
  expired: boolean;
  accepted: boolean;
}

// ── Service ──────────────────────────────────────────────────────────

export class InviteService {
  private repo: InviteRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new InviteRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  async createInvite(
    input: CreateInviteInput,
    ctx: InviteContext,
  ): Promise<InviteDocument> {
    this.validateRoleScope(input.role, input.teamId ?? null);

    const email = input.email.toLowerCase();

    await this.checkNotAlreadyMember(email, input.role, input.teamId ?? null);

    const existingInvite = await this.repo.findPendingByEmail(email);
    if (existingInvite) {
      throw new DuplicateInviteError(email);
    }

    await this.checkSeatLimit();

    const invite = await this.repo.create(input);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.invite",
        resourceType: "invite",
        resourceId: invite._id,
        after: invite as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return invite;
  }

  async acceptInvite(
    token: string,
    userId: ObjectId,
    ctx: InviteContext,
  ): Promise<InviteDocument> {
    const invite = await this.repo.findByToken(token);
    if (!invite) {
      throw new InviteNotFoundError(token);
    }

    if (invite.acceptedAt) {
      throw new InviteAlreadyAcceptedError(token);
    }

    if (invite.expiresAt < new Date()) {
      throw new InviteExpiredError(token);
    }

    // The link is a bearer token: only the account it was sent to may use it.
    const user = await this.db
      .collection<{ email?: string }>(AUTH_COLLECTIONS.users)
      .findOne({ _id: userId }, { projection: { email: 1 } });
    if (normalizeEmail(user?.email) !== normalizeEmail(invite.email)) {
      throw new InviteEmailMismatchError();
    }

    const role = await this.db
      .collection("roles")
      .findOne({ name: invite.role });
    if (!role) {
      throw new Error(
        `Role "${invite.role}" not found — ensure RBAC seeds have run`,
      );
    }

    // activate, not create: a removed member invited again still has their old rows.
    const membershipRepo = new MembershipRepository(this.db, invite.organizationId);
    await membershipRepo.activate({
      userId,
      roleId: role._id,
      teamId: invite.teamId ?? null,
    });

    if (!invite.teamId) {
      await ensureDefaultTeamMembership(
        this.db,
        invite.organizationId,
        userId,
        invite.role,
      );
    }

    const accepted = await this.repo.accept(token, userId);
    if (!accepted) {
      throw new InviteNotFoundError(token);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: invite.organizationId,
        actor: { userId, type: "user" },
        action: "member.accept",
        resourceType: "invite",
        resourceId: invite._id,
        before: { acceptedAt: null },
        after: { acceptedAt: accepted.acceptedAt, acceptedBy: userId },
        headers: ctx.headers,
      }),
    );

    return accepted;
  }

  async listInvites(
    options: InviteQueryOptions,
  ): Promise<{ invites: InviteDocument[]; total: number }> {
    return this.repo.findByOrg(options);
  }

  /** Emails the invite link and records whether it went out, so the members page can show it. */
  async deliverInvite(invite: InviteDocument): Promise<InviteDocument> {
    const baseUrl = (authPublicBaseURL ?? auth.baseURL).replace(/\/$/, "");
    const [org, inviter, team, fromPlatform] = await Promise.all([
      this.db.collection("organizations").findOne({ _id: this.orgId }, { projection: { name: 1 } }),
      this.db.collection(AUTH_COLLECTIONS.users).findOne({ _id: invite.invitedBy }, { projection: { name: 1 } }),
      invite.teamId ? this.db.collection("teams").findOne({ _id: invite.teamId }, { projection: { name: 1 } }) : null,
      // A superadmin's invite comes from the platform, not a colleague: it doesn't name them.
      isSuperadminUser(this.db, invite.invitedBy),
    ]);
    const outcome = await sendInvitationEmail({
      to: invite.email,
      organizationName: (org?.name as string) ?? "your organization",
      kind: fromPlatform && invite.role === "org_admin" ? "owner" : "member",
      role: invite.role,
      inviteUrl: `${baseUrl}/invites/${invite.token}`,
      inviterName: fromPlatform ? undefined : (inviter?.name as string | undefined) || undefined,
      teamName: (team?.name as string | undefined) || undefined,
      expiresAt: invite.expiresAt,
    });
    const updated = await this.repo.recordDelivery(invite._id, {
      status: outcome.status,
      ...(outcome.status !== "sent" ? { reason: outcome.reason } : {}),
      lastSentAt: new Date(),
    });
    return updated ?? invite;
  }

  /** Sends a pending invite again with a new link; the old link stops working. */
  async resendInvite(inviteId: ObjectId, ctx: InviteContext): Promise<InviteDocument> {
    const before = await this.repo.findById(inviteId);
    if (!before) throw new InviteNotFoundError(inviteId.toString());
    if (before.acceptedAt) throw new InviteAlreadyAcceptedError(inviteId.toString());
    const reissued = await this.repo.reissue(inviteId);
    if (!reissued) throw new InviteNotFoundError(inviteId.toString());
    const delivered = await this.deliverInvite(reissued);
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "invite.resend",
        resourceType: "invite",
        resourceId: inviteId,
        before: { expiresAt: before.expiresAt, delivery: before.delivery },
        after: { expiresAt: delivered.expiresAt, delivery: delivered.delivery },
        headers: ctx.headers,
      }),
    );
    return delivered;
  }

  async revokeInvite(
    inviteId: ObjectId,
    ctx: InviteContext,
  ): Promise<void> {
    const invite = await this.repo.findById(inviteId);
    if (!invite) {
      throw new InviteNotFoundError(inviteId.toString());
    }

    const deleted = await this.repo.delete(inviteId);
    if (!deleted) {
      throw new InviteNotFoundError(inviteId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "invite.revoke",
        resourceType: "invite",
        resourceId: inviteId,
        before: invite as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
  }

  async getInviteByToken(token: string): Promise<InvitePublicDetails | null> {
    const invite = await this.repo.findByToken(token);
    if (!invite) return null;

    const org = await this.db
      .collection("organizations")
      .findOne({ _id: invite.organizationId });

    return {
      email: invite.email,
      role: invite.role,
      organizationName: (org?.name as string) ?? "Unknown",
      expired: invite.expiresAt < new Date(),
      accepted: invite.acceptedAt !== null,
    };
  }

  // ── Private helpers ──────────────────────────────────────────────

  private validateRoleScope(
    role: InviteRole,
    teamId: ObjectId | null,
  ): void {
    const isOrgRole = (ORG_SCOPED_ROLES as readonly string[]).includes(role);
    const isTeamRole = (TEAM_SCOPED_ROLES as readonly string[]).includes(role);

    if (isOrgRole && teamId) {
      throw new InvalidRoleScopeError(role, true);
    }
    if (isTeamRole && !teamId) {
      throw new InvalidRoleScopeError(role, false);
    }
  }

  private async checkNotAlreadyMember(
    email: string,
    role: InviteRole,
    teamId: ObjectId | null,
  ): Promise<void> {
    const user = await this.db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ email });

    if (!user) return;

    const roleDoc = await this.db
      .collection("roles")
      .findOne({ name: role });
    if (!roleDoc) return;

    const memberFilter: Record<string, unknown> = {
      userId: new ObjectId(user._id),
      organizationId: this.orgId,
      roleId: roleDoc._id,
    };
    if (teamId) {
      memberFilter.teamId = teamId;
    }

    const existing = await this.db
      .collection("memberships")
      .findOne(memberFilter);

    if (existing) {
      throw new AlreadyMemberError(email, role);
    }
  }

  /**
   * A seat is a person: distinct active members plus pending, unexpired invites. Counting
   * membership records double-counted everyone with both an org and a team membership, and
   * counted people who had been deactivated or removed.
   */
  private async checkSeatLimit(): Promise<void> {
    const maxSeats = (await effectiveLimitsForOrg(this.db, this.orgId)).maxSeats;
    if (maxSeats === -1) return;

    const [members, pendingInviteCount] = await Promise.all([
      this.db.collection("memberships").distinct("userId", {
        organizationId: this.orgId,
        $or: [{ status: "active" }, { status: { $exists: false } }],
      }),
      this.db
        .collection("invites")
        .countDocuments({
          organizationId: this.orgId,
          acceptedAt: null,
          expiresAt: { $gt: new Date() },
        }),
    ]);

    if (limitReached(maxSeats, members.length + pendingInviteCount)) {
      throw new SeatLimitError(maxSeats);
    }
  }

}

function normalizeEmail(email: string | undefined | null): string {
  return (email ?? "").trim().toLowerCase();
}

/**
 * True when an account already uses this email (a removed member keeps theirs),
 * so an invite link should sign them in, not sign them up.
 */
export async function accountExistsForEmail(db: Db, email: string): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  const user = await db
    .collection(AUTH_COLLECTIONS.users)
    .findOne({ email: normalized }, { projection: { _id: 1 } });
  return user !== null;
}

export interface PendingInviteSummary {
  token: string;
  role: InviteRole;
  organizationName: string;
}

/** The pending, unexpired invites for this email, with organization names, newest first. */
export async function pendingInvitesForEmail(
  db: Db,
  email: string,
): Promise<PendingInviteSummary[]> {
  const invites = await findActiveInvitesByEmail(db, email);
  if (invites.length === 0) return [];

  const orgs = await db
    .collection("organizations")
    .find(
      { _id: { $in: invites.map((invite) => invite.organizationId) } },
      { projection: { name: 1 } },
    )
    .toArray();
  const names = new Map(orgs.map((org) => [org._id.toString(), org.name as string]));

  return invites
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((invite) => ({
      token: invite.token,
      role: invite.role,
      organizationName: names.get(invite.organizationId.toString()) ?? "Unknown",
    }));
}

/** Where a signed-out visitor with a live invite link goes: sign-in if the account exists, else sign-up. */
export async function signedOutInviteDestination(
  db: Db,
  token: string,
  email: string,
  origin: string,
): Promise<string> {
  if (await accountExistsForEmail(db, email)) {
    const login = new URL("/login", origin);
    login.searchParams.set("redirect", `/invites/${token}`);
    login.searchParams.set("email", email);
    return login.toString();
  }
  const register = new URL("/register", origin);
  register.searchParams.set("email", email);
  register.searchParams.set("invite", token);
  return register.toString();
}
