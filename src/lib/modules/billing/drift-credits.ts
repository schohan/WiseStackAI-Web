import type { Db, ObjectId } from "mongodb";
import { BillingRepository } from "./billing.repository";
import { estimateDriftMonitorCredits } from "./credit-costs";

export async function chargeDriftMonitorCredits(
  db: Db,
  orgId: ObjectId,
  interactionCount: number,
  options?: { qualityAnalysis?: boolean; safetyAnalysis?: boolean },
): Promise<{ charged: number; balance: number } | null> {
  const credits = estimateDriftMonitorCredits(interactionCount, options);
  if (credits <= 0) {
    const repo = new BillingRepository(db, orgId);
    return { charged: 0, balance: await repo.getBalance() };
  }

  const repo = new BillingRepository(db, orgId);
  const balance = await repo.getBalance();
  if (balance < credits) return null;

  const reason = options?.safetyAnalysis
    ? "safety_analysis"
    : options?.qualityAnalysis
      ? "quality_analysis"
      : "drift_monitor";

  const newBalance = await repo.deductCredits(credits, reason);
  if (newBalance === null) return null;

  return { charged: credits, balance: newBalance };
}
