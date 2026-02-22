import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";

// ── Collection ───────────────────────────────────────────────────────

export const TEAMS_COLLECTION = "teams";

// ── Document ─────────────────────────────────────────────────────────

export interface TeamDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  name: string;
  slug: string;
  description?: string;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreateTeamInput {
  name: string;
  description?: string;
}

export interface UpdateTeamInput {
  name?: string;
  description?: string;
}

// ── Tier limits (teams per org) ──────────────────────────────────────
// -1 means unlimited

export const TIER_TEAM_LIMITS: Record<OrganizationPlan, number> = {
  free: 1,
  team: 3,
  platform: 10,
  enterprise: -1,
};

// ── Error classes ────────────────────────────────────────────────────

export class TeamNameConflictError extends Error {
  constructor(name: string) {
    super(`Team name "${name}" already exists in this organization`);
    this.name = "TeamNameConflictError";
  }
}

export class TeamNotFoundError extends Error {
  constructor(id: string) {
    super(`Team "${id}" not found`);
    this.name = "TeamNotFoundError";
  }
}

export class TeamLimitError extends Error {
  constructor(limit: number) {
    super(
      `Organization has reached the team limit (${limit}) for its current plan. Please upgrade to create more teams.`,
    );
    this.name = "TeamLimitError";
  }
}

export class TeamHasActiveProjectsError extends Error {
  constructor(teamId: string) {
    super(
      `Team "${teamId}" has active projects. Archive all projects before deleting the team.`,
    );
    this.name = "TeamHasActiveProjectsError";
  }
}

export class DefaultTeamDeleteError extends Error {
  constructor() {
    super('The default "General" team cannot be deleted');
    this.name = "DefaultTeamDeleteError";
  }
}
