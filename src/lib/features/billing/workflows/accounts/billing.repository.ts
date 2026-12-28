import { type ClientSession, type Db, ObjectId } from "mongodb";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
  BillingAccountNotFoundError,
  CreditBalanceUnchangedError,
  CreditLimitReachedError,
  InsufficientCreditsError,
  resolveEffectiveLimits,
  TIER_LIMITS,
  type BillingAccountDocument,
  type BillingLimits,
  type BillingUsageField,
  type CreditLedgerWriteOptions,
  type CreditUsageReason,
  type PAYMENT_REVERSAL_REASONS,
  type CreditUsageRecordDocument,
  type CreditUsageHistoryFilters,
} from "./billing.schema";
import {
  adjustedBalance,
  type CreditAdjustment,
  type CreditAdjustmentResult,
} from "./credit-adjustment";
import { FREE_SEED_CREDITS } from "./plan-config";
import { alertCreditLimit } from "./credit-limit-alert";
import { creditCapsFor, creditCapUsage } from "./credit-limits";
import { alertIfCreditsLow } from "./low-credit-alert";
import { queueAutoTopOff } from "./auto-top-off-queue";
import { mockPaymentsEnabled } from "./mock-payments";
import { isStripeConfigured } from "./stripe-client";
import { getCreditPack } from "./catalog";

function normalizeBillingLimits(
  doc: BillingAccountDocument,
): BillingAccountDocument {
  const plan = normalizeOrganizationPlan(doc.plan ?? "free");
  return {
    ...doc,
    plan,
    limits: resolveEffectiveLimits(plan, doc.limits),
  };
}

export class BillingRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  /** Find billing account by Stripe customer id (for webhook handlers). */
  static async findByStripeCustomerId(
    db: Db,
    stripeCustomerId: string,
  ): Promise<BillingAccountDocument | null> {
    return db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ stripeCustomerId });
  }

  /** Find billing account by Stripe subscription id (for webhook handlers). */
  static async findByStripeSubscriptionId(
    db: Db,
    stripeSubscriptionId: string,
  ): Promise<BillingAccountDocument | null> {
    return db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ stripeSubscriptionId });
  }

  async findByOrg(): Promise<BillingAccountDocument | null> {
    const doc = await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: this.orgId });
    if (!doc) return null;
    return normalizeBillingLimits(doc);
  }

  async create(planInput: OrganizationPlan): Promise<BillingAccountDocument> {
    const plan = normalizeOrganizationPlan(planInput);
    const now = new Date();
    const limits = { ...TIER_LIMITS[plan] };
    const seedCredits = plan === "free" ? FREE_SEED_CREDITS : 0;

    const doc: Omit<BillingAccountDocument, "_id"> = {
      organizationId: this.orgId,
      plan,
      limits,
      usage: {
        currentSeats: 0,
        benchmarksThisMonth: 0,
        datasetStorageUsedMb: 0,
      },
      creditBalance: seedCredits > 0 ? seedCredits : 0,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };

    const result = await this.db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .insertOne(doc);

    if (seedCredits > 0) {
      await this.db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({
        organizationId: this.orgId,
        amount: seedCredits,
        reason: plan === "free" ? "plan_allowance" : "monthly_allowance",
        createdAt: now,
      });
    }

    return { _id: result.insertedId, ...doc } as BillingAccountDocument;
  }

  async updatePlan(
    newPlanInput: OrganizationPlan,
  ): Promise<BillingAccountDocument | null> {
    const newPlan = normalizeOrganizationPlan(newPlanInput);
    const limits = { ...TIER_LIMITS[newPlan] };

    return this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId },
        {
          $set: {
            plan: newPlan,
            limits,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  /**
   * Update Stripe-related fields (customer id, subscription id, period end, status).
   * Used after checkout and by webhook handlers.
   */
  async updateStripeFields(fields: {
    stripeCustomerId?: string;
    stripeSubscriptionId?: string | null;
    currentPeriodEndsAt?: Date | null;
    cancelAtPeriodEnd?: boolean;
    scheduledPlan?: OrganizationPlan | null;
    status?: BillingAccountDocument["status"];
  }): Promise<BillingAccountDocument | null> {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (fields.stripeCustomerId !== undefined)
      set.stripeCustomerId = fields.stripeCustomerId;
    if (fields.stripeSubscriptionId !== undefined)
      set.stripeSubscriptionId = fields.stripeSubscriptionId ?? null;
    if (fields.currentPeriodEndsAt !== undefined)
      set.currentPeriodEndsAt = fields.currentPeriodEndsAt ?? null;
    if (fields.cancelAtPeriodEnd !== undefined)
      set.cancelAtPeriodEnd = fields.cancelAtPeriodEnd;
    if (fields.scheduledPlan !== undefined)
      set.scheduledPlan = fields.scheduledPlan;
    if (fields.status !== undefined) set.status = fields.status;

    return this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId },
        { $set: set },
        { returnDocument: "after" },
      );
  }

  /** Saves the organization's Stripe customer unless it already has one, and returns the one in use. */
  async claimStripeCustomerId(stripeCustomerId: string): Promise<string> {
    await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .updateOne(
        { organizationId: this.orgId, stripeCustomerId: { $not: { $type: "string" } } },
        { $set: { stripeCustomerId, updatedAt: new Date() } },
      );
    const account = await this.findByOrg();
    return account?.stripeCustomerId ?? stripeCustomerId;
  }

  async incrementUsage(
    field: BillingUsageField,
    amount: number,
  ): Promise<BillingAccountDocument | null> {
    return this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId },
        {
          $inc: { [`usage.${field}`]: amount },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after" },
      );
  }

  async resetMonthlyUsage(): Promise<BillingAccountDocument | null> {
    return this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId },
        {
          $set: {
            "usage.benchmarksThisMonth": 0,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  // ── Benchmark credits (Task 4.1) ───────────────────────────────────

  /** Returns current credit balance (0 if account missing or field not set). */
  async getBalance(): Promise<number> {
    const doc = await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOne(
        { organizationId: this.orgId },
        { projection: { creditBalance: 1 } },
      );
    return doc?.creditBalance ?? 0;
  }

  /** Paginated credit usage history. */
  async getUsageHistory(
    filters: CreditUsageHistoryFilters = {},
  ): Promise<CreditUsageRecordDocument[]> {
    const {
      limit = 50,
      offset = 0,
      from,
      to,
      benchmarkId,
      referenceId,
      reason,
    } = filters;

    const query: Record<string, unknown> = { organizationId: this.orgId };
    if (from ?? to) {
      query.createdAt = {};
      if (from) (query.createdAt as Record<string, Date>).$gte = from;
      if (to) (query.createdAt as Record<string, Date>).$lte = to;
    }
    if (benchmarkId) query.benchmarkId = benchmarkId;
    if (referenceId) query.referenceId = referenceId;
    if (reason) query.reason = reason;

    return this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .find(query)
      .sort({ createdAt: -1 })
      .skip(offset)
      .limit(Math.min(limit, 100))
      .toArray();
  }

  /**
   * Takes credits for a run. Returns the new balance, or null when the balance is too low, and throws
   * `CreditLimitReachedError` when a monthly limit doesn't cover it. The balance and the ledger row are
   * saved together. Every charge writes the same account, so of two at once MongoDB retries one, which
   * then sees what the other spent: together they can't pass a limit.
   */
  async deductCredits(
    amount: number,
    reason: CreditUsageReason,
    options: CreditLedgerWriteOptions = {},
  ): Promise<number | null> {
    if (amount <= 0) throw new Error("deductCredits amount must be positive");

    const caps = await creditCapsFor(this.db, this.orgId, {
      userId: options.attribution?.createdBy,
      projectId: options.attribution?.projectId,
    });
    const charge = await this.db.client.withSession((session) =>
      session.withTransaction(async () => {
        const usage = [];
        for (const cap of caps) usage.push(await creditCapUsage(this.db, this.orgId, cap, session));
        const refused = usage.findIndex((row) => row.left < amount);
        if (refused >= 0) return { refused, usage };

        const account = await this.db
          .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
          .findOneAndUpdate(
            {
              organizationId: this.orgId,
              $expr: { $gte: [{ $ifNull: ["$creditBalance", 0] }, amount] },
            },
            { $inc: { creditBalance: -amount }, $set: { updatedAt: new Date() } },
            { returnDocument: "after", projection: { creditBalance: 1, plan: 1 }, session },
          );
        if (!account) return null;
        await this.db
          .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
          .insertOne(ledgerRecord(this.orgId, -amount, reason, options), { session });
        return { account, usage };
      }),
    );
    if (!charge) return null;
    if (!charge.account) {
      const usage = charge.usage[charge.refused]!;
      await alertCreditLimit(this.db, this.orgId, caps[charge.refused]!, usage, true);
      throw new CreditLimitReachedError(usage, amount);
    }

    const newBalance = charge.account.creditBalance ?? 0;
    for (const [i, { used, left, ...rest }] of charge.usage.entries()) {
      await alertCreditLimit(this.db, this.orgId, caps[i]!, { ...rest, used: used + amount, left: left - amount });
    }
    await this.topOffIfLow();
    await alertIfCreditsLow(this.db, this.orgId, {
      before: newBalance + amount,
      after: newBalance,
      plan: charge.account.plan ?? "free",
    });
    return newBalance;
  }

  /**
   * Add credits atomically and append usage record.
   * Returns new balance.
   */
  async addCredits(
    amount: number,
    reason: CreditUsageReason,
    options: CreditLedgerWriteOptions = {},
  ): Promise<number> {
    if (amount <= 0) throw new Error("addCredits amount must be positive");

    const result = await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId },
        {
          $inc: { creditBalance: amount },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after", projection: { creditBalance: 1 } },
      );

    if (!result) {
      throw new Error(
        "Billing account not found; cannot add credits. Create billing account first.",
      );
    }

    await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .insertOne(ledgerRecord(this.orgId, amount, reason, options));

    return result.creditBalance ?? 0;
  }

  /**
   * Adds the credits a payment bought, once per `grantKey`. Returns false when that payment's
   * credits were already added. Call it inside a transaction, so the ledger row and the balance
   * are saved together; two calls at once conflict on the account and MongoDB retries one.
   */
  async grantOnce(
    amount: number,
    reason: CreditUsageReason,
    options: CreditLedgerWriteOptions & { grantKey: string },
    session: ClientSession,
  ): Promise<boolean> {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new Error("grantOnce amount must be a positive whole number");
    }
    const ledger = this.db.collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION);
    if (await ledger.findOne({ grantKey: options.grantKey }, { session })) return false;

    const { matchedCount } = await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .updateOne(
        { organizationId: this.orgId },
        { $inc: { creditBalance: amount }, $set: { updatedAt: new Date() } },
        { session },
      );
    if (matchedCount === 0) throw new BillingAccountNotFoundError(this.orgId.toString());

    await ledger.insertOne(ledgerRecord(this.orgId, amount, reason, options), { session });
    return true;
  }

  /**
   * Takes back credits whose payment was refunded or disputed (negative), or returns them. The balance
   * may go below zero when they were already used; runs then wait until more are bought.
   */
  async reversePaidCredits(
    amount: number,
    reason: (typeof PAYMENT_REVERSAL_REASONS)[number],
    paymentId: string,
    session: ClientSession,
  ): Promise<void> {
    if (amount === 0) return;
    const { matchedCount } = await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .updateOne(
        { organizationId: this.orgId },
        { $inc: { creditBalance: amount }, $set: { updatedAt: new Date() } },
        { session },
      );
    if (matchedCount === 0) throw new BillingAccountNotFoundError(this.orgId.toString());
    await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .insertOne(ledgerRecord(this.orgId, amount, reason, { referenceId: paymentId }), { session });
  }

  /**
   * Adds, takes away or sets credits by hand. Call it inside a transaction: the change is worked out
   * from the balance read there, and a run charging at the same moment makes MongoDB retry it.
   * Never starts an auto top-off, so a correction can't charge a customer's card.
   */
  async adjustCredits(
    adjustment: CreditAdjustment,
    options: CreditLedgerWriteOptions,
    session: ClientSession,
  ): Promise<CreditAdjustmentResult> {
    const accounts = this.db.collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION);
    const account = await accounts.findOne(
      { organizationId: this.orgId },
      { session, projection: { creditBalance: 1 } },
    );
    if (!account) throw new BillingAccountNotFoundError(this.orgId.toString());

    const previousBalance = account.creditBalance ?? 0;
    const balance = adjustedBalance(previousBalance, adjustment);
    const change = balance - previousBalance;
    // A refund can leave the balance below zero. Adding to it is fine even when it stays below.
    if (balance < 0 && change < 0) {
      throw new InsufficientCreditsError(previousBalance, adjustment.amount);
    }
    if (change === 0) throw new CreditBalanceUnchangedError(balance);

    await accounts.updateOne(
      { _id: account._id },
      { $set: { creditBalance: balance, updatedAt: new Date() } },
      { session },
    );
    await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .insertOne(
        ledgerRecord(this.orgId, change, change > 0 ? "admin_grant" : "adjustment", options),
        { session },
      );
    return { previousBalance, balance, change };
  }

  async updateAutoTopOff(settings: {
    enabled: boolean;
    threshold: number;
    packId: string;
  }): Promise<BillingAccountDocument | null> {
    return this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId },
        {
          $set: {
            autoTopOff: settings,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  /**
   * Buys the configured credit pack when the balance is at or below the threshold. Safe to call from
   * many places at once: a real charge is one job per organization, which checks the balance again,
   * and a simulated one adds its credits only while the balance is still low.
   */
  async topOffIfLow(): Promise<void> {
    const account = await this.findByOrg();
    const topOff = account?.autoTopOff;
    if (!topOff?.enabled || (account?.creditBalance ?? 0) > topOff.threshold) return;
    if (!mockPaymentsEnabled()) {
      if (isStripeConfigured() && !topOff.paused) await queueAutoTopOff(this.db, this.orgId);
      return;
    }

    const pack = getCreditPack(topOff.packId);
    if (!pack) return;
    const { modifiedCount } = await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .updateOne(
        {
          organizationId: this.orgId,
          $expr: { $lte: [{ $ifNull: ["$creditBalance", 0] }, topOff.threshold] },
        },
        { $inc: { creditBalance: pack.credits }, $set: { updatedAt: new Date() } },
      );
    if (modifiedCount === 0) return;
    await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .insertOne(
        ledgerRecord(this.orgId, pack.credits, "top_up", {
          referenceId: `auto_topoff_${topOff.packId}_${Date.now()}`,
        }),
      );
  }
}

function ledgerRecord(
  organizationId: ObjectId,
  amount: number,
  reason: CreditUsageReason,
  options: CreditLedgerWriteOptions,
): CreditUsageRecordDocument {
  const record: CreditUsageRecordDocument = {
    _id: new ObjectId(),
    organizationId,
    amount,
    reason,
    createdAt: new Date(),
  };
  if (options.benchmarkId) record.benchmarkId = options.benchmarkId;
  if (options.referenceId) record.referenceId = options.referenceId;
  if (options.grantKey) record.grantKey = options.grantKey;
  const attribution = options.attribution;
  if (!attribution) return record;
  if (attribution.activityId) record.activityId = attribution.activityId;
  if (attribution.teamId !== undefined) record.teamId = attribution.teamId;
  if (attribution.projectId !== undefined) record.projectId = attribution.projectId;
  if (attribution.createdBy) record.createdBy = attribution.createdBy;
  if (attribution.models && attribution.models.length > 0) record.models = attribution.models;
  if (attribution.reversesUsageId) record.reversesUsageId = attribution.reversesUsageId;
  if (attribution.spendReason) record.spendReason = attribution.spendReason;
  return record;
}
