/** Auto top-off settings and the words a customer agrees to. Imported by browser code. */
import { getCreditPack, type CreditPack } from "./catalog";

export interface AutoTopOffChoice {
  /** Buy when the balance is at or below this many credits. */
  threshold: number;
  packId: string;
  /** The most to charge in one calendar month (UTC), in US dollars. */
  monthlyLimitUsd: number;
}

/** Why charging has stopped until someone acts. */
export type AutoTopOffPause = "declined" | "needs_approval" | "no_card" | "disputed" | "refunded" | "unsupported_card" | "refused";

/** What `GET billing/auto-top-off` returns. */
export interface AutoTopOffView {
  settings: (AutoTopOffChoice & { enabled: boolean }) | null;
  paused: AutoTopOffPause | null;
  awaitingCard: boolean;
  card: { brand: string; last4: string } | null;
  spentThisMonthUsd: number;
}

const usd = (amount: number) => `$${amount.toLocaleString("en-US")}`;
const credits = (amount: number) => `${amount.toLocaleString("en-US")} credits`;

/** The problem with a choice, or null when it can be saved. */
export function autoTopOffProblem(choice: AutoTopOffChoice): string | null {
  const pack = getCreditPack(choice.packId);
  if (!pack) return "Choose a credit pack.";
  if (!Number.isInteger(choice.threshold) || choice.threshold < 0) {
    return "Enter the balance as a whole number.";
  }
  // Otherwise one pack might not lift the balance over it, and every run would buy another.
  if (choice.threshold >= pack.credits) {
    return `Enter a balance below ${pack.credits.toLocaleString("en-US")}, the size of the pack.`;
  }
  if (!Number.isInteger(choice.monthlyLimitUsd) || choice.monthlyLimitUsd < pack.priceUsd) {
    return `Enter a monthly limit of at least ${usd(pack.priceUsd)}, the price of one pack.`;
  }
  return null;
}

/** The agreement shown beside the tick box. The server stores the same words with who agreed and when. */
export function autoTopOffConsent(choice: AutoTopOffChoice, pack: CreditPack): string {
  return (
    `I agree that WiseStackAI charges my saved card ${usd(pack.priceUsd)} for ${credits(pack.credits)} ` +
    `each time our balance is ${choice.threshold.toLocaleString("en-US")} credits or less, starting now, ` +
    `up to ${usd(choice.monthlyLimitUsd)} in a calendar month. I can turn this off here at any time.`
  );
}
