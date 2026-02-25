import { type Db, ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
  TIER_LIMITS,
  type BillingAccountDocument,
  type BillingUsageField,
  type CreditUsageReason,
  type CreditUsageRecordDocument,
  type CreditUsageHistoryFilters,
} from "./billing.schema";

export class BillingRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByOrg(): Promise<BillingAccountDocument | null> {
    return this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: this.orgId });
  }

  async create(plan: OrganizationPlan): Promise<BillingAccountDocument> {
    const now = new Date();
    const limits = { ...TIER_LIMITS[plan] };

    const doc: Omit<BillingAccountDocument, "_id"> = {
      organizationId: this.orgId,
      plan,
      limits,
      usage: {
        currentSeats: 0,
        evaluationsThisMonth: 0,
        datasetStorageUsedMb: 0,
      },
      creditBalance: 0,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };

    const result = await this.db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as BillingAccountDocument;
  }

  async updatePlan(
    newPlan: OrganizationPlan,
  ): Promise<BillingAccountDocument | null> {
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
            "usage.evaluationsThisMonth": 0,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  // ── Evaluation credits (Task 4.1) ───────────────────────────────────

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
      evaluationId,
      reason,
    } = filters;

    const query: Record<string, unknown> = { organizationId: this.orgId };
    if (from ?? to) {
      query.createdAt = {};
      if (from) (query.createdAt as Record<string, Date>).$gte = from;
      if (to) (query.createdAt as Record<string, Date>).$lte = to;
    }
    if (evaluationId) query.evaluationId = evaluationId;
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
   * Deduct credits atomically. Fails if balance would go negative.
   * Returns new balance, or null if insufficient credits.
   */
  async deductCredits(
    amount: number,
    reason: CreditUsageReason,
    options: { evaluationId?: ObjectId; referenceId?: string } = {},
  ): Promise<number | null> {
    if (amount <= 0) throw new Error("deductCredits amount must be positive");

    const result = await this.db
      .collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION)
      .findOneAndUpdate(
        {
          organizationId: this.orgId,
          $expr: { $gte: [{ $ifNull: ["$creditBalance", 0] }, amount] },
        },
        {
          $inc: { creditBalance: -amount },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after", projection: { creditBalance: 1 } },
      );

    if (!result) return null;

    const record: Omit<CreditUsageRecordDocument, "_id"> = {
      organizationId: this.orgId,
      amount: -amount,
      reason,
      createdAt: new Date(),
      ...(options.evaluationId && { evaluationId: options.evaluationId }),
      ...(options.referenceId && { referenceId: options.referenceId }),
    };
    await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .insertOne(record);

    return result.creditBalance ?? 0;
  }

  /**
   * Add credits atomically and append usage record.
   * Returns new balance.
   */
  async addCredits(
    amount: number,
    reason: CreditUsageReason,
    options: { referenceId?: string } = {},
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

    const record: Omit<CreditUsageRecordDocument, "_id"> = {
      organizationId: this.orgId,
      amount,
      reason,
      createdAt: new Date(),
      ...(options.referenceId && { referenceId: options.referenceId }),
    };
    await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .insertOne(record);

    return result.creditBalance ?? 0;
  }
}
