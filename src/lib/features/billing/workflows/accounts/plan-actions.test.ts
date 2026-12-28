import { describe, expect, it } from "vitest";
import { planAction, type PlanAccountView, type SubscriptionView } from "./plan-actions";

const PLANS = ["free", "starter", "growth", "enterprise"] as const;
const renewing: SubscriptionView = { currentPeriodEndsAt: null, cancelAtPeriodEnd: false, scheduledPlan: null };
const offers = (account: Partial<PlanAccountView>) =>
  PLANS.map((plan) => planAction({ plan: "free", pastDue: false, subscription: null, ...account }, plan));

describe("planAction", () => {
  it("offers each plan's next step", () => {
    expect(offers({})).toEqual([null, "subscribe", "subscribe", null]);
    expect(offers({ plan: "starter", subscription: renewing })).toEqual([null, "cancel", "upgrade", null]);
    expect(offers({ plan: "growth", subscription: renewing })).toEqual([null, "downgrade", "cancel", null]);
  });

  it.each<[string, Partial<PlanAccountView>]>([
    ["we gave the plan", { plan: "enterprise" }],
    ["a payment is overdue", { plan: "starter", pastDue: true, subscription: renewing }],
    ["the plan is set to end", { plan: "starter", subscription: { ...renewing, cancelAtPeriodEnd: true } }],
    ["a lower plan is planned", { plan: "growth", subscription: { ...renewing, scheduledPlan: "starter" } }],
  ])("offers nothing when %s", (_name, account) => {
    expect(offers(account)).toEqual([null, null, null, null]);
  });
});
