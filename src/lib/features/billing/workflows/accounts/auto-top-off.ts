/**
 * Auto top-off: buys the chosen credit pack with the saved card when the balance runs low.
 *
 * Stripe holds the card. The one charged is the customer's default, which they can change on Stripe's
 * page, or else their subscription's. A charge that fails pauses it until someone acts.
 */
import Stripe from "stripe";
import { type Db, ObjectId } from "mongodb";
import { isOrgSuspended } from "../../../../modules/organization/org-suspension";
import { orgMembersWithPermission } from "../../../../modules/notification/notification-recipients";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { logger } from "../../../../shared/logger";
import {
  autoTopOffConsent,
  type AutoTopOffChoice,
  type AutoTopOffPause,
  type AutoTopOffView,
} from "./auto-top-off-settings";
import { BillingRepository } from "./billing.repository";
import {
  BILLING_ACCOUNTS_COLLECTION,
  BillingAccountNotFoundError,
  type BillingAccountDocument,
} from "./billing.schema";
import { getCreditPack, type CreditPack } from "./catalog";
import { recordCommerceEvent } from "./commerce-event.repository";
import {
  BILLING_COMMERCE_EVENTS_COLLECTION,
  type BillingCommerceEventDocument,
  type RecordCommerceEventInput,
} from "./commerce-event.schema";
import { recordPaidCredits } from "./paid-credits";
import { createCardSetupSession } from "./stripe";
import { getStripe, isSellingEnabled } from "./stripe-client";

const PURPOSE = "auto_top_off";

const accounts = (db: Db) => db.collection<BillingAccountDocument>(BILLING_ACCOUNTS_COLLECTION);

function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

// ── The saved card ─────────────────────────────────────────────────────

/** The card to charge, or null when Stripe has none we may charge while the customer is away. */
async function savedCard(account: BillingAccountDocument): Promise<Stripe.PaymentMethod | null> {
  if (!account.stripeCustomerId) return null;
  const usable = (method: string | Stripe.PaymentMethod | null | undefined) =>
    method && typeof method !== "string" && method.card ? method : null;

  const customer = await getStripe().customers.retrieve(account.stripeCustomerId, {
    expand: ["invoice_settings.default_payment_method"],
  });
  const own = customer.deleted ? null : usable(customer.invoice_settings.default_payment_method);
  if (own || !account.stripeSubscriptionId) return own;

  const subscription = await getStripe().subscriptions.retrieve(account.stripeSubscriptionId, {
    expand: ["default_payment_method"],
  });
  return usable(subscription.default_payment_method);
}

/**
 * India's rules need a mandate that Stripe's card page can't set up, and a day's notice before each
 * charge, so a card issued there can't top off a balance that is running out.
 * https://docs.stripe.com/india-recurring-payments
 */
function chargeable(card: Stripe.PaymentMethod | null): card is Stripe.PaymentMethod {
  return card !== null && card.card?.country !== "IN";
}

// ── Settings ───────────────────────────────────────────────────────────

/** What auto top-off has charged this month, and what it is charging now. */
async function spentThisMonthCents(db: Db, orgId: ObjectId, exceptKey: string | null = null): Promise<number> {
  const [row] = await db
    .collection<BillingCommerceEventDocument>(BILLING_COMMERCE_EVENTS_COLLECTION)
    .aggregate<{ total: number }>([
      {
        $match: {
          organizationId: orgId,
          automatic: true,
          paymentStatus: { $in: ["paid", "pending"] },
          createdAt: { $gte: monthStart(new Date()) },
          idempotencyKey: { $ne: exceptKey },
        },
      },
      { $group: { _id: null, total: { $sum: "$amountCents" } } },
    ])
    .toArray();
  return row?.total ?? 0;
}

export async function getAutoTopOff(db: Db, orgId: ObjectId): Promise<AutoTopOffView> {
  const account = await accounts(db).findOne({ organizationId: orgId });
  if (!account) throw new BillingAccountNotFoundError(orgId.toString());
  const saved = account.autoTopOff;
  const [card, spent] = await Promise.all([savedCard(account), spentThisMonthCents(db, orgId)]);
  return {
    // Settings saved while payments were simulated have no limit, and nobody agreed to a charge.
    settings: saved?.monthlyLimitUsd
      ? {
          enabled: saved.enabled,
          threshold: saved.threshold,
          packId: saved.packId,
          monthlyLimitUsd: saved.monthlyLimitUsd,
        }
      : null,
    paused: saved?.paused?.reason ?? null,
    awaitingCard: Boolean(saved?.awaitingCard),
    card: chargeable(card) && card.card ? { brand: card.card.brand, last4: card.card.last4 } : null,
    spentThisMonthUsd: spent / 100,
  };
}

/**
 * Turns auto top-off on for a customer who agreed to `choice`. Without a saved card, or when they want
 * another one, returns Stripe's page to add it, and it turns on once the card is saved.
 */
export async function turnOnAutoTopOff(
  db: Db,
  orgId: ObjectId,
  input: {
    choice: AutoTopOffChoice;
    pack: CreditPack;
    userId: ObjectId;
    newCard: boolean;
    returnUrl: string;
    customerEmail?: string;
  },
): Promise<{ status: "on" } | { status: "card_required"; url: string }> {
  const account = await accounts(db).findOne({ organizationId: orgId });
  if (!account) throw new BillingAccountNotFoundError(orgId.toString());

  const page =
    input.newCard || !chargeable(await savedCard(account))
      ? await createCardSetupSession({
          db,
          orgId,
          returnUrl: input.returnUrl,
          purpose: PURPOSE,
          customerEmail: input.customerEmail,
        })
      : null;
  await accounts(db).updateOne(
    { organizationId: orgId },
    {
      $set: {
        autoTopOff: {
          enabled: page === null,
          ...input.choice,
          ...(page && { awaitingCard: page.sessionId }),
          consent: {
            userId: input.userId,
            at: new Date(),
            text: autoTopOffConsent(input.choice, input.pack),
          },
        },
        updatedAt: new Date(),
      },
    },
  );
  if (page) return { status: "card_required", url: page.url };
  await new BillingRepository(db, orgId).topOffIfLow();
  return { status: "on" };
}

/** Keeps the amounts for next time. */
export async function turnOffAutoTopOff(db: Db, orgId: ObjectId): Promise<void> {
  await accounts(db).updateOne(
    { organizationId: orgId, autoTopOff: { $type: "object" } },
    {
      $set: { "autoTopOff.enabled": false, updatedAt: new Date() },
      $unset: { "autoTopOff.awaitingCard": "", "autoTopOff.paused": "" },
    },
  );
}

/** The customer saved a card on Stripe's page: make it their default, and turn on what waited for it. */
export async function onCardSaved(db: Db, session: Stripe.Checkout.Session): Promise<boolean> {
  if (session.metadata?.purpose !== PURPOSE) return false;
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  const setupId = typeof session.setup_intent === "string" ? session.setup_intent : session.setup_intent?.id;
  if (!customerId || !setupId) return false;

  const { payment_method: method } = await getStripe().setupIntents.retrieve(setupId, {
    expand: ["payment_method"],
  });
  if (!method || typeof method === "string") return false;
  if (!chargeable(method)) {
    // Their default stays as it was, because a plan may renew with it.
    await accounts(db).updateOne(
      { stripeCustomerId: customerId, "autoTopOff.awaitingCard": { $type: "string" } },
      {
        $set: {
          "autoTopOff.enabled": true,
          "autoTopOff.paused": { reason: "unsupported_card", at: new Date() },
          updatedAt: new Date(),
        },
        $unset: { "autoTopOff.awaitingCard": "" },
      },
    );
    return true;
  }
  await getStripe().customers.update(customerId, {
    invoice_settings: { default_payment_method: method.id },
  });
  const account = await accounts(db).findOneAndUpdate(
    { stripeCustomerId: customerId, "autoTopOff.awaitingCard": { $type: "string" } },
    {
      $set: { "autoTopOff.enabled": true, updatedAt: new Date() },
      $unset: { "autoTopOff.awaitingCard": "", "autoTopOff.paused": "" },
    },
  );
  if (account) await new BillingRepository(db, account.organizationId).topOffIfLow();
  return true;
}

// ── Charging ───────────────────────────────────────────────────────────

/** The settings to act on, or null when auto top-off is off, paused or was never agreed to. */
function active(account: BillingAccountDocument | null) {
  const settings = account?.autoTopOff;
  return settings?.enabled && !settings.paused && settings.consent && settings.monthlyLimitUsd
    ? { ...settings, monthlyLimitUsd: settings.monthlyLimitUsd }
    : null;
}

function isLow(account: BillingAccountDocument, threshold: number): boolean {
  return (account.creditBalance ?? 0) <= threshold;
}

async function notifyBillingAdmins(
  db: Db,
  orgId: ObjectId,
  notice: Pick<Parameters<NotificationService["publish"]>[0], "eventType" | "title" | "message" | "severity">,
): Promise<void> {
  try {
    await new NotificationService(db, orgId).publish({
      ...notice,
      href: "/app/settings/billing",
      data: {},
      recipients: await orgMembersWithPermission(db, orgId, "billing.manage"),
    });
  } catch (err) {
    logger.error({ err, orgId: orgId.toString() }, "auto top-off notice not sent");
  }
}

/** The customer has to act: tell the people who can, once. */
function notifyStopped(db: Db, orgId: ObjectId, title: string, message: string): Promise<void> {
  return notifyBillingAdmins(db, orgId, {
    eventType: "credits.auto_top_off_stopped",
    title,
    message,
    severity: "warning",
  });
}

const PAUSED_BECAUSE: Record<AutoTopOffPause, string> = {
  declined: "Your card was declined",
  needs_approval: "Your bank wants you to approve the payment",
  no_card: "There is no saved card to charge",
  disputed: "A payment was disputed with your bank",
  refunded: "A purchase was refunded",
  unsupported_card: "Cards issued in India can't be charged automatically",
  refused: "The payment service refused the charge",
};

/** Stops charging until someone turns auto top-off on again, and tells billing admins. */
export async function pauseAutoTopOff(db: Db, orgId: ObjectId, reason: AutoTopOffPause): Promise<void> {
  const { modifiedCount } = await accounts(db).updateOne(
    { organizationId: orgId, "autoTopOff.enabled": true, "autoTopOff.paused": { $exists: false } },
    { $set: { "autoTopOff.paused": { reason, at: new Date() }, updatedAt: new Date() } },
  );
  if (modifiedCount === 0) return;
  await notifyStopped(
    db,
    orgId,
    "Auto top-off is paused",
    `${PAUSED_BECAUSE[reason]}, so credits are no longer added by themselves. Buy credits or turn it on again in Settings → Billing.`,
  );
}

async function reportLimitReached(db: Db, orgId: ObjectId, limitUsd: number): Promise<void> {
  const month = monthStart(new Date());
  const { modifiedCount } = await accounts(db).updateOne(
    { organizationId: orgId, "autoTopOff.enabled": true, "autoTopOff.limitReportedFor": { $ne: month } },
    { $set: { "autoTopOff.limitReportedFor": month } },
  );
  if (modifiedCount === 0) return;
  await notifyStopped(
    db,
    orgId,
    "Auto top-off reached its monthly limit",
    `Another pack would go over your $${limitUsd.toLocaleString("en-US")} limit, so no more credits are added this month. Buy credits or raise the limit in Settings → Billing.`,
  );
}

const chargeKey = (attempt: string) => `stripe:auto-top-off:${attempt}`;

function purchaseOf(orgId: ObjectId, pack: CreditPack, attempt: string): RecordCommerceEventInput {
  return {
    organizationId: orgId,
    kind: "credit_purchase",
    source: "stripe",
    paymentStatus: "pending",
    automatic: true,
    creditsAdded: pack.credits,
    amountCents: pack.priceUsd * 100,
    currency: "usd",
    packId: pack.id,
    idempotencyKey: chargeKey(attempt),
    note: "Auto top-off",
  };
}

/** Adds the credits a successful charge bought. Safe to call from the job and from the webhook. */
export async function onTopOffPaid(db: Db, payment: Stripe.PaymentIntent): Promise<void> {
  const { purpose, organizationId, packId, creditsAmount, attempt } = payment.metadata ?? {};
  if (purpose !== PURPOSE || payment.status !== "succeeded") return;
  const credits = Number(creditsAmount);
  if (!ObjectId.isValid(organizationId ?? "") || !attempt || !Number.isInteger(credits) || credits <= 0) {
    throw new Error(`Auto top-off payment ${payment.id} doesn't say what it bought`);
  }
  const orgId = new ObjectId(organizationId);
  const added = await recordPaidCredits(db, `stripe:payment:${payment.id}`, "top_up", {
    organizationId: orgId,
    kind: "credit_purchase",
    source: "stripe",
    paymentStatus: "paid",
    automatic: true,
    creditsAdded: credits,
    amountCents: payment.amount_received,
    currency: payment.currency,
    packId: packId ?? null,
    idempotencyKey: chargeKey(attempt),
    referenceId: payment.id,
    note: "Auto top-off",
  });
  if (!added) return;
  const paid = (payment.amount_received / 100).toLocaleString("en-US", { style: "currency", currency: payment.currency });
  await notifyBillingAdmins(db, orgId, {
    eventType: "credits.auto_top_off_added",
    title: "Auto top-off added credits",
    message: `${credits.toLocaleString("en-US")} credits were added and your saved card was charged ${paid}.`,
    severity: "info",
  });
}

/** A charge younger than this may still be on its way to Stripe. */
const CHARGE_GRACE_MS = 5 * 60_000;

/**
 * Settles earlier charges whose outcome the app never saved, by asking Stripe: a worker can stop after
 * charging, and a bank can take its time. Returns false while one may still go through, because
 * charging now could buy the same pack twice.
 */
async function settleEarlierCharges(db: Db, account: BillingAccountDocument, exceptKey: string): Promise<boolean> {
  const { organizationId, stripeCustomerId } = account;
  const waiting = await db
    .collection<BillingCommerceEventDocument>(BILLING_COMMERCE_EVENTS_COLLECTION)
    .find({
      organizationId,
      automatic: true,
      paymentStatus: "pending",
      idempotencyKey: { $type: "string", $ne: exceptKey },
    })
    .sort({ createdAt: 1 })
    .toArray();
  if (waiting.length === 0 || !stripeCustomerId) return true;

  const payments = new Map<string, Stripe.PaymentIntent>();
  const since = Math.floor(waiting[0].createdAt.getTime() / 1000) - 60;
  for await (const payment of getStripe().paymentIntents.list({
    customer: stripeCustomerId,
    created: { gte: since },
    limit: 100,
  })) {
    if (payment.metadata?.purpose === PURPOSE) payments.set(chargeKey(payment.metadata.attempt), payment);
  }

  let settled = true;
  for (const { idempotencyKey, createdAt, creditsAdded } of waiting) {
    if (!idempotencyKey) continue;
    const payment = payments.get(idempotencyKey);
    if (payment?.status === "succeeded") {
      await onTopOffPaid(db, payment);
    } else if (payment ? payment.status === "processing" : Date.now() - createdAt.getTime() < CHARGE_GRACE_MS) {
      settled = false;
    } else {
      await recordCommerceEvent(db, {
        organizationId,
        kind: "credit_purchase",
        source: "stripe",
        paymentStatus: "failed",
        creditsAdded,
        idempotencyKey,
        note: "Auto top-off: not charged",
      });
    }
  }
  return settled;
}

/**
 * Buys one pack if it is still needed and allowed. `attempt` names this purchase: running it again
 * with the same one can't charge again, so a worker that died halfway can be replaced.
 */
export async function runAutoTopOff(db: Db, orgId: ObjectId, attempt: string): Promise<void> {
  if (!isSellingEnabled()) return;
  let account = await accounts(db).findOne({ organizationId: orgId });
  const settings = active(account);
  if (!account || !settings || !isLow(account, settings.threshold)) return;
  const pack = getCreditPack(settings.packId);
  if (!pack || (await isOrgSuspended(db, orgId))) return;

  const purchase = purchaseOf(orgId, pack, attempt);
  if (!(await settleEarlierCharges(db, account, chargeKey(attempt)))) {
    logger.warn({ orgId: orgId.toString() }, "auto top-off waits: an earlier charge isn't settled yet");
    return;
  }
  // An earlier charge may have just added its credits, or a refund paused this.
  account = await accounts(db).findOne({ organizationId: orgId });
  if (!account || !active(account) || !isLow(account, settings.threshold)) return;

  const spent = await spentThisMonthCents(db, orgId, purchase.idempotencyKey);
  if (spent + pack.priceUsd * 100 > settings.monthlyLimitUsd * 100) {
    return reportLimitReached(db, orgId, settings.monthlyLimitUsd);
  }

  const card = await savedCard(account);
  if (!card || !account.stripeCustomerId) return pauseAutoTopOff(db, orgId, "no_card");
  if (!chargeable(card)) return pauseAutoTopOff(db, orgId, "unsupported_card");

  await recordCommerceEvent(db, purchase);
  let payment: Stripe.PaymentIntent;
  try {
    payment = await getStripe().paymentIntents.create(
      {
        amount: pack.priceUsd * 100,
        currency: "usd",
        customer: account.stripeCustomerId,
        payment_method: card.id,
        payment_method_types: ["card"],
        off_session: true,
        confirm: true,
        description: `${pack.productName} (auto top-off)`,
        metadata: {
          purpose: PURPOSE,
          organizationId: orgId.toString(),
          packId: pack.id,
          creditsAmount: String(pack.credits),
          attempt,
        },
      },
      { idempotencyKey: chargeKey(attempt) },
    );
  } catch (err) {
    const declined = err instanceof Stripe.errors.StripeCardError;
    // Asking again gets the same answer to a request Stripe won't accept. Anything else may pass.
    if (!declined && !(err instanceof Stripe.errors.StripeInvalidRequestError)) throw err;
    if (!declined) logger.error({ err, orgId: orgId.toString() }, "Stripe refused an auto top-off");
    await recordCommerceEvent(db, {
      ...purchase,
      paymentStatus: "failed",
      note: `Auto top-off: ${err.code ?? "refused by Stripe"}`,
    });
    if (!declined) return pauseAutoTopOff(db, orgId, "refused");
    return pauseAutoTopOff(db, orgId, err.code === "authentication_required" ? "needs_approval" : "declined");
  }
  // One still processing is added by the webhook when it clears.
  await onTopOffPaid(db, payment);
}
