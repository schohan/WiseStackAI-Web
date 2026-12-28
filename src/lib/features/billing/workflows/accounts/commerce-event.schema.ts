import type { ObjectId } from "mongodb";

/**
 * Commercial billing history, separate from the credit balance ledger.
 *
 * `creditUsageRecords` tracks every balance movement (runs, grants, refunds).
 * This collection is the support-facing record of purchases, plan changes,
 * and payment outcomes. Superadmin reads it today; a customer-service app
 * can read the same documents through `listCommerceEvents`.
 */
export const BILLING_COMMERCE_EVENTS_COLLECTION = "billingCommerceEvents";

export const COMMERCE_EVENT_KINDS = [
  "credit_purchase",
  "plan_change",
  "admin_grant",
  "admin_adjustment",
  "subscription_renewal",
  "payment_failed",
] as const;

export type CommerceEventKind = (typeof COMMERCE_EVENT_KINDS)[number];

/** Whether money was collected for this event. */
export const COMMERCE_PAYMENT_STATUSES = [
  "paid",
  "simulated",
  "comped",
  "not_charged",
  "pending",
  "failed",
] as const;

export type CommercePaymentStatus = (typeof COMMERCE_PAYMENT_STATUSES)[number];

export const COMMERCE_SOURCES = ["mock", "stripe", "admin"] as const;

export type CommerceSource = (typeof COMMERCE_SOURCES)[number];

/** Money of a purchase that went back to the customer, and the credits that went with it. */
export interface PaymentReversal {
  refundedCents: number;
  refundedCredits: number;
  /** Held by the customer's bank, or lost to it. */
  disputedCents: number;
  disputedCredits: number;
  dispute: "open" | "won" | "lost" | null;
  /** Goes up by one each time, so an older answer from Stripe can't replace a newer one. */
  revision: number;
}

export interface BillingCommerceEventDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  kind: CommerceEventKind;
  source: CommerceSource;
  paymentStatus: CommercePaymentStatus;
  /**
   * Credits this event grants when it succeeds.
   * A failed or pending status means the credits were not applied yet.
   * Negative only for `admin_adjustment`: credits a superadmin took away.
   */
  creditsAdded: number;
  /** Charged amount in minor currency units. Null when nothing was priced. */
  amountCents: number | null;
  currency: string | null;
  packId: string | null;
  planFrom: string | null;
  planTo: string | null;
  actorUserId: ObjectId | null;
  /** Stable key so webhook retries update one row instead of inserting another. */
  idempotencyKey: string | null;
  /** Bought by auto top-off, not by a person. */
  automatic?: boolean;
  referenceId: string | null;
  note: string | null;
  createdAt: Date;
  /** Set when payment status leaves `pending`. */
  settledAt: Date | null;
  reversal?: PaymentReversal;
}

export interface RecordCommerceEventInput {
  organizationId: ObjectId;
  kind: CommerceEventKind;
  source: CommerceSource;
  paymentStatus: CommercePaymentStatus;
  creditsAdded: number;
  amountCents?: number | null;
  currency?: string | null;
  packId?: string | null;
  planFrom?: string | null;
  planTo?: string | null;
  actorUserId?: ObjectId | null;
  idempotencyKey?: string | null;
  automatic?: boolean;
  referenceId?: string | null;
  note?: string | null;
}

/** Stable JSON shape for superadmin and a future customer-service client. */
export interface CommerceEventView {
  id: string;
  organizationId: string;
  kind: CommerceEventKind;
  source: CommerceSource;
  paymentStatus: CommercePaymentStatus;
  creditsAdded: number;
  amountCents: number | null;
  currency: string | null;
  packId: string | null;
  planFrom: string | null;
  planTo: string | null;
  actorUserId: string | null;
  actorEmail: string | null;
  actorName: string | null;
  automatic: boolean;
  referenceId: string | null;
  note: string | null;
  createdAt: string;
  settledAt: string | null;
  refundedCents: number;
  /** Taken back by refunds and disputes. */
  creditsRemoved: number;
  dispute: PaymentReversal["dispute"];
}

export interface CommerceEventListFilters {
  limit?: number;
  offset?: number;
  kind?: CommerceEventKind;
  paymentStatus?: CommercePaymentStatus;
  /** Leaves out purchases that were started but never paid, such as an abandoned checkout. */
  settledOnly?: boolean;
}

export function isCommerceEventKind(value: string): value is CommerceEventKind {
  return (COMMERCE_EVENT_KINDS as readonly string[]).includes(value);
}

export function isCommercePaymentStatus(
  value: string,
): value is CommercePaymentStatus {
  return (COMMERCE_PAYMENT_STATUSES as readonly string[]).includes(value);
}
