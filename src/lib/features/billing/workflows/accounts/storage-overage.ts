import type { CreditSpender } from "./credit-limits";
import type { Db, ObjectId } from "mongodb";
import { BillingRepository } from "./billing.repository";
import { TIER_LIMITS } from "./billing.schema";
import { estimateStorageOverageCredits } from "./credit-costs";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";

/**
 * When storage exceeds plan allowance, deduct credits for overage (silent billing).
 * Returns false if credits insufficient (caller should block upload).
 */
export async function tryChargeStorageOverage(
  db: Db,
  orgId: ObjectId,
  currentMb: number,
  additionalMb: number,
  /** Whose monthly limit it counts toward. A limit that doesn't cover it throws `CreditLimitReachedError`. */
  spender: CreditSpender,
): Promise<{ allowed: boolean; creditsCharged: number; limitMb: number }> {
  const org = await db
    .collection<{ plan: string }>(ORGANIZATIONS_COLLECTION)
    .findOne({ _id: orgId });
  const plan = normalizeOrganizationPlan(org?.plan ?? "free");
  const limitMb = TIER_LIMITS[plan].maxDatasetStorageMb;

  if (limitMb === -1) {
    return { allowed: true, creditsCharged: 0, limitMb };
  }

  const projectedMb = currentMb + additionalMb;
  if (projectedMb <= limitMb) {
    return { allowed: true, creditsCharged: 0, limitMb };
  }

  const overageMb = projectedMb - limitMb;
  const overageGb = overageMb / 1024;
  const creditsRequired = estimateStorageOverageCredits(overageGb);
  if (creditsRequired <= 0) {
    return { allowed: true, creditsCharged: 0, limitMb };
  }

  const repo = new BillingRepository(db, orgId);
  const balance = await repo.getBalance();
  if (balance < creditsRequired) {
    return { allowed: false, creditsCharged: 0, limitMb };
  }

  const newBalance = await repo.deductCredits(creditsRequired, "storage_overage", {
    attribution: { projectId: spender.projectId ?? null, ...(spender.userId ? { createdBy: spender.userId } : {}) },
  });
  if (newBalance === null) {
    return { allowed: false, creditsCharged: 0, limitMb };
  }

  return { allowed: true, creditsCharged: creditsRequired, limitMb };
}
