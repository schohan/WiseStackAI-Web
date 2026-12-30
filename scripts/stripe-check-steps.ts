/**
 * The steps of `pnpm stripe:check`. They run the app's own code (sign-in, job worker, refunds and the
 * webhook route) with real payments in the sandbox. Loaded by stripe-check.ts, which sets it up safely.
 */
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import type Stripe from "stripe";
import { getAuth } from "../src/lib/auth.js";
import { stripe as stripeConfig } from "../src/lib/config.js";
import { getDatabaseConfig, getMongoClient, getMongoDb, requireReplicaSet } from "../src/lib/db-config.js";
import { runMigrations } from "../src/lib/db/migration-runner.js";
import { ALL_MIGRATIONS } from "../src/lib/db/migrations/index.js";
import { turnOnAutoTopOff } from "../src/lib/features/billing/workflows/accounts/auto-top-off.js";
import { autoTopOffJobHandler } from "../src/lib/features/billing/workflows/accounts/auto-top-off-job.js";
import { AUTO_TOP_OFF_JOB } from "../src/lib/features/billing/workflows/accounts/auto-top-off-queue.js";
import { BillingRepository } from "../src/lib/features/billing/workflows/accounts/billing.repository.js";
import { BillingService } from "../src/lib/features/billing/workflows/accounts/billing.service.js";
import { CREDIT_PACKS, PAID_PLAN_CATALOG } from "../src/lib/features/billing/workflows/accounts/catalog.js";
import {
  BILLING_COMMERCE_EVENTS_COLLECTION,
  type BillingCommerceEventDocument,
} from "../src/lib/features/billing/workflows/accounts/commerce-event.schema.js";
import { getOrCreateStripeCustomer } from "../src/lib/features/billing/workflows/accounts/stripe.js";
import { getStripePriceId } from "../src/lib/features/billing/workflows/accounts/stripe-catalog.js";
import { getStripe } from "../src/lib/features/billing/workflows/accounts/stripe-client.js";
import { quoteRefund, RefundError, refundPurchase } from "../src/lib/features/billing/workflows/accounts/stripe-reversals.js";
import { JobQueueRepository } from "../src/lib/modules/job-queue/job-queue.repository.js";
import { JOB_QUEUE_COLLECTION } from "../src/lib/modules/job-queue/job-queue.schema.js";
import { type JobHandler, JobWorker } from "../src/lib/modules/job-queue/job-worker.js";
import { MEMBERSHIPS_COLLECTION, MEMBERSHIP_STATUS } from "../src/lib/modules/membership/membership.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../src/lib/modules/organization/organization.schema.js";
import { logger } from "../src/lib/shared/logger.js";
import { POST as webhook } from "../src/pages/api/webhooks/stripe.js";

/** Stripe's test cards (https://docs.stripe.com/testing). */
const CARD = {
  // Its money is available at once, so refunds don't depend on the sandbox's balance.
  works: "pm_card_bypassPending",
  getsDisputed: "pm_card_createDispute",
  declinesLater: "pm_card_chargeCustomerFail",
};
const WAIT_MS = 90_000;
const SIGN_INS_AT_ONCE = 6;
const PACK = CREDIT_PACKS[0];
const PLAN = PAID_PLAN_CATALOG.starter;
const SETTINGS = { threshold: 500, packId: PACK.id, monthlyLimitUsd: PACK.priceUsd * 10 };
const LOW_BALANCE = 100;

function same(what: string, actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error(`${what} should be ${String(expected)}, but is ${String(actual)}`);
}

async function waitFor<T>(what: string, read: () => Promise<T | null | undefined | false>): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const found = await read();
    if (found) return found;
    if (Date.now() > deadline) throw new Error(`Waited ${WAIT_MS / 1000} seconds for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

/** Database set-up prints a line per migration; only the results belong on the screen. */
async function quietly<T>(work: () => Promise<T>): Promise<T> {
  const { log } = console;
  console.log = () => {};
  try {
    return await work();
  } finally {
    console.log = log;
  }
}

/** One made-up organization, and what the checks do to it and read from it. */
class Subject {
  readonly orgId = new ObjectId();
  readonly userId = new ObjectId();
  private readonly startedAt = Math.floor(Date.now() / 1000) - 60;
  private readonly db = getMongoDb();
  private readonly repo = new BillingRepository(this.db, this.orgId);
  private readonly login = { email: `check-${this.orgId}@example.com`, password: `check-${this.orgId}` };
  customerId = "";

  async create(): Promise<void> {
    const now = new Date();
    await this.db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: this.orgId, name: "Stripe check", slug: "stripe-check", plan: "free", status: "active", createdAt: now, updatedAt: now,
    });
    await this.repo.create("free");
    const { user } = await getAuth().api.signUpEmail({ body: { ...this.login, name: "Stripe check" } });
    await this.db.collection(MEMBERSHIPS_COLLECTION).insertOne({
      userId: new ObjectId(user.id), organizationId: this.orgId, teamId: null, roleId: new ObjectId(),
      status: MEMBERSHIP_STATUS.active, createdAt: now, updatedAt: now,
    });
    this.customerId = await getOrCreateStripeCustomer({ db: this.db, orgId: this.orgId, name: "WiseStackAI stripe:check" });
  }

  signIn = () => getAuth().api.signInEmail({ body: this.login });

  async useCard(card: string): Promise<void> {
    const { id } = await getStripe().paymentMethods.attach(card, { customer: this.customerId });
    await getStripe().customers.update(this.customerId, { invoice_settings: { default_payment_method: id } });
  }

  async turnOnTopOff(): Promise<void> {
    const { status } = await turnOnAutoTopOff(this.db, this.orgId, {
      choice: SETTINGS, pack: PACK, userId: this.userId, newCard: false, returnUrl: "http://localhost:4321/",
    });
    same("Auto top-off", status, "on");
  }

  async setBalance(amount: number): Promise<void> {
    if ((await this.balance()) === amount) return;
    await new BillingService(this.db, this.orgId).adjustCredits(
      { mode: "set", amount, reason: "stripe:check" },
      { headers: new Headers(), actorId: this.userId },
    );
  }

  account = async () => {
    const account = await this.repo.findByOrg();
    if (!account) throw new Error("The billing account is gone");
    return account;
  };
  balance = () => this.repo.getBalance();
  pausedBecause = async () => (await this.account()).autoTopOff?.paused?.reason ?? "not paused";
  topOffJobs = () => this.db.collection(JOB_QUEUE_COLLECTION).countDocuments({ type: AUTO_TOP_OFF_JOB });

  purchase(match: Partial<BillingCommerceEventDocument>): Promise<BillingCommerceEventDocument | null> {
    return this.db
      .collection<BillingCommerceEventDocument>(BILLING_COMMERCE_EVENTS_COLLECTION)
      .findOne({ organizationId: this.orgId, ...match }, { sort: { _id: -1 } });
  }

  /** The newest paid automatic purchase, once there is one after `previous`. */
  topOffAfter(previous?: ObjectId): Promise<BillingCommerceEventDocument & { referenceId: string }> {
    return waitFor("the automatic charge", async () => {
      const paid = await this.purchase({ automatic: true, paymentStatus: "paid" });
      if (!paid?.referenceId || (previous && paid._id.equals(previous))) return null;
      return { ...paid, referenceId: paid.referenceId };
    });
  }

  async charges(): Promise<number> {
    const { data } = await getStripe().paymentIntents.list({ customer: this.customerId, limit: 100 });
    return data.filter(({ status }) => status === "succeeded").length;
  }

  /**
   * Gives the webhook route Stripe's own events of this type that `isOurs` picks, twice each, because
   * Stripe may send one again. Waits until there are `count`.
   */
  async deliver(type: Stripe.Event.Type, isOurs: (object: Record<string, unknown>) => boolean, count = 1): Promise<void> {
    const events = await waitFor(`Stripe's ${type} event`, async () => {
      const { data } = await getStripe().events.list({ type, created: { gte: this.startedAt }, limit: 100 });
      const ours = data.filter(({ data: { object } }) => isOurs(object as unknown as Record<string, unknown>));
      return ours.length >= count && ours;
    });
    for (const event of [...events, ...events]) {
      const payload = JSON.stringify(event);
      const signature = getStripe().webhooks.generateTestHeaderString({ payload, secret: stripeConfig.webhookSecret ?? "" });
      const request = new Request("http://localhost/api/webhooks/stripe", {
        method: "POST", body: payload, headers: { "stripe-signature": signature },
      });
      const { status } = await webhook({ request } as APIContext);
      same(`The app's answer to ${type}`, status, 200);
    }
  }
}

interface Check {
  name: string;
  /** Skipped when this one failed, because it starts from what that one leaves. */
  needs?: string;
  run: () => Promise<string>;
}

function checksFor(org: Subject): Check[] {
  let topOff: Awaited<ReturnType<Subject["topOffAfter"]>>;
  let disputed: typeof topOff;
  const forPayment = (id: string) => (object: Record<string, unknown>) => object.payment_intent === id;
  const forCustomer = (object: Record<string, unknown>) => object.customer === org.customerId;

  return [
    {
      name: "Signing in tops off once",
      run: async () => {
        await org.useCard(CARD.works);
        await org.turnOnTopOff();
        await org.setBalance(LOW_BALANCE);
        await Promise.all(Array.from({ length: SIGN_INS_AT_ONCE }, org.signIn));
        topOff = await org.topOffAfter();
        await org.signIn();
        await org.deliver("payment_intent.succeeded", ({ id }) => id === topOff.referenceId);
        same("The balance", await org.balance(), LOW_BALANCE + PACK.credits);
        same("Charges in Stripe", await org.charges(), 1);
        return `${SIGN_INS_AT_ONCE} sign-ins at once, one $${PACK.priceUsd} charge, ${PACK.credits.toLocaleString("en-US")} credits`;
      },
    },
    {
      name: "Refund from the app",
      needs: "Signing in tops off once",
      run: async () => {
        const before = await org.balance();
        const { revision, requestId } = await quoteRefund(getMongoDb(), org.orgId, topOff._id);
        const refund = { amountCents: 1_000, revision, requestId, endPlan: false, actorUserId: org.userId.toString() };
        await refundPurchase(getMongoDb(), org.orgId, topOff._id, refund);
        await org.deliver("refund.created", forPayment(topOff.referenceId));
        same("The balance", await org.balance(), before - 1_000);
        same("Auto top-off", await org.pausedBecause(), "refunded");

        await org.setBalance(LOW_BALANCE);
        const jobs = await org.topOffJobs();
        await org.signIn();
        same("Top-offs started by the next sign-in", (await org.topOffJobs()) - jobs, 0);
        return "$10.00 back, 1,000 credits taken once, and the next sign-in doesn't charge the card again";
      },
    },
    {
      name: "Refund made in Stripe",
      needs: "Refund from the app",
      run: async () => {
        const before = await org.balance();
        await getStripe().refunds.create({ payment_intent: topOff.referenceId });
        await org.deliver("refund.created", forPayment(topOff.referenceId), 2);
        same("The balance", await org.balance(), before - (PACK.credits - 1_000));
        const purchase = await org.purchase({ _id: topOff._id });
        same("Cents refunded", purchase?.reversal?.refundedCents, PACK.priceUsd * 100);
        return "the rest came back, and its credits went, even below zero";
      },
    },
    {
      name: "Dispute opened",
      run: async () => {
        await org.useCard(CARD.getsDisputed);
        const previous = await org.purchase({ automatic: true, paymentStatus: "paid" });
        await org.setBalance(LOW_BALANCE);
        await org.turnOnTopOff();
        disputed = await org.topOffAfter(previous?._id);
        await org.deliver("charge.dispute.created", forPayment(disputed.referenceId));
        same("The balance", await org.balance(), LOW_BALANCE);
        same("Auto top-off", await org.pausedBecause(), "disputed");
        const refused = await quoteRefund(getMongoDb(), org.orgId, disputed._id).catch((err: unknown) => err);
        same("Refunding a disputed payment is refused", refused instanceof RefundError, true);
        return "credits held, auto top-off paused, and a refund on top is refused";
      },
    },
    {
      name: "Dispute won",
      needs: "Dispute opened",
      run: async () => {
        const before = await org.balance();
        const { data } = await getStripe().disputes.list({ payment_intent: disputed.referenceId });
        // Stripe's sandbox decides for us when the evidence is these words.
        await getStripe().disputes.update(data[0].id, { evidence: { uncategorized_text: "winning_evidence" }, submit: true });
        await org.deliver("charge.dispute.closed", forPayment(disputed.referenceId));
        same("The balance", await org.balance(), before + PACK.credits);
        return "the credits came back";
      },
    },
    {
      name: "Refund a plan month and end the plan",
      run: async () => {
        await org.useCard(CARD.works);
        const before = await org.balance();
        // What the payment page makes; only the page itself is left out.
        const subscription = await getStripe().subscriptions.create({
          customer: org.customerId,
          items: [{ price: await getStripePriceId(PLAN) }],
          metadata: { organizationId: org.orgId.toString(), plan: PLAN.plan },
        });
        await org.deliver("customer.subscription.created", forCustomer);
        await org.deliver("invoice.paid", forCustomer);
        same("The plan", (await org.account()).plan, PLAN.plan);
        same("The balance", await org.balance(), before + PLAN.credits);

        const month = await org.purchase({ kind: "plan_change", paymentStatus: "paid" });
        if (!month) throw new Error("The paid month isn't in the purchase history");
        const { revision, requestId, refundableCents } = await quoteRefund(getMongoDb(), org.orgId, month._id);
        const refund = { amountCents: refundableCents, revision, requestId, endPlan: true, actorUserId: org.userId.toString() };
        await refundPurchase(getMongoDb(), org.orgId, month._id, refund);
        await org.deliver("customer.subscription.deleted", ({ id }) => id === subscription.id);
        same("The plan", (await org.account()).plan, "free");
        same("The balance", await org.balance(), before);
        return `$${PLAN.priceUsd} back, its credits gone, and the subscription ended`;
      },
    },
    {
      name: "Declined card pauses auto top-off",
      run: async () => {
        await org.useCard(CARD.declinesLater);
        await org.setBalance(LOW_BALANCE);
        await org.turnOnTopOff();
        await waitFor("the pause", async () => (await org.pausedBecause()) !== "not paused");
        same("Auto top-off", await org.pausedBecause(), "declined");
        same("The balance", await org.balance(), LOW_BALANCE);
        return "no credits, and nothing is tried again";
      },
    },
  ];
}

async function prepare(database: string): Promise<void> {
  // Everything below writes to this database and then deletes it, so be sure it is the new one.
  same("The database", getDatabaseConfig().database, database);
  same("The database", getMongoDb().databaseName, database);
  await getMongoClient().connect();
  requireReplicaSet(await getMongoDb().command({ hello: 1 }));
  same("Live mode", (await getStripe().balance.retrieve()).livemode, false);
  await getStripePriceId(PLAN);
  await quietly(() => runMigrations(getMongoDb(), ALL_MIGRATIONS));
}

/** Runs every check, prints the results, and removes what it made. True when all passed. */
export async function runChecks(database: string): Promise<boolean> {
  console.log("Checking payments in your Stripe sandbox. This takes a few minutes; no real money moves.\n");
  const org = new Subject();
  const workers: JobWorker[] = [];
  const cleanUp = async () => {
    await Promise.all(workers.map((worker) => worker.stop()));
    // Deleting the customer also ends any subscription. Its test payments stay in the sandbox.
    if (org.customerId) await getStripe().customers.del(org.customerId);
    if (getMongoDb().databaseName === database) await getMongoDb().dropDatabase();
  };
  process.once("SIGINT", () => {
    console.log("\nStopping, and removing what the check made…");
    void cleanUp().finally(() => process.exit(130));
  });

  const failed = new Set<string>();
  let passed = 0;
  try {
    await prepare(database);
    await org.create();
    for (let i = 0; i < 2; i++) {
      const options = { concurrency: 2, leaseMs: 60_000, pollMs: 500, cancelCheckMs: 5_000, drainMs: 5_000 };
      const handlers = new Map<string, JobHandler>([[AUTO_TOP_OFF_JOB, autoTopOffJobHandler(getMongoDb())]]);
      const worker = new JobWorker(new JobQueueRepository(getMongoDb()), handlers, options, logger);
      worker.start();
      workers.push(worker);
    }
    for (const { name, needs, run } of checksFor(org)) {
      if (needs && failed.has(needs)) {
        failed.add(name);
        console.log(`SKIP  ${name}: it needs "${needs}"`);
        continue;
      }
      try {
        console.log(`PASS  ${name}: ${await run()}`);
        passed += 1;
      } catch (err) {
        failed.add(name);
        logger.error({ err, check: name }, "stripe:check failed");
        console.log(`FAIL  ${name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } finally {
    await cleanUp().catch((err: unknown) => {
      console.log(`WARN  Couldn't remove everything the check made: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  console.log(
    failed.size === 0
      ? `\nRESULT: PASSED, ${passed} checks.`
      : `\nRESULT: FAILED, ${failed.size} of ${passed + failed.size}. Look in logs/stripe-check.log and docs/runbooks/28-check-payments.md.`,
  );
  return failed.size === 0;
}
