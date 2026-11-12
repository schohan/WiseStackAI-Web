import type { ObjectId } from "mongodb";

// ── Collection ───────────────────────────────────────────────────────

export const MEMBERSHIPS_COLLECTION = "memberships";

// ── Membership status (org user lifecycle) ───────────────────────────

export const MEMBERSHIP_STATUS = {
  active: "active",
  deactivated: "deactivated",
  deleted: "deleted",
} as const;

export type MembershipStatus =
  (typeof MEMBERSHIP_STATUS)[keyof typeof MEMBERSHIP_STATUS];

// ── Document interface ───────────────────────────────────────────────

export interface MembershipDocument {
  _id: ObjectId;
  userId: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId | null;
  roleId: ObjectId;
  /** active = full access; deactivated = no access, reversible; deleted = soft-deleted, restorable */
  status?: MembershipStatus;
  deactivatedAt?: Date;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreateMembershipInput {
  userId: ObjectId;
  roleId: ObjectId;
  teamId?: ObjectId | null;
}

export interface MembershipQueryOptions {
  limit: number;
  offset: number;
  /** If true, include deactivated and soft-deleted members (for org admin list). */
  includeInactive?: boolean;
}

// ── Role scope constants ─────────────────────────────────────────────

export const ORG_LEVEL_ROLES = [
  "org_admin",
  "org_member",
  "viewer",
] as const;

export const TEAM_LEVEL_ROLES = [
  "team_admin",
  "team_member",
] as const;

export type OrgLevelRole = (typeof ORG_LEVEL_ROLES)[number];
export type TeamLevelRole = (typeof TEAM_LEVEL_ROLES)[number];

// ── Enriched membership (joined with user + role) ────────────────────

export interface MembershipWithDetails extends MembershipDocument {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
  };
  role: {
    name: string;
    scope: string;
    description: string;
  };
}

/** Team membership summary for display (e.g. on org members list). */
export interface MemberTeamSummary {
  teamId: string;
  teamName: string;
  roleName: string;
}

export interface OrgMemberWithTeams extends MembershipWithDetails {
  teams: MemberTeamSummary[];
  /** True when the user has an email/password account. OAuth-only users are false. */
  hasCredential: boolean;
}

// ── Error classes ────────────────────────────────────────────────────

export class MembershipNotFoundError extends Error {
  constructor(id: string) {
    super(`Membership "${id}" not found`);
    this.name = "MembershipNotFoundError";
  }
}

export class LastOrgAdminError extends Error {
  constructor() {
    super("Cannot remove the last org_admin from the organization");
    this.name = "LastOrgAdminError";
  }
}

export class DuplicateMembershipError extends Error {
  constructor(userId: string, scope: string) {
    super(`User "${userId}" already has a membership in this ${scope}`);
    this.name = "DuplicateMembershipError";
  }
}

export class InvalidRoleScopeError extends Error {
  constructor(roleName: string, expectsTeam: boolean) {
    const msg = expectsTeam
      ? `Role "${roleName}" is team-scoped but no teamId was provided`
      : `Role "${roleName}" is org-scoped but a teamId was provided`;
    super(msg);
    this.name = "InvalidRoleScopeError";
  }
}

export class SeatLimitError extends Error {
  constructor(maxSeats: number) {
    super(`Organization seat limit of ${maxSeats} has been reached`);
    this.name = "SeatLimitError";
  }
}

export class UserNotFoundError extends Error {
  constructor(id: string) {
    super(`User "${id}" not found`);
    this.name = "UserNotFoundError";
  }
}

export class NotOrganizationMemberError extends Error {
  constructor() {
    super("Only people who already belong to this organization can join a team");
    this.name = "NotOrganizationMemberError";
  }
}

export class RoleNotFoundError extends Error {
  constructor(id: string) {
    super(`Role "${id}" not found`);
    this.name = "RoleNotFoundError";
  }
}
