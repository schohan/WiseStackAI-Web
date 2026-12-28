/** A superadmin's change to an organization's credit balance. Shared by the API and the dialog. */

export const CREDIT_ADJUSTMENT_MODES = ["add", "subtract", "set"] as const;

export type CreditAdjustmentMode = (typeof CREDIT_ADJUSTMENT_MODES)[number];

export interface CreditAdjustment {
  mode: CreditAdjustmentMode;
  /** Credits to add or take away, or the new balance when `mode` is `set`. */
  amount: number;
}

export interface CreditAdjustmentResult {
  previousBalance: number;
  balance: number;
  /** Signed: negative when credits were taken away. */
  change: number;
}

/** Guards against a slipped digit; larger changes take more than one adjustment. */
export const MAX_CREDIT_ADJUSTMENT = 10_000_000;

export const CREDIT_ADJUSTMENT_REASON_MAX = 500;

export function isCreditAdjustmentMode(value: unknown): value is CreditAdjustmentMode {
  return (CREDIT_ADJUSTMENT_MODES as readonly unknown[]).includes(value);
}

/** Why this amount can't be used, or null when it can. Whether it fits the balance is checked separately. */
export function creditAmountError(mode: CreditAdjustmentMode, amount: unknown): string | null {
  const min = mode === "set" ? 0 : 1;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < min || amount > MAX_CREDIT_ADJUSTMENT) {
    return `Enter a whole number from ${min} to ${MAX_CREDIT_ADJUSTMENT.toLocaleString("en-US")}.`;
  }
  return null;
}

/** The balance after an adjustment. Negative when more is taken away than there is. */
export function adjustedBalance(balance: number, { mode, amount }: CreditAdjustment): number {
  if (mode === "set") return amount;
  return mode === "add" ? balance + amount : balance - amount;
}
