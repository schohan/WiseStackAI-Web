/** What one person can spend right now. Safe to use in the browser. */
import type { CreditLevel } from "./credit-level";

/** A monthly limit that applies to someone, and how much of it is used. */
export interface CreditLimitUsage {
  /** The person's own limit, or the whole project's. */
  scope: "person" | "project";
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

/** "20 of your 500 credits left this month", for the limit that is the tightest. Null when no limit is tighter than the balance. */
export function tightestLimitText(credits: SpendableCredits): string | null {
  if (credits.available >= credits.balance) return null;
  const { person, project } = credits;
  if (person && person.left === credits.available) {
    return `${count(person.left)} of your ${count(person.limit)} credits left this month`;
  }
  return project ? `${count(project.left)} of this project's ${count(project.limit)} credits left this month` : null;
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
