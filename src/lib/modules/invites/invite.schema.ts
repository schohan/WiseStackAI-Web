import type { ObjectId } from "mongodb";
import type { RoleName } from "../rbac/rbac.schema";

// ── Collection ───────────────────────────────────────────────────────

export const INVITES_COLLECTION = "invites";

/** Sent on signup when the visitor opened the invite link. */
export const INVITE_TOKEN_HEADER = "x-invite-token";

/** Shown when signup would ignore a pending invite and start a new organization. */
export const PENDING_INVITE_SIGNUP_MESSAGE =
  "You have a pending invite for this email. Open the invite link your admin shared to join that organization.";

/** Shown when signup through an invite link uses an email other than the invited one. */
export const INVITE_SIGNUP_EMAIL_MISMATCH_MESSAGE =
  "This invite is for a different email address. Sign up with the address the invite was sent to.";

/** Shown when signup carries an invite token that is unknown, expired or already used. */
export const INVITE_LINK_INVALID_MESSAGE =
  "This invite link is no longer valid. Ask your admin for a new one.";

// ── Role types ───────────────────────────────────────────────────────

export type InviteRole = Exclude<RoleName, "superadmin">;

export const ORG_SCOPED_ROLES: readonly InviteRole[] = [
  "org_admin",
  "org_member",
  "viewer",
];

export const TEAM_SCOPED_ROLES: readonly InviteRole[] = [
  "team_admin",
  "team_member",
];

export const ALL_INVITE_ROLES: readonly InviteRole[] = [
  ...ORG_SCOPED_ROLES,
  ...TEAM_SCOPED_ROLES,
];

// ── Document ─────────────────────────────────────────────────────────

export interface InviteDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId | null;
  email: string;
  role: InviteRole;
  token: string;
  invitedBy: ObjectId;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedBy: ObjectId | null;
  createdAt: Date;
  /** Outcome of the latest email for this invite, shown on the members page. */
  delivery?: InviteDelivery;
}

export interface InviteDelivery {
  /** `not_sent`: email sending is off in this environment; the admin shares the link by hand. */
  status: "sent" | "not_sent" | "failed";
  reason?: string;
  lastSentAt: Date;
  attempts: number;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreateInviteInput {
  email: string;
  role: InviteRole;
  teamId?: ObjectId;
  invitedBy: ObjectId;
}

// ── Query options ────────────────────────────────────────────────────

export interface InviteQueryOptions {
  limit: number;
  offset: number;
}

// ── Error classes ────────────────────────────────────────────────────

export class InviteNotFoundError extends Error {
  constructor(identifier: string) {
    super(`Invite "${identifier}" not found`);
    this.name = "InviteNotFoundError";
  }
}

export class InviteExpiredError extends Error {
  constructor(token: string) {
    super(`Invite token "${token}" has expired`);
    this.name = "InviteExpiredError";
  }
}

/** The signed-in account's email is not the address the invite was sent to. */
export class InviteEmailMismatchError extends Error {
  constructor() {
    super("This invite was sent to a different email address. Sign in with that address to accept it.");
    this.name = "InviteEmailMismatchError";
  }
}

export class InviteAlreadyAcceptedError extends Error {
  constructor(token: string) {
    super(`Invite token "${token}" has already been accepted`);
    this.name = "InviteAlreadyAcceptedError";
  }
}

export class DuplicateInviteError extends Error {
  constructor(email: string) {
    super(`A pending invite already exists for "${email}"`);
    this.name = "DuplicateInviteError";
  }
}

export class AlreadyMemberError extends Error {
  constructor(email: string, role: string) {
    super(`"${email}" is already a member with role "${role}"`);
    this.name = "AlreadyMemberError";
  }
}

export class SeatLimitError extends Error {
  constructor(maxSeats: number) {
    super(`Organization has reached its seat limit of ${maxSeats}`);
    this.name = "SeatLimitError";
  }
}

export class InvalidRoleScopeError extends Error {
  constructor(role: string, hasTeam: boolean) {
    const msg = hasTeam
      ? `Role "${role}" is org-scoped and cannot be assigned with a teamId`
      : `Role "${role}" is team-scoped and requires a teamId`;
    super(msg);
    this.name = "InvalidRoleScopeError";
  }
}
