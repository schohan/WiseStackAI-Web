import { type Db, ObjectId } from "mongodb";
import { ensureDefaultTeamMembership } from "../../db/backfill-team-scoped-data.js";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { findCredentialUserIds } from "../auth/password.service";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import type { RoleDocument } from "../rbac/rbac.schema";
import { MembershipRepository } from "./membership.repository";
import { reassignWorkspacesOfDepartedMember } from "../presets/workspace-owner";
import {
  MEMBERSHIP_STATUS,
  ORG_LEVEL_ROLES,
  TEAM_LEVEL_ROLES,
  type MembershipDocument,
  type MembershipWithDetails,
  type MembershipQueryOptions,
  type OrgMemberWithTeams,
  MembershipNotFoundError,
  LastOrgAdminError,
  DuplicateMembershipError,
  InvalidRoleScopeError,
  SeatLimitError,
  UserNotFoundError,
  RoleNotFoundError,
  NotOrganizationMemberError,
} from "./membership.schema";

// ── Types ────────────────────────────────────────────────────────────

interface MembershipContext {
  headers: Headers;
  actorId: ObjectId;
}

interface AddMemberInput {
  userId: ObjectId;
  roleId: ObjectId;
  teamId?: ObjectId | null;
}

// ── Service ──────────────────────────────────────────────────────────

export class MembershipService {
  private repo: MembershipRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new MembershipRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  async addMember(
    input: AddMemberInput,
    ctx: MembershipContext,
  ): Promise<MembershipDocument> {
    await this.validateUserExists(input.userId);

    if (input.teamId) {
      const orgMembership = await this.repo.findOne(input.userId, null);
      if (!orgMembership) {
        throw new NotOrganizationMemberError();
      }
    }

    const role = await this.validateRole(input.roleId, input.teamId ?? null);

    const existing = await this.repo.findOne(input.userId, input.teamId);
    if (existing) {
      const scope = input.teamId ? "team" : "organization";
      throw new DuplicateMembershipError(input.userId.toString(), scope);
    }

    if (!input.teamId) {
      await this.checkSeatLimit();
    }

    const membership = await this.repo.create({
      userId: input.userId,
      roleId: role._id,
      teamId: input.teamId,
    });

    if (!input.teamId) {
      await ensureDefaultTeamMembership(
        this.db,
        this.orgId,
        input.userId,
        role.name,
      );
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.invite",
        resourceType: "membership",
        resourceId: membership._id,
        after: membership as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return membership;
  }

  async removeMember(
    membershipId: ObjectId,
    ctx: MembershipContext,
  ): Promise<void> {
    await this.softDeleteMember(membershipId, ctx);
  }

  /**
   * Remove user entirely from the organization: soft-delete all their
   * memberships (org-level and team-level). Caller should revoke sessions
   * for the user after this. Throws LastOrgAdminError if user is the last org_admin.
   */
  async removeUserFromOrg(
    userId: ObjectId,
    ctx: MembershipContext,
  ): Promise<{ removedCount: number }> {
    const memberships = await this.repo.findByUser(userId);
    if (memberships.length === 0) {
      return { removedCount: 0 };
    }

    // Before removing, ensure we're not removing the last org_admin
    const orgLevelMemberships = memberships.filter((m) => !m.teamId);
    for (const m of orgLevelMemberships) {
      const role = await this.db
        .collection<RoleDocument>("roles")
        .findOne({ _id: m.roleId }, { projection: { name: 1 } });
      if (role?.name === "org_admin") {
        await this.ensureNotLastOrgAdmin(m);
        break;
      }
    }

    const now = new Date();
    const membershipIds: ObjectId[] = [];

    for (const m of memberships) {
      const updated = await this.repo.setStatus(m._id, MEMBERSHIP_STATUS.deleted, {
        deletedAt: now,
      });
      if (updated) {
        membershipIds.push(m._id);
      }
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.remove_user",
        resourceType: "user",
        resourceId: userId,
        before: { membershipIds: memberships.map((x) => x._id.toString()) },
        after: {
          removedCount: membershipIds.length,
          membershipIds: membershipIds.map((id) => id.toString()),
        },
        headers: ctx.headers,
      }),
    );
    await reassignWorkspacesOfDepartedMember(this.db, this.orgId, userId, ctx);

    return { removedCount: membershipIds.length };
  }

  /** Soft-delete org membership (reversible via restoreMember). */
  async softDeleteMember(
    membershipId: ObjectId,
    ctx: MembershipContext,
  ): Promise<MembershipDocument> {
    const membership = await this.repo.findByIdIncludeInactive(membershipId);
    if (!membership) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    if (membership.status === MEMBERSHIP_STATUS.deleted) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    if (!membership.teamId) {
      await this.ensureNotLastOrgAdmin(membership);
    }
    const now = new Date();
    const updated = await this.repo.setStatus(membershipId, MEMBERSHIP_STATUS.deleted, {
      deletedAt: now,
    });
    if (!updated) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.remove",
        resourceType: "membership",
        resourceId: membershipId,
        before: membership as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
    // Moves their workspaces only once they have no active membership left in the org.
    await reassignWorkspacesOfDepartedMember(this.db, this.orgId, membership.userId, ctx);
    return updated;
  }

  async deactivateMember(
    membershipId: ObjectId,
    ctx: MembershipContext,
  ): Promise<MembershipDocument> {
    const membership = await this.repo.findByIdIncludeInactive(membershipId);
    if (!membership) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    if (membership.status === MEMBERSHIP_STATUS.deactivated) {
      return membership;
    }
    if (membership.status === MEMBERSHIP_STATUS.deleted) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    if (!membership.teamId) {
      await this.ensureNotLastOrgAdmin(membership);
    }
    const now = new Date();
    const updated = await this.repo.setStatus(membershipId, MEMBERSHIP_STATUS.deactivated, {
      deactivatedAt: now,
    });
    if (!updated) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.deactivate",
        resourceType: "membership",
        resourceId: membershipId,
        before: membership as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
    await reassignWorkspacesOfDepartedMember(this.db, this.orgId, membership.userId, ctx);
    return updated;
  }

  async reactivateMember(
    membershipId: ObjectId,
    ctx: MembershipContext,
  ): Promise<MembershipDocument> {
    const membership = await this.repo.findByIdIncludeInactive(membershipId);
    if (!membership) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    if (membership.status !== MEMBERSHIP_STATUS.deactivated) {
      return membership;
    }
    const updated = await this.repo.setStatus(membershipId, MEMBERSHIP_STATUS.active);
    if (!updated) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.reactivate",
        resourceType: "membership",
        resourceId: membershipId,
        before: membership as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  async restoreMember(
    membershipId: ObjectId,
    ctx: MembershipContext,
  ): Promise<MembershipDocument> {
    const membership = await this.repo.findByIdIncludeInactive(membershipId);
    if (!membership) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    if (membership.status !== MEMBERSHIP_STATUS.deleted) {
      return membership;
    }
    if (!membership.teamId) {
      await this.checkSeatLimit();
    }
    const updated = await this.repo.setStatus(membershipId, MEMBERSHIP_STATUS.active);
    if (!updated) {
      throw new MembershipNotFoundError(membershipId.toString());
    }
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.restore",
        resourceType: "membership",
        resourceId: membershipId,
        before: membership as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  async changeRole(
    membershipId: ObjectId,
    newRoleId: ObjectId,
    ctx: MembershipContext,
  ): Promise<MembershipDocument> {
    const before = await this.repo.findById(membershipId);
    if (!before) {
      throw new MembershipNotFoundError(membershipId.toString());
    }

    await this.validateRole(newRoleId, before.teamId);

    if (!before.teamId) {
      const oldRole = await this.db
        .collection<RoleDocument>("roles")
        .findOne({ _id: before.roleId });

      if (oldRole?.name === "org_admin") {
        const newRole = await this.db
          .collection<RoleDocument>("roles")
          .findOne({ _id: newRoleId });

        if (newRole?.name !== "org_admin") {
          const adminCount = await this.repo.countOrgAdmins();
          if (adminCount <= 1) {
            throw new LastOrgAdminError();
          }
        }
      }
    }

    const updated = await this.repo.updateRole(membershipId, newRoleId);
    if (!updated) {
      throw new MembershipNotFoundError(membershipId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "member.role_change",
        resourceType: "membership",
        resourceId: membershipId,
        before: { roleId: before.roleId },
        after: { roleId: updated.roleId },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async listOrgMembers(
    options: MembershipQueryOptions,
  ): Promise<{ members: OrgMemberWithTeams[]; total: number }> {
    const { members, total } = await this.repo.findByOrg(options);
    const userIds = [...new Set(members.map((m) => m.userId))];
    const teamSummaries = await this.repo.findTeamSummariesByUserIds(userIds);
    const teamsByUserId = new Map<string, OrgMemberWithTeams["teams"]>();
    for (const row of teamSummaries) {
      teamsByUserId.set(row.userId.toString(), row.teams);
    }
    const credentialIds = await findCredentialUserIds(this.db, userIds);
    const membersWithTeams: OrgMemberWithTeams[] = members.map((m) => ({
      ...m,
      teams: teamsByUserId.get(m.userId.toString()) ?? [],
      hasCredential: credentialIds.has(m.userId.toString()),
    }));
    return { members: membersWithTeams, total };
  }

  async listTeamMembers(
    teamId: ObjectId,
  ): Promise<MembershipWithDetails[]> {
    return this.repo.findByTeam(teamId);
  }

  /**
   * Org members who are not already on the team, plus the team roles
   * a team creator can assign.
   */
  async listAddableOrgMembers(teamId: ObjectId): Promise<{
    candidates: { userId: string; name: string; email: string }[];
    roles: { _id: string; name: string }[];
  }> {
    const [{ members }, teamMembers, roles] = await Promise.all([
      this.repo.findByOrg({ limit: 1000, offset: 0 }),
      this.repo.findByTeam(teamId),
      this.db
        .collection<RoleDocument>("roles")
        .find({ name: { $in: [...TEAM_LEVEL_ROLES] } })
        .toArray(),
    ]);

    const onTeam = new Set(teamMembers.map((member) => member.user.id));
    const candidates = members
      .filter((member) => member.user?.id && !onTeam.has(member.user.id))
      .map((member) => ({
        userId: member.user.id,
        name: member.user.name ?? "",
        email: member.user.email ?? "",
      }))
      .sort((a, b) =>
        (a.name || a.email).localeCompare(b.name || b.email, undefined, {
          sensitivity: "base",
        }),
      );

    const roleOrder = ["team_member", "team_admin"];
    const assignableRoles = roles
      .slice()
      .sort(
        (a, b) => roleOrder.indexOf(a.name) - roleOrder.indexOf(b.name),
      )
      .map((role) => ({ _id: role._id.toString(), name: role.name }));

    return { candidates, roles: assignableRoles };
  }

  async getMember(
    membershipId: ObjectId,
  ): Promise<MembershipWithDetails | null> {
    return this.repo.findByIdWithDetails(membershipId);
  }

  async getUserPermissions(
    userId: ObjectId,
  ): Promise<{ permissions: string[]; roles: string[] }> {
    const memberships = await this.repo.findByUser(userId);
    if (memberships.length === 0) {
      return { permissions: [], roles: [] };
    }

    const roleIds = [...new Set(memberships.map((m) => m.roleId.toString()))].map(
      (id) => new ObjectId(id),
    );

    const roles = await this.db
      .collection<RoleDocument>("roles")
      .find({ _id: { $in: roleIds } })
      .toArray();

    const roleNames = roles.map((r) => r.name);

    const rolePerms = await this.db
      .collection("rolePermissions")
      .find({ roleId: { $in: roleIds } })
      .toArray();

    const permissionIds = rolePerms.map(
      (rp) => rp.permissionId as ObjectId,
    );

    const permissions = await this.db
      .collection("permissions")
      .find({ _id: { $in: permissionIds } })
      .toArray();

    const permissionKeys = [...new Set(permissions.map((p) => p.key as string))];

    return { permissions: permissionKeys, roles: roleNames };
  }

  // ── Private helpers ──────────────────────────────────────────────

  private async validateUserExists(userId: ObjectId): Promise<void> {
    const user = await this.db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ _id: userId });

    if (!user) {
      throw new UserNotFoundError(userId.toString());
    }
  }

  private async validateRole(
    roleId: ObjectId,
    teamId: ObjectId | null,
  ): Promise<RoleDocument> {
    const role = await this.db
      .collection<RoleDocument>("roles")
      .findOne({ _id: roleId });

    if (!role) {
      throw new RoleNotFoundError(roleId.toString());
    }

    const isOrgRole = (ORG_LEVEL_ROLES as readonly string[]).includes(role.name);
    const isTeamRole = (TEAM_LEVEL_ROLES as readonly string[]).includes(role.name);

    if (isOrgRole && teamId) {
      throw new InvalidRoleScopeError(role.name, false);
    }
    if (isTeamRole && !teamId) {
      throw new InvalidRoleScopeError(role.name, true);
    }

    return role;
  }

  private async ensureNotLastOrgAdmin(
    membership: MembershipDocument,
  ): Promise<void> {
    const role = await this.db
      .collection<RoleDocument>("roles")
      .findOne({ _id: membership.roleId });

    if (role?.name !== "org_admin") return;

    const adminCount = await this.repo.countOrgAdmins();
    if (adminCount <= 1) {
      throw new LastOrgAdminError();
    }
  }

  private async checkSeatLimit(): Promise<void> {
    const billing = await this.db
      .collection("billingAccounts")
      .findOne({ organizationId: this.orgId });

    if (!billing) return;

    const maxSeats = (billing.limits as { maxSeats: number }).maxSeats;
    if (maxSeats === -1) return;

    const currentCount = await this.repo.countOrgMembers();
    if (currentCount >= maxSeats) {
      throw new SeatLimitError(maxSeats);
    }
  }
}
