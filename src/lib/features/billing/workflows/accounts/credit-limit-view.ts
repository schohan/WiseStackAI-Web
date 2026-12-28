/** What one person can spend right now. Safe to use in the browser. */
import type { CreditLevel } from "./credit-level";

/** A monthly limit that applies to someone, and how much of it is used. */
export interface CreditLimitUsage {
  /** The person's own limit, or the whole project's. */
  scope: "person" | "project";
  /** This month, with what an admin added to it. */
  limit: number;
  used: number;
  left: number;
  projectId?: string;
  projectName?: string;
}

export interface SpendableCredits {
  /** The organization's balance. */
  balance: number;
  level: CreditLevel;
  /** The most this person can spend now: the balance, or less when a limit is tighter. */
  available: number;
  person: CreditLimitUsage | null;
  project: CreditLimitUsage | null;
}

/** The first thing that stops a charge of `needed` credits: a limit, the balance, or nothing. */
export function creditBlocker(
  credits: Pick<SpendableCredits, "balance" | "person" | "project">,
  needed: number,
): "person" | "project" | "balance" | null {
  if (credits.person && credits.person.left < needed) return "person";
  if (credits.project && credits.project.left < needed) return "project";
  return credits.balance < needed ? "balance" : null;
}

const count = (value: number) => value.toLocaleString("en-US");

/** What someone can ask for: a higher limit of their own or a project's, or credits for the organization. */
export type CreditRequestScope = "person" | "project" | "balance";

export const CREDIT_REQUEST_TEXT_MAX = 300;
/** Opens the request form from the account menu, e.g. from a notice. */
export const REQUEST_CREDITS_HASH = "#request-credits";

export function creditsLeft(credits: Pick<SpendableCredits, "balance" | "person" | "project">, scope: CreditRequestScope): number {
  return Math.max(0, scope === "balance" ? credits.balance : (credits[scope]?.left ?? 0));
}

/** What limits someone most: their own limit, the project's, or the balance. */
export function tightestScope(credits: SpendableCredits): CreditRequestScope {
  if (credits.available >= credits.balance) return "balance";
  return credits.person?.left === credits.available ? "person" : "project";
}

/** "20 of your 500 credits left this month", for the tightest limit. Null when the balance is tighter. */
export function tightestLimitText(credits: SpendableCredits): string | null {
  const scope = tightestScope(credits);
  const usage = scope === "balance" ? null : credits[scope];
  if (!usage) return null;
  return `${count(usage.left)} of ${scope === "person" ? "your" : "this project's"} ${count(usage.limit)} credits left this month`;
}

/** Why a charge of `needed` credits can't be made, or null when it can. */
export function creditShortfallText(credits: SpendableCredits, needed: number): string | null {
  const blocker = creditBlocker(credits, needed);
  if (!blocker) return null;
  const needs = `This needs ${count(needed)} ${needed === 1 ? "credit" : "credits"}`;
  if (blocker === "balance") return `${needs} and your organization has ${count(Math.max(0, credits.balance))}.`;
  const { left, limit } = credits[blocker]!;
  return `${needs} and ${count(left)} of ${blocker === "person" ? "your" : "this project's"} ${count(limit)} are left this month.`;
}
