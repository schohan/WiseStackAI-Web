import type { APIContext } from "astro";
import { stripe as stripeConfig } from "../../../lib/config";
import { getMongoDb } from "../../../lib/db-config";
import { constructWebhookEvent } from "../../../lib/features/billing/workflows/accounts/stripe";
import { stripeKeyMode } from "../../../lib/features/billing/workflows/accounts/stripe-key";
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
    logger.warn(
      { err },
      "Stripe webhook refused, so nothing it reports is saved. STRIPE_WEBHOOK_SECRET must be the secret of the webhook that sent it: the one `stripe listen` prints, or the one `pnpm stripe:sync --url` printed",
    );
    const message = err instanceof Error ? err.message : "Webhook signature verification failed";
    return new Response(message, { status: 400 });
  }

  // Signing secrets differ between the sandbox and live, so this only happens when settings are mixed up.
  if (event.livemode !== (stripeKeyMode(stripeConfig.secretKey ?? "") === "live")) {
    logger.error(
      { stripeEventId: event.id, livemode: event.livemode },
      "Stripe webhook refused: STRIPE_WEBHOOK_SECRET and STRIPE_SECRET_KEY are from different modes (sandbox and live)",
    );
    return new Response("Wrong Stripe mode for this deployment", { status: 400 });
  }

  logger.info({ stripeEventId: event.id, stripeEventType: event.type }, "Stripe webhook received");
  const db = getMongoDb();
  try {
    await handleStripeWebhookEvent(event, db);
  } catch (err) {
    logger.error({ err, stripeEventId: event.id, stripeEventType: event.type }, "Stripe webhook failed. Stripe sends it again later; the error is also in stripeEvents");
    return new Response("Webhook handler failed", { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
