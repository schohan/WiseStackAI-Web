import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import type { OrganizationPlan } from "../organization/organization.schema";
import { ProjectRepository } from "./project.repository";
import {
  TIER_PROJECT_LIMITS,
  type CreateProjectInput,
  type UpdateProjectInput,
  type ProjectDocument,
  ProjectNameConflictError,
  ProjectNotFoundError,
  ProjectLimitError,
} from "./project.schema";

// ── Types ────────────────────────────────────────────────────────────

export interface ProjectWithStats extends ProjectDocument {
  presetCount: number;
  datasetCount: number;
  evaluationCount: number;
}

interface ProjectContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Service ──────────────────────────────────────────────────────────

export class ProjectService {
  private repo: ProjectRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new ProjectRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  async createProject(
    teamId: ObjectId,
    input: CreateProjectInput,
    ctx: ProjectContext,
  ): Promise<ProjectDocument> {
    const slug = this.generateSlug(input.name);

    const existing = await this.repo.findBySlugInTeam(teamId, slug);
    if (existing) {
      throw new ProjectNameConflictError(input.name);
    }

    await this.checkProjectLimit(teamId);

    const project = await this.repo.create(teamId, input, slug, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "project.create",
        resourceType: "project",
        resourceId: project._id,
        after: project as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return project;
  }

  async updateProject(
    projectId: ObjectId,
    input: UpdateProjectInput,
    ctx: ProjectContext,
  ): Promise<ProjectDocument> {
    const before = await this.repo.findById(projectId);
    if (!before) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    let newSlug: string | undefined;
    if (input.name !== undefined && input.name !== before.name) {
      newSlug = this.generateSlug(input.name);
      const existing = await this.repo.findBySlugInTeam(before.teamId, newSlug);
      if (existing && !existing._id.equals(projectId)) {
        throw new ProjectNameConflictError(input.name);
      }
    }

    const updated = await this.repo.update(projectId, input, newSlug);
    if (!updated) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "project.update",
        resourceType: "project",
        resourceId: projectId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async archiveProject(
    projectId: ObjectId,
    ctx: ProjectContext,
  ): Promise<ProjectDocument> {
    const before = await this.repo.findById(projectId);
    if (!before) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    const archived = await this.repo.archive(projectId);
    if (!archived) {
      throw new ProjectNotFoundError(projectId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "project.delete",
        resourceType: "project",
        resourceId: projectId,
        before: before as unknown as Record<string, unknown>,
        after: archived as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return archived;
  }

  async listProjects(teamId: ObjectId): Promise<ProjectWithStats[]> {
    const projects = await this.repo.findByTeam(teamId);

    return Promise.all(
      projects.map(async (project) => {
        const [presetCount, datasetCount, evaluationCount] = await Promise.all([
          this.db
            .collection("presets")
            .countDocuments({
              projectId: project._id,
              organizationId: this.orgId,
            }),
          this.db
            .collection("goldenDatasets")
            .countDocuments({
              projectId: project._id,
              organizationId: this.orgId,
            }),
          this.db
            .collection("evaluations")
            .countDocuments({
              projectId: project._id,
              organizationId: this.orgId,
            }),
        ]);

        return { ...project, presetCount, datasetCount, evaluationCount };
      }),
    );
  }

  async getProject(projectId: ObjectId): Promise<ProjectWithStats | null> {
    const project = await this.repo.findById(projectId);
    if (!project) return null;

    const [presetCount, datasetCount, evaluationCount] = await Promise.all([
      this.db
        .collection("presets")
        .countDocuments({
          projectId: project._id,
          organizationId: this.orgId,
        }),
      this.db
        .collection("goldenDatasets")
        .countDocuments({
          projectId: project._id,
          organizationId: this.orgId,
        }),
      this.db
        .collection("evaluations")
        .countDocuments({
          projectId: project._id,
          organizationId: this.orgId,
        }),
    ]);

    return { ...project, presetCount, datasetCount, evaluationCount };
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

  private async checkProjectLimit(teamId: ObjectId): Promise<void> {
    const org = await this.db
      .collection("organizations")
      .findOne({ _id: this.orgId });

    if (!org) return;

    const plan = org.plan as OrganizationPlan;
    const limit = TIER_PROJECT_LIMITS[plan];

    if (limit === -1) return;

    const currentCount = await this.repo.countByTeam(teamId);
    if (currentCount >= limit) {
      throw new ProjectLimitError(limit);
    }
  }
}
