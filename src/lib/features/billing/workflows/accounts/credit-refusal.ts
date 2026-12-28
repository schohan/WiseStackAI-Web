import { CreditLimitReachedError, InsufficientCreditsError } from "./billing.schema";

/** Body of the 402 response for a run that credits or a credit limit stopped. Null for any other error. */
export function creditRefusal(err: unknown) {
  if (!(err instanceof InsufficientCreditsError)) return null;
  const { message: error, balance, required } = err;
  if (err instanceof CreditLimitReachedError) {
    return { error, code: "CREDIT_LIMIT_REACHED", balance, required, limit: err.usage };
  }
  return { error, code: "INSUFFICIENT_CREDITS", balance, required };
}
