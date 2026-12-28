import { FREE_SEED_CREDITS, getMonthlyCreditAllowance } from "./plan-config";

/** How close an organization is to running out of credits, best to worst. */
export type CreditLevel = "ok" | "low" | "very_low" | "out";

const LOW_SHARE = 0.25;
const VERY_LOW_SHARE = 0.1;

/** Measured against a month of the plan's credits. Plans without monthly credits use the free starting amount. */
export function creditLevel(balance: number, plan: string): CreditLevel {
  if (balance <= 0) return "out";
  const month = getMonthlyCreditAllowance(plan) || FREE_SEED_CREDITS;
  if (balance <= month * VERY_LOW_SHARE) return "very_low";
  return balance <= month * LOW_SHARE ? "low" : "ok";
}
