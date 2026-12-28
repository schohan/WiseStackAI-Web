/**
 * `pnpm stripe:sync`: creates or updates the products, prices, customer portal settings and webhook
 * in the Stripe account that STRIPE_SECRET_KEY belongs to, from the app's catalog
 * (src/lib/features/billing/workflows/accounts/catalog.ts). Safe to run again.
 *
 *   pnpm stripe:sync                                 sandbox
 *   pnpm stripe:sync --dry-run                       only list what would change
 *   pnpm stripe:sync --url https://app.example.com   also set up the webhook for that address
 *   pnpm stripe:sync --live --url https://…          production; asks before changing anything
 */
import "../src/lib/load-env.js";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import Stripe from "stripe";
import { stripeKeyMode } from "../src/lib/features/billing/workflows/accounts/stripe-key.js";
import { planStripeSync } from "../src/lib/features/billing/workflows/accounts/stripe-sync.js";

function webhookUrl(site: string | undefined): string | null {
  if (!site) return null;
  const url = new URL(site);
  if (url.protocol !== "https:") throw new Error("--url must start with https://; Stripe can't reach anything else.");
  return new URL("/api/webhooks/stripe", url).href;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      live: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      url: { type: "string" },
    },
  });

  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("Set STRIPE_SECRET_KEY first (in .env, or in the shell for production).");
  const mode = stripeKeyMode(key);
  if (!mode) throw new Error("STRIPE_SECRET_KEY must start with sk_test_, sk_live_, rk_test_ or rk_live_.");
  if (mode === "live" && !values.live) {
    throw new Error("This is a live key: real customers and real money. Add --live if you mean it.");
  }
  if (mode === "sandbox" && values.live) throw new Error("--live needs a live key; this one is for the sandbox.");

  const url = webhookUrl(values.url);
  const changes = await planStripeSync(new Stripe(key), url);
  console.log(`Stripe ${mode}: ${changes.length === 0 ? "everything is up to date." : "changes to make"}`);
  for (const change of changes) console.log(`  - ${change.description}`);

  if (!url) {
    console.log(
      "\nNo --url, so the webhook wasn't checked. On a laptop, forward events with the Stripe CLI and put the\n" +
        "secret it prints in STRIPE_WEBHOOK_SECRET:\n" +
        "  stripe listen --forward-to localhost:4321/api/webhooks/stripe",
    );
  }
  if (changes.length === 0 || values["dry-run"]) return;

  if (mode === "live") {
    if (!process.stdin.isTTY) throw new Error("Live changes need a person to confirm them in a terminal.");
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question("\nMake these changes in live Stripe? Type live to confirm: ");
    prompt.close();
    if (answer.trim() !== "live") {
      console.log("Nothing changed.");
      return;
    }
  }

  console.log("");
  for (const change of changes) {
    const note = await change.apply();
    console.log(`✓ ${change.description}`);
    if (note) console.log(note);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
