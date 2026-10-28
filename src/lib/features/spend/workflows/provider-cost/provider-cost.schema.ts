import type { ObjectId } from "mongodb";
import type { CreditUsageReason } from "../../../billing/workflows/accounts/billing.schema";

export const PROVIDER_COST_RECORDS_COLLECTION = "providerCostRecords";

/** Dollars an upstream connection charged WiseStack. Not tenant credits. */
export interface ProviderCostRecordDocument {
  _id: ObjectId;
  /** Stable identity so a repeated result ingest replaces the same bill. */
  sourceKey: string;
  organizationId: ObjectId;
  createdBy?: ObjectId;
  activityId: string;
  reason: CreditUsageReason;
  /** WiseStack connection that was billed, such as openrouter. */
  billingProvider: string;
  connectionId?: string;
  modelId?: string;
  displayName: string;
  providerCostUsd: number;
  generationId?: string;
  /** Host behind the billing connection. Not the rollup key. */
  servingProvider?: string;
  createdAt: Date;
}

export interface ProviderCostWrite {
  sourceKey: string;
  organizationId: ObjectId;
  createdBy?: ObjectId;
  activityId: string;
  reason: CreditUsageReason;
  billingProvider: string;
  connectionId?: string;
  modelId?: string;
  displayName: string;
  providerCostUsd: number;
  generationId?: string;
  servingProvider?: string;
  createdAt?: Date;
}

export interface BillingRoute {
  billingProvider: string;
  connectionId?: string;
}
