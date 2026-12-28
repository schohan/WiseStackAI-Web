/** What the billing page offers for each plan. Imported by browser code. */
import { getPaidPlan } from "./catalog";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";

/** A subscription as `GET billing` returns it. */
export interface SubscriptionView {
  currentPeriodEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  scheduledPlan: OrganizationPlan | null;
}

export interface PlanAccountView {
  plan: OrganizationPlan;
  pastDue: boolean;
  subscription: SubscriptionView | null;
}

export type PlanAction = "subscribe" | "upgrade" | "downgrade" | "cancel";

const ORDER: Partial<Record<OrganizationPlan, number>> = { free: 0, starter: 1, growth: 2 };

/** A plan given by us, such as Enterprise, rather than bought here. */
export function isManagedPlan(account: PlanAccountView): boolean {
  return account.plan !== "free" && !account.subscription;
}

/** What the button on this plan's card does, or null when there is nothing to offer now. */
export function planAction(account: PlanAccountView, plan: OrganizationPlan): PlanAction | null {
  const { subscription } = account;
  if (isManagedPlan(account)) return null;
  if (!subscription) return getPaidPlan(plan) ? "subscribe" : null;
  // First settle what is already under way: an overdue payment, or a planned change.
  if (account.pastDue || subscription.cancelAtPeriodEnd || subscription.scheduledPlan) return null;
  if (plan === account.plan) return "cancel";
  if (!getPaidPlan(plan)) return null;
  return (ORDER[plan] ?? 0) > (ORDER[account.plan] ?? 0) ? "upgrade" : "downgrade";
}
