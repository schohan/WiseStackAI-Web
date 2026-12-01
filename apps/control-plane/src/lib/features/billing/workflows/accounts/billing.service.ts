import { type Db, ObjectId } from "mongodb";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { BillingRepository } from "./billing.repository";
import {
  deleteDriftAddOnSubscriptionItem,
  isStripeConfigured,
} from "./stripe";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import {
  TIER_LIMITS,
  resolveEffectiveLimits,
  type BillingAccountDocument,
  type LimitCheckResult,
  type CreditLedgerWriteOptions,
  type CreditUsageHistoryFilters,
  type CreditUsageRecordDocument,
  type CreditUsageReason,
  BillingAccountNotFoundError,
  BillingLimitExceededError,
  InvalidPlanError,
  InsufficientCreditsError,
} from "./billing.schema";
import {
  buildPlanUsageItems,
  type PlanUsageLimitItem,
  type PlanUsageLimitKey,
} from "./plan-usage";
import { getMonthlyCreditAllowance, getPlanTierConfig } from "./plan-config";
import {
  listCommerceEvents,
  recordCommerceEvent,
} from "./commerce-event.repository";
import type {
  CommerceEventListFilters,
  CommerceEventView,
  RecordCommerceEventInput,
} from "./commerce-event.schema";

export type { PlanUsageLimitItem } from "./plan-usage";

export interface PlanUsageSummary {
  plan: OrganizationPlan;
  creditBalance: number;
  limits: PlanUsageLimitItem[];
  hasLimitReached: boolean;
}

// ── Types ────────────────────────────────────────────────────────────

interface BillingContext {
  headers: Headers;
  actorId: ObjectId;
}

const VALID_PLANS: OrganizationPlan[] = [
  "free",
  "starter",
  "growth",
  "business",
  "enterprise",
];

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

  async enforceBenchmarkLimit(): Promise<void> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const { maxBenchmarksPerMonth } = account.limits;
    if (maxBenchmarksPerMonth === -1) return;

    const { benchmarksThisMonth } = account.usage;

    if (benchmarksThisMonth >= maxBenchmarksPerMonth) {
      throw new BillingLimitExceededError(
        "benchmarks per month",
        benchmarksThisMonth,
        maxBenchmarksPerMonth,
      );
    }
  }

  /** Current benchmark credit balance (0 if no account). */
  async getBalance(): Promise<number> {
    return this.repo.getBalance();
  }

  /** Credit usage history with optional filters. */
  async getUsageHistory(
    filters: CreditUsageHistoryFilters = {},
  ): Promise<CreditUsageRecordDocument[]> {
    return this.repo.getUsageHistory(filters);
  }

  /**
   * Deduct credits (e.g. on benchmark run). Throws InsufficientCreditsError if balance too low.
   */
  async deductCredits(
    amount: number,
    reason: CreditUsageReason,
    options: CreditLedgerWriteOptions = {},
    ctx?: BillingContext,
  ): Promise<number> {
    if (amount <= 0) {
      throw new Error("deductCredits amount must be positive");
    }
    const newBalance = await this.repo.deductCredits(amount, reason, options);
    if (newBalance === null) {
      const current = await this.repo.getBalance();
      throw new InsufficientCreditsError(current, amount);
    }
    if (ctx) {
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: this.orgId,
          actor: { userId: ctx.actorId, type: "user" },
          action: "billing.credit_deduct",
          resourceType: "billingAccount",
          resourceId: null,
          before: null,
          after: {
            amount,
            reason,
            newBalance,
            ...(options.benchmarkId && {
              benchmarkId: options.benchmarkId.toString(),
            }),
          },
          headers: ctx.headers,
        }),
      );
    }
    return newBalance;
  }

  /**
   * Add credits (e.g. top-up, plan allowance). Throws if billing account missing.
   */
  async addCredits(
    amount: number,
    reason: CreditUsageReason,
    options: CreditLedgerWriteOptions = {},
    ctx?: BillingContext,
  ): Promise<number> {
    if (amount <= 0) {
      throw new Error("addCredits amount must be positive");
    }
    const newBalance = await this.repo.addCredits(amount, reason, options);
    if (ctx) {
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: this.orgId,
          actor: { userId: ctx.actorId, type: "user" },
          action: "billing.credit_add",
          resourceType: "billingAccount",
          resourceId: null,
          before: null,
          after: {
            amount,
            reason,
            newBalance,
            ...(options.referenceId && { referenceId: options.referenceId }),
          },
          headers: ctx.headers,
        }),
      );
    }
    return newBalance;
  }

  /**
   * If drift add-on was set to cancel at period end and the period has ended,
   * remove the subscription item in Stripe and clear drift state (UC-P.4).
   */
  async reconcileDriftAddOnAtPeriodEnd(): Promise<void> {
    const account = await this.repo.findByOrg();
    if (!account) return;
    if (
      !account.driftAddOnCancelAtPeriodEnd ||
      !account.driftAddOnSubscriptionItemId ||
      !account.currentPeriodEndsAt ||
      account.currentPeriodEndsAt > new Date()
    ) {
      return;
    }
    if (!isStripeConfigured()) return;

    try {
      await deleteDriftAddOnSubscriptionItem(
        account.driftAddOnSubscriptionItemId,
      );
    } catch {
      // Item may already be deleted (e.g. subscription cancelled); clear state anyway
    }
    await this.repo.updateStripeFields({
      driftTrackingEnabled: false,
      driftAddOnSubscriptionItemId: null,
      driftAddOnCancelAtPeriodEnd: false,
    });
  }

  async getPlanUsageSummary(): Promise<PlanUsageSummary> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const counts = await this.getLiveUsageCounts(account);
    const tierLimits = TIER_LIMITS[account.plan];
    const limits = buildPlanUsageItems(tierLimits, counts);

    return {
      plan: account.plan,
      creditBalance: account.creditBalance ?? 0,
      limits,
      hasLimitReached: limits.some((item) => item.atLimit),
    };
  }

  async getBillingStatus(): Promise<
    BillingAccountDocument & { usagePercentages: Record<string, number> }
  > {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    await this.reconcileDriftAddOnAtPeriodEnd();
    const accountAfter = await this.repo.findByOrg();
    const current = accountAfter ?? account;

    const liveCounts = await this.getLiveUsageCounts(current);
    const effectiveLimits = resolveEffectiveLimits(
      current.plan,
      current.limits,
    );

    const usagePercentages: Record<string, number> = {};
    const limitKeys = Object.keys(effectiveLimits) as Array<
      keyof typeof effectiveLimits
    >;

    for (const key of limitKeys) {
      const limit = effectiveLimits[key];
      if (limit === -1) {
        usagePercentages[key] = 0;
        continue;
      }
      const usageValue = liveCounts[key as PlanUsageLimitKey];
      usagePercentages[key] = limit > 0
        ? Math.round((usageValue / limit) * 100)
        : 0;
    }

    return {
      ...current,
      limits: effectiveLimits,
      creditBalance: current.creditBalance ?? 0,
      usage: {
        ...current.usage,
        currentSeats: liveCounts.maxSeats,
        benchmarksThisMonth: liveCounts.maxBenchmarksPerMonth,
        datasetStorageUsedMb: liveCounts.maxDatasetStorageMb,
      },
      usagePercentages,
    };
  }

  /**
   * Create a billing account from the organization's current plan when one
   * is missing. Returns the existing account when it is already present.
   */
  async ensureBillingAccount(
    ctx: BillingContext,
  ): Promise<BillingAccountDocument> {
    const existing = await this.repo.findByOrg();
    if (existing) return existing;

    const org = await this.db
      .collection(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: this.orgId }, { projection: { plan: 1 } });
    const plan = normalizeOrganizationPlan(
      typeof org?.plan === "string" ? org.plan : "free",
    );
    const created = await this.repo.create(plan);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "billing.account_create",
        resourceType: "billingAccount",
        resourceId: created._id,
        after: created as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return created;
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
      const created = await this.repo.create(newPlan);
      await this.db.collection(ORGANIZATIONS_COLLECTION).updateOne(
        { _id: this.orgId },
        { $set: { plan: newPlan, updatedAt: new Date() } },
      );
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: this.orgId,
          actor: { userId: ctx.actorId, type: "user" },
          action: "billing.account_create",
          resourceType: "billingAccount",
          resourceId: created._id,
          after: created as unknown as Record<string, unknown>,
          headers: ctx.headers,
        }),
      );
      return created;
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

  /**
   * Demo/dev: change plan tier, refresh stored workspace limit, and grant plan credits.
   */
  async applyMockPlanChange(
    newPlan: OrganizationPlan,
    ctx: BillingContext,
  ): Promise<{
    plan: OrganizationPlan;
    limits: BillingAccountDocument["limits"];
    creditBalance: number;
    planChanged: boolean;
  }> {
    const before = await this.repo.findByOrg();
    if (!before) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }

    const updated = await this.changePlan(newPlan, ctx);
    const planChanged =
      normalizeOrganizationPlan(before.plan) !== normalizeOrganizationPlan(newPlan);

    let creditBalance = updated.creditBalance ?? 0;
    if (planChanged) {
      const allowance = getMonthlyCreditAllowance(newPlan);
      const referenceId = `mock_plan_${newPlan}_${Date.now()}`;
      let creditsAdded = 0;
      if (allowance > 0) {
        creditBalance = await this.addCredits(
          allowance,
          "plan_allowance",
          { referenceId },
          ctx,
        );
        creditsAdded = allowance;
      }
      const price = getPlanTierConfig(newPlan).priceUsdMonthly;
      await this.recordCommerceEvent({
        kind: "plan_change",
        source: "mock",
        paymentStatus: "simulated",
        creditsAdded,
        amountCents: price == null ? null : Math.round(price * 100),
        currency: price == null ? null : "usd",
        planFrom: normalizeOrganizationPlan(before.plan),
        planTo: updated.plan,
        actorUserId: ctx.actorId,
        idempotencyKey: referenceId,
        referenceId,
      });
    }

    return {
      plan: updated.plan,
      limits: updated.limits,
      creditBalance,
      planChanged,
    };
  }

  async updateAutoTopOff(settings: {
    enabled: boolean;
    threshold: number;
    packId: string;
  }): Promise<BillingAccountDocument> {
    const account = await this.repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }
    const updated = await this.repo.updateAutoTopOff(settings);
    if (!updated) {
      throw new BillingAccountNotFoundError(this.orgId.toString());
    }
    return updated;
  }

  async findAccountPlan(): Promise<OrganizationPlan | null> {
    const account = await this.repo.findByOrg();
    return account?.plan ?? null;
  }

  /**
   * Append-only commercial history for purchases, plan changes, and payments.
   * Callers that already applied credits should record the outcome here.
   */
  async recordCommerceEvent(
    input: Omit<RecordCommerceEventInput, "organizationId">,
  ): Promise<void> {
    await recordCommerceEvent(this.db, {
      ...input,
      organizationId: this.orgId,
    });
  }

  async listCommerceEvents(
    filters: CommerceEventListFilters = {},
  ): Promise<{ events: CommerceEventView[]; total: number; limit: number; offset: number }> {
    return listCommerceEvents(this.db, this.orgId, filters);
  }

  // ── Private helpers ──────────────────────────────────────────────

  private async getLiveUsageCounts(
    account: BillingAccountDocument,
  ): Promise<Record<PlanUsageLimitKey, number>> {
    const [maxSeats, maxTeams, maxWorkspaces, maxGoldenDatasets, maxMonitoredEvals] = await Promise.all([
      this.db
        .collection("memberships")
        .countDocuments({ organizationId: this.orgId }),
      this.db.collection("teams").countDocuments({ organizationId: this.orgId }),
      this.db.collection("presets").countDocuments({ organizationId: this.orgId }),
      this.db
        .collection("goldenDatasets")
        .countDocuments({ organizationId: this.orgId }),
      // Benchmarks (and decisions) with drift watch on.
      this.db
        .collection("benchmarks")
        .countDocuments({ organizationId: this.orgId, "driftWatch.enabled": true, status: { $ne: "archived" } }),
    ]);

    return {
      maxSeats,
      maxTeams,
      maxWorkspaces,
      maxGoldenDatasets,
      maxMonitoredEvals,
      maxProjectsPerTeam: 0,
      maxDatasetStorageMb: account.usage.datasetStorageUsedMb ?? 0,
      maxBenchmarksPerMonth: account.usage.benchmarksThisMonth ?? 0,
      maxRecommendationsPerMonth: 0,
    };
  }

  private resolveCurrentUsage(
    account: BillingAccountDocument,
    limitKey: keyof typeof TIER_LIMITS.free,
  ): number {
    switch (limitKey) {
      case "maxSeats":
        return account.usage.currentSeats;
      case "maxBenchmarksPerMonth":
        return account.usage.benchmarksThisMonth;
      case "maxDatasetStorageMb":
        return account.usage.datasetStorageUsedMb;
      default:
        return 0;
    }
  }
}
