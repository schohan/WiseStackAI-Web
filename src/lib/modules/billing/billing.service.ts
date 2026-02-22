import { type Db, ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";
import { ORGANIZATIONS_COLLECTION } from "../organization/organization.schema";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { BillingRepository } from "./billing.repository";
import {
  TIER_LIMITS,
  type BillingAccountDocument,
  type LimitCheckResult,
  BillingAccountNotFoundError,
  BillingLimitExceededError,
  InvalidPlanError,
} from "./billing.schema";

// ── Types ────────────────────────────────────────────────────────────

interface BillingContext {
  headers: Headers;
  actorId: ObjectId;
}

const VALID_PLANS: OrganizationPlan[] = ["free", "team", "platform", "enterprise"];

// ── Service ──────────────────────────────────────────────────────────

export class BillingService {
  private repo: BillingRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new BillingRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  async createBillingAccount(
    plan: OrganizationPlan,
  ): Promise<BillingAccountDocument> {
    if (!VALID_PLANS.includes(plan)) {
      throw new InvalidPlanError(plan);
    }

    return this.repo.create(plan);
  }

  async checkLimit(
    limitKey: keyof typeof TIER_LIMITS.free,
  ): Promise<LimitCheckResult> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const limit = account.limits[limitKey];

    if (limit === -1) {
      return { allowed: true, current: 0, limit: -1, percentUsed: 0 };
    }

    const current = this.resolveCurrentUsage(account, limitKey);

    return {
      allowed: current < limit,
      current,
      limit,
      percentUsed: limit > 0 ? Math.round((current / limit) * 100) : 0,
    };
  }

  async enforceSeatLimit(): Promise<void> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const { maxSeats } = account.limits;
    if (maxSeats === -1) return;

    const currentSeats = await this.db
      .collection("memberships")
      .countDocuments({ organizationId: this.orgId });

    if (currentSeats >= maxSeats) {
      throw new BillingLimitExceededError("seats", currentSeats, maxSeats);
    }
  }

  async enforceTeamLimit(): Promise<void> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const { maxTeams } = account.limits;
    if (maxTeams === -1) return;

    const currentTeams = await this.db
      .collection("teams")
      .countDocuments({ organizationId: this.orgId });

    if (currentTeams >= maxTeams) {
      throw new BillingLimitExceededError("teams", currentTeams, maxTeams);
    }
  }

  async enforceProjectLimit(teamId: ObjectId): Promise<void> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const { maxProjectsPerTeam } = account.limits;
    if (maxProjectsPerTeam === -1) return;

    const currentProjects = await this.db
      .collection("projects")
      .countDocuments({
        organizationId: this.orgId,
        teamId,
        status: "active",
      });

    if (currentProjects >= maxProjectsPerTeam) {
      throw new BillingLimitExceededError(
        "projects per team",
        currentProjects,
        maxProjectsPerTeam,
      );
    }
  }

  async enforceEvaluationLimit(): Promise<void> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const { maxEvaluationsPerMonth } = account.limits;
    if (maxEvaluationsPerMonth === -1) return;

    const { evaluationsThisMonth } = account.usage;

    if (evaluationsThisMonth >= maxEvaluationsPerMonth) {
      throw new BillingLimitExceededError(
        "evaluations per month",
        evaluationsThisMonth,
        maxEvaluationsPerMonth,
      );
    }
  }

  async getBillingStatus(): Promise<
    BillingAccountDocument & { usagePercentages: Record<string, number> }
  > {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const currentSeats = await this.db
      .collection("memberships")
      .countDocuments({ organizationId: this.orgId });

    const usagePercentages: Record<string, number> = {};
    const limitKeys = Object.keys(account.limits) as Array<
      keyof typeof account.limits
    >;

    for (const key of limitKeys) {
      const limit = account.limits[key];
      if (limit === -1) {
        usagePercentages[key] = 0;
        continue;
      }
      const current = key === "maxSeats"
        ? currentSeats
        : this.resolveCurrentUsage(account, key);
      usagePercentages[key] = limit > 0
        ? Math.round((current / limit) * 100)
        : 0;
    }

    return {
      ...account,
      usage: { ...account.usage, currentSeats },
      usagePercentages,
    };
  }

  async changePlan(
    newPlan: OrganizationPlan,
    ctx: BillingContext,
  ): Promise<BillingAccountDocument> {
    if (!VALID_PLANS.includes(newPlan)) {
      throw new InvalidPlanError(newPlan);
    }

    const before = await this.repo.findByOrg();
    if (!before) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const updated = await this.repo.updatePlan(newPlan);
    if (!updated) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    await this.db
      .collection(ORGANIZATIONS_COLLECTION)
      .updateOne(
        { _id: this.orgId },
        { $set: { plan: newPlan, updatedAt: new Date() } },
      );

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "billing.tier_change",
        resourceType: "billingAccount",
        resourceId: updated._id,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  // ── Private helpers ──────────────────────────────────────────────

  private resolveCurrentUsage(
    account: BillingAccountDocument,
    limitKey: keyof typeof TIER_LIMITS.free,
  ): number {
    switch (limitKey) {
      case "maxSeats":
        return account.usage.currentSeats;
      case "maxEvaluationsPerMonth":
        return account.usage.evaluationsThisMonth;
      case "maxDatasetStorageMb":
        return account.usage.datasetStorageUsedMb;
      default:
        return 0;
    }
  }
}
