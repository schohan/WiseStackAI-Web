import type { Db } from "mongodb";
import type Stripe from "stripe";

/** One row per webhook event Stripe sent, so support can see what arrived and what failed. */
export const STRIPE_EVENTS_COLLECTION = "stripeEvents";

export interface StripeEventDocument {
  /** Stripe's event id. */
  _id: string;
  type: string;
  livemode: boolean;
  status: "processing" | "processed" | "failed";
  attempts: number;
  error: string | null;
  /** When Stripe created the event. */
  createdAt: Date;
  receivedAt: Date;
  updatedAt: Date;
}

const ERROR_MAX = 500;

/**
 * Runs `handle` for an event that hasn't succeeded yet and saves the outcome. Returns false for a
 * repeat of one that has. Two deliveries at the same moment may both run, so handlers must be safe
 * to repeat; this log only saves the work.
 */
export async function processStripeEventOnce(
  db: Db,
  event: Stripe.Event,
  handle: () => Promise<void>,
): Promise<boolean> {
  const events = db.collection<StripeEventDocument>(STRIPE_EVENTS_COLLECTION);
  if (await events.findOne({ _id: event.id, status: "processed" })) return false;

  const now = new Date();
  await events.updateOne(
    { _id: event.id },
    {
      $set: { status: "processing", error: null, updatedAt: now },
      $inc: { attempts: 1 },
      $setOnInsert: {
        type: event.type,
        livemode: event.livemode,
        createdAt: new Date(event.created * 1000),
        receivedAt: now,
      },
    },
    { upsert: true },
  );

  try {
    await handle();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // A delivery running at the same time may have succeeded; keep that result.
    await events.updateOne(
      { _id: event.id, status: { $ne: "processed" } },
      { $set: { status: "failed", error: message.slice(0, ERROR_MAX), updatedAt: new Date() } },
    );
    throw err;
  }
  await events.updateOne(
    { _id: event.id },
    { $set: { status: "processed", error: null, updatedAt: new Date() } },
  );
  return true;
}
