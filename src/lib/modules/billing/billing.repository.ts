import { type Db, ObjectId } from "mongodb";
import type { OrganizationPlan } from "../organization/organization.schema";
import {
  BILLING_ACCOUNTS_COLLECTION,
  TIER_LIMITS,
  type BillingAccountDocument,
  type BillingUsageField,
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
}
