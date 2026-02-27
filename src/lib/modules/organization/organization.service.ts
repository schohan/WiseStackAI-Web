import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { InviteRepository } from "../invites/invite.repository";
import {
  DEFAULT_BILLING_LIMITS,
  type CreateOrganizationInput,
  type UpdateOrganizationInput,
  type OrganizationDocument,
  type OrganizationPlan,
} from "./organization.schema";
import { OrganizationRepository } from "./organization.repository";

// ── Types ────────────────────────────────────────────────────────────

export interface OrganizationWithStats extends OrganizationDocument {
  memberCount: number;
  teamCount: number;
}

interface ProvisionContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Service ──────────────────────────────────────────────────────────

export class OrganizationService {
  private repo: OrganizationRepository;
  private auditRepo: AuditLogRepository;

  constructor(private db: Db) {
    this.repo = new OrganizationRepository(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async createOrganization(
    input: CreateOrganizationInput,
    ctx: ProvisionContext,
  ): Promise<OrganizationDocument> {
    const existing = await this.repo.findBySlug(input.slug);
    if (existing) {
      throw new SlugConflictError(input.slug);
    }

    const owner = await this.db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ email: input.ownerEmail });
    const ownerId = owner ? new ObjectId(owner._id) : null;

    const org = await this.repo.create(input, ownerId);
    const orgId = org._id;

    await this.createBillingAccount(orgId, input.plan);
    const defaultTeamId = await this.createDefaultTeam(orgId, ctx.actorId);

    if (owner) {
      const ownerOid = new ObjectId(owner._id);
      await this.createOwnerMembership(orgId, ownerOid);
      await this.createTeamAdminMembership(orgId, defaultTeamId, ownerOid);
    } else {
      await this.createOwnerInvite(orgId, input.ownerEmail, ctx.actorId);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "org.create",
        resourceType: "organization",
        resourceId: orgId,
        after: org as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return org;
  }

  async updateOrganization(
    orgId: ObjectId,
    input: UpdateOrganizationInput,
    ctx: ProvisionContext,
  ): Promise<OrganizationDocument> {
    const before = await this.repo.findById(orgId);
    if (!before) {
      throw new OrgNotFoundError(orgId.toString());
    }

    const updated = await this.repo.update(orgId, input);
    if (!updated) {
      throw new OrgNotFoundError(orgId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "org.update",
        resourceType: "organization",
        resourceId: orgId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async getOrganization(orgId: ObjectId): Promise<OrganizationWithStats | null> {
    const org = await this.repo.findById(orgId);
    if (!org) return null;

    const [memberCount, teamCount] = await Promise.all([
      this.db
        .collection("memberships")
        .countDocuments({ organizationId: orgId }),
      this.db
        .collection("teams")
        .countDocuments({ organizationId: orgId }),
    ]);

    return { ...org, memberCount, teamCount };
  }

  async suspendOrganization(
    orgId: ObjectId,
    ctx: ProvisionContext,
  ): Promise<OrganizationDocument> {
    const before = await this.repo.findById(orgId);
    if (!before) {
      throw new OrgNotFoundError(orgId.toString());
    }

    const updated = await this.repo.updateStatus(orgId, "suspended");
    if (!updated) {
      throw new OrgNotFoundError(orgId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "org.suspend",
        resourceType: "organization",
        resourceId: orgId,
        before: { status: before.status },
        after: { status: "suspended" },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async activateOrganization(
    orgId: ObjectId,
    ctx: ProvisionContext,
  ): Promise<OrganizationDocument> {
    const before = await this.repo.findById(orgId);
    if (!before) {
      throw new OrgNotFoundError(orgId.toString());
    }

    const updated = await this.repo.updateStatus(orgId, "active");
    if (!updated) {
      throw new OrgNotFoundError(orgId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "org.activate",
        resourceType: "organization",
        resourceId: orgId,
        before: { status: before.status },
        after: { status: "active" },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  // ── Private helpers ──────────────────────────────────────────────

  private async createBillingAccount(
    orgId: ObjectId,
    plan: OrganizationPlan,
  ): Promise<void> {
    const limits = DEFAULT_BILLING_LIMITS[plan];
    const now = new Date();

    await this.db.collection("billingAccounts").insertOne({
      organizationId: orgId,
      plan,
      tier: plan,
      limits,
      usage: {
        currentSeats: 0,
        evaluationsThisMonth: 0,
        datasetStorageUsedMb: 0,
      },
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      status: plan === "free" ? "active" : "trial",
      trialEndsAt: plan === "free" ? null : new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
      currentPeriodEndsAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  private async createDefaultTeam(
    orgId: ObjectId,
    createdBy: ObjectId,
  ): Promise<ObjectId> {
    const now = new Date();
    const result = await this.db.collection("teams").insertOne({
      organizationId: orgId,
      name: "General",
      slug: "general",
      description: "Default team",
      createdBy,
      createdAt: now,
      updatedAt: now,
    });
    return result.insertedId;
  }

  private async createOwnerMembership(
    orgId: ObjectId,
    userId: ObjectId,
  ): Promise<void> {
    const orgAdminRole = await this.db
      .collection("roles")
      .findOne({ name: "org_admin" });

    if (!orgAdminRole) {
      throw new Error("org_admin role not found — ensure RBAC seeds have run");
    }

    const now = new Date();
    await this.db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId: null,
      roleId: orgAdminRole._id,
      createdAt: now,
      updatedAt: now,
    });
  }

  private async createTeamAdminMembership(
    orgId: ObjectId,
    teamId: ObjectId,
    userId: ObjectId,
  ): Promise<void> {
    const role = await this.db
      .collection("roles")
      .findOne({ name: "team_admin" });

    if (!role) {
      throw new Error("team_admin role not found — ensure RBAC seeds have run");
    }

    const now = new Date();
    await this.db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId,
      roleId: role._id,
      createdAt: now,
      updatedAt: now,
    });
  }

  private async createOwnerInvite(
    orgId: ObjectId,
    email: string,
    invitedBy: ObjectId,
  ): Promise<void> {
    const inviteRepo = new InviteRepository(this.db, orgId);
    await inviteRepo.create({
      email,
      role: "org_admin",
      invitedBy,
    });
  }
}

// ── Error classes ────────────────────────────────────────────────────

export class SlugConflictError extends Error {
  constructor(slug: string) {
    super(`Organization slug "${slug}" is already taken`);
    this.name = "SlugConflictError";
  }
}

export class OrgNotFoundError extends Error {
  constructor(id: string) {
    super(`Organization "${id}" not found`);
    this.name = "OrgNotFoundError";
  }
}
