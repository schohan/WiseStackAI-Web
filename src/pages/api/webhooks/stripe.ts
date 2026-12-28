import type { APIContext } from "astro";
import { getMongoDb } from "../../../lib/db-config";
import { constructWebhookEvent } from "../../../lib/features/billing/workflows/accounts/stripe";
import { handleStripeWebhookEvent } from "../../../lib/features/billing/workflows/accounts/stripe-webhooks";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

/**
 * Stripe webhook endpoint. Verifies signature and processes subscription/invoice events.
 * No session auth — Stripe signs the payload; we verify Stripe-Signature.
 */
export async function POST({ request }: APIContext): Promise<Response> {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return new Response("Invalid body", { status: 400 });
  }

  const signature = request.headers.get("stripe-signature");
  let event;
  try {
    event = constructWebhookEvent(rawBody, signature);
  } catch (err) {
    logger.warn({ err }, "Stripe webhook refused: signature not verified");
    const message = err instanceof Error ? err.message : "Webhook signature verification failed";
    return new Response(message, { status: 400 });
  }

  logger.info({ stripeEventId: event.id, stripeEventType: event.type }, "Stripe webhook received");
  const db = getMongoDb();
  try {
    await handleStripeWebhookEvent(event, db);
  } catch (err) {
    logger.error({ err, stripeEventId: event.id, stripeEventType: event.type }, "[Stripe webhook] Handler error");
    return new Response("Webhook handler failed", { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
