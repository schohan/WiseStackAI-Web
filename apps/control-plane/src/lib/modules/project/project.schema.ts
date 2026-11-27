import type { ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";

// ── Collection ───────────────────────────────────────────────────────

export const PROJECTS_COLLECTION = "projects";

// ── Status ───────────────────────────────────────────────────────────

export type ProjectStatus = "active" | "archived";

// ── Document ─────────────────────────────────────────────────────────

export interface ProjectDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  teamId: ObjectId;
  name: string;
  slug: string;
  description?: string;
  status: ProjectStatus;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreateProjectInput {
  name: string;
  description?: string;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
}

// ── Tier limits (projects per team) ──────────────────────────────────
// -1 means unlimited

export const TIER_PROJECT_LIMITS: Record<OrganizationPlan, number> = {
  free: 2,
  team: 10,
  platform: 25,
  enterprise: -1,
};

// ── Error classes ────────────────────────────────────────────────────

export class ProjectNameConflictError extends Error {
  constructor(name: string) {
    super(`Project name "${name}" already exists in this team`);
    this.name = "ProjectNameConflictError";
  }
}

export class ProjectNotFoundError extends Error {
  constructor(id: string) {
    super(`Project "${id}" not found`);
    this.name = "ProjectNotFoundError";
  }
}

export class ProjectLimitError extends Error {
  constructor(limit: number) {
    super(
      `Team has reached the project limit (${limit}) for its current plan. Please upgrade to create more projects.`,
    );
    this.name = "ProjectLimitError";
  }
}
