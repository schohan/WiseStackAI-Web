import { type Db, ObjectId } from "mongodb";
import { ensureDefaultTeamMembership } from "../../db/backfill-team-scoped-data.js";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { MembershipRepository } from "../membership/membership.repository";
import { InviteRepository } from "./invite.repository";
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

    const role = await this.db
      .collection("roles")
      .findOne({ name: invite.role });
    if (!role) {
      throw new Error(
        `Role "${invite.role}" not found — ensure RBAC seeds have run`,
      );
    }

    const membershipRepo = new MembershipRepository(this.db, invite.organizationId);
    await membershipRepo.create({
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
        action: "member.remove",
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

  private async checkSeatLimit(): Promise<void> {
    const billing = await this.db
      .collection("billingAccounts")
      .findOne({ organizationId: this.orgId });

    if (!billing) return;

    const maxSeats = (billing.limits as { maxSeats: number }).maxSeats;
    if (maxSeats === -1) return;

    const [memberCount, pendingInviteCount] = await Promise.all([
      this.db
        .collection("memberships")
        .countDocuments({ organizationId: this.orgId }),
      this.db
        .collection("invites")
        .countDocuments({
          organizationId: this.orgId,
          acceptedAt: null,
          expiresAt: { $gt: new Date() },
        }),
    ]);

    if (memberCount + pendingInviteCount >= maxSeats) {
      throw new SeatLimitError(maxSeats);
    }
  }
}
