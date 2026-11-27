import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import type { MembershipDoc } from "../../middleware/rbac";
import type { OrganizationPlan } from "../organization/organization.schema";
import { TeamRepository } from "./team.repository";
import {
  TIER_TEAM_LIMITS,
  type CreateTeamInput,
  type UpdateTeamInput,
  type TeamDocument,
  TeamNameConflictError,
  TeamNotFoundError,
  TeamLimitError,
  TeamHasActiveProjectsError,
  DefaultTeamDeleteError,
} from "./team.schema";

// ── Types ────────────────────────────────────────────────────────────

export interface TeamWithMemberCount extends TeamDocument {
  memberCount: number;
}

interface TeamContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Service ──────────────────────────────────────────────────────────

export class TeamService {
  private repo: TeamRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new TeamRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  async createTeam(
    input: CreateTeamInput,
    ctx: TeamContext,
  ): Promise<TeamDocument> {
    const slug = this.generateSlug(input.name);

    const existing = await this.repo.findBySlug(slug);
    if (existing) {
      throw new TeamNameConflictError(input.name);
    }

    await this.checkTeamLimit();

    const team = await this.repo.create(input, slug, ctx.actorId);

    await this.createTeamAdminMembership(team._id, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "team.create",
        resourceType: "team",
        resourceId: team._id,
        after: team as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return team;
  }

  async updateTeam(
    teamId: ObjectId,
    input: UpdateTeamInput,
    ctx: TeamContext,
  ): Promise<TeamDocument> {
    const before = await this.repo.findById(teamId);
    if (!before) {
      throw new TeamNotFoundError(teamId.toString());
    }

    let newSlug: string | undefined;
    if (input.name !== undefined && input.name !== before.name) {
      newSlug = this.generateSlug(input.name);
      const existing = await this.repo.findBySlug(newSlug);
      if (existing && !existing._id.equals(teamId)) {
        throw new TeamNameConflictError(input.name);
      }
    }

    const updated = await this.repo.update(teamId, input, newSlug);
    if (!updated) {
      throw new TeamNotFoundError(teamId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "team.update",
        resourceType: "team",
        resourceId: teamId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async deleteTeam(
    teamId: ObjectId,
    ctx: TeamContext,
  ): Promise<void> {
    const team = await this.repo.findById(teamId);
    if (!team) {
      throw new TeamNotFoundError(teamId.toString());
    }

    if (team.slug === "general") {
      throw new DefaultTeamDeleteError();
    }

    const activeProjectCount = await this.db
      .collection("projects")
      .countDocuments({ teamId, organizationId: this.orgId });

    if (activeProjectCount > 0) {
      throw new TeamHasActiveProjectsError(teamId.toString());
    }

    await this.db
      .collection<MembershipDoc>("memberships")
      .deleteMany({ teamId, organizationId: this.orgId });

    const deleted = await this.repo.delete(teamId);
    if (!deleted) {
      throw new TeamNotFoundError(teamId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "team.delete",
        resourceType: "team",
        resourceId: teamId,
        before: team as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
  }

  async listTeams(): Promise<TeamWithMemberCount[]> {
    const teams = await this.repo.findAll();

    const teamsWithCounts = await Promise.all(
      teams.map(async (team) => {
        const memberCount = await this.db
          .collection("memberships")
          .countDocuments({ teamId: team._id, organizationId: this.orgId });

        return { ...team, memberCount };
      }),
    );

    return teamsWithCounts;
  }

  async getTeam(teamId: ObjectId): Promise<TeamWithMemberCount | null> {
    const team = await this.repo.findById(teamId);
    if (!team) return null;

    const memberCount = await this.db
      .collection("memberships")
      .countDocuments({ teamId: team._id, organizationId: this.orgId });

    return { ...team, memberCount };
  }

  // ── Private helpers ──────────────────────────────────────────────

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-");
  }

  private async checkTeamLimit(): Promise<void> {
    const org = await this.db
      .collection("organizations")
      .findOne({ _id: this.orgId });

    if (!org) return;

    const plan = org.plan as OrganizationPlan;
    const limit = TIER_TEAM_LIMITS[plan];

    if (limit === -1) return;

    const currentCount = await this.repo.countByOrg();
    if (currentCount >= limit) {
      throw new TeamLimitError(limit);
    }
  }

  private async createTeamAdminMembership(
    teamId: ObjectId,
    userId: ObjectId,
  ): Promise<void> {
    const role = await this.db
      .collection("roles")
      .findOne({ name: "team_admin" });

    if (!role) {
      throw new Error("team_admin role not found — ensure RBAC seeds have run");
    }

    await this.db.collection<MembershipDoc>("memberships").insertOne({
      userId,
      organizationId: this.orgId,
      teamId,
      roleId: role._id,
      createdAt: new Date(),
    } as MembershipDoc);
  }
}
