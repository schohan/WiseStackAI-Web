/**
 * `pnpm stripe:check`: proves auto top-off, refunds and disputes against a real Stripe sandbox, and
 * prints PASS or FAIL for each (docs/runbooks/28-check-payments.md). Exits 1 if anything failed.
 *
 * It uses a new database on the same MongoDB server, deleted at the end, so your data isn't touched.
 * A live key is refused before anything else is loaded.
 */
import "../src/lib/load-env.js";
import { randomBytes } from "node:crypto";
import { stripeKeyMode } from "../src/lib/features/billing/workflows/accounts/stripe-key.js";
import { isProductionEnv } from "../src/lib/shared/node-env.js";

function requireSandbox(): void {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("Set STRIPE_SECRET_KEY in .env first (docs/runbooks/09-billing-and-credits.md).");
  if (stripeKeyMode(key) !== "sandbox") {
    throw new Error("Refused: STRIPE_SECRET_KEY isn't a sandbox key (sk_test_… or rk_test_…). Nothing was run.");
  }
  if (isProductionEnv(process.env.ENVIRONMENT)) {
    throw new Error("Refused: ENVIRONMENT is production. Nothing was run.");
  }
}

/** Points the app at `database` on the same server, and away from email and the app's own log. */
function useThrowawaySettings(database: string): void {
  const { env } = process;
  // A user is looked up in the database the settings name, unless they say otherwise.
  if (env.DATABASE_URL) {
    const url = new URL(env.DATABASE_URL);
    const named = url.pathname.slice(1);
    if (url.protocol === "mongodb:" && url.username && named && !url.searchParams.has("authSource")) {
      url.searchParams.set("authSource", named);
    }
    url.pathname = `/${database}`;
    env.DATABASE_URL = url.href;
  } else {
    if (env.DATABASE_USER && env.DATABASE_NAME) env.DATABASE_AUTH_SOURCE ||= env.DATABASE_NAME;
    env.DATABASE_NAME = database;
  }
  Object.assign(env, {
    // The check signs Stripe's events itself, so `stripe listen` isn't needed.
    STRIPE_WEBHOOK_SECRET: `whsec_${randomBytes(24).toString("hex")}`,
    BILLING_MOCK_PAYMENTS: "false",
    BILLING_CHECKOUT_ENABLED: "true",
    USE_REAL_EMAIL_SERVICE: "false",
    LOG_SINK: "file",
    LOG_DIR: "logs",
    LOG_FILE_NAME: "stripe-check.log",
  });
}

async function main(): Promise<void> {
  requireSandbox();
  const database = `wisestack_stripe_check_${Date.now()}`;
  useThrowawaySettings(database);
  // Loaded only now: the app reads its settings when it is loaded.
  const { runChecks } = await import("./stripe-check-steps.js");
  process.exit((await runChecks(database)) ? 0 : 1);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
