/** Calls the organization's billing routes from the browser. */
import { formatBillingApiError } from "./api-errors";

export const BILLING_PAGE = "/app/settings/billing";

/** Throws an Error with a message fit to show. */
export async function billingRequest<T>(
  orgId: string,
  path: string,
  fallback: string,
  body?: Record<string, unknown>,
  method: "POST" | "PUT" = "POST",
): Promise<T> {
  const res = await fetch(`/api/orgs/${orgId}/billing${path}`, {
    ...(body && {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(formatBillingApiError(data, fallback));
  return data as T;
}

/**
 * Has the app ask Stripe about payments (or a saved card) it hasn't heard of: one purchase, or all recent
 * ones. True when it found something. Never throws; the payment is safe with Stripe either way.
 */
export async function confirmWithStripe(orgId: string, key?: string): Promise<boolean> {
  try {
    const { settled } = await billingRequest<{ settled: number }>(orgId, "/confirm", "Could not check with Stripe", { key });
    return settled > 0;
  } catch {
    return false;
  }
}

/** Leaves for Stripe's payment page. It comes back to the billing page with `?purchase=<key>`. */
export async function openCheckout(
  orgId: string,
  item: { mode: "one_time"; packId: string } | { mode: "subscription"; plan: string },
): Promise<void> {
  const page = `${window.location.origin}${BILLING_PAGE}`;
  const { url } = await billingRequest<{ url: string }>(
    orgId,
    "/checkout",
    "Could not open the payment page",
    { ...item, successUrl: page, cancelUrl: page },
  );
  window.location.assign(url);
}

/** Leaves for Stripe's page with the organization's card and invoices. */
export async function openPortal(orgId: string): Promise<void> {
  const { url } = await billingRequest<{ url: string }>(
    orgId,
    "/portal",
    "Could not open the payment settings",
    { returnUrl: `${window.location.origin}${BILLING_PAGE}?from=portal` },
  );
  window.location.assign(url);
}
