# Runbook: Check payments in the Stripe sandbox

One command proves that auto top-off, refunds and disputes work, with real payments in your Stripe sandbox. It takes a few minutes and moves no real money. Run it after a change to billing, after updating Stripe's library or `catalog.ts`, and before you go live.

## Before you start

- A laptop set up as in [runbook 09](09-billing-and-credits.md#set-up-stripe-or-change-a-price): a sandbox key (`sk_test_…`) in `.env`, and `pnpm stripe:sync` run once.
- MongoDB running. The app and the worker don't need to be.
- **Stop `stripe listen`** if it is running. Otherwise your local app also gets these payments, doesn't know the organization, and logs errors that mean nothing. A shared server that uses the same sandbox gets them too; give each environment its own sandbox.

## Steps

1. From the repository root:

   ```bash
   pnpm stripe:check
   ```

2. Read the last line. `RESULT: PASSED, 7 checks.` means all of these work:

   | Check | What it does |
   | --- | --- |
   | Signing in tops off once | Signs in six times at once with a low balance, with two workers. One charge, one pack |
   | Refund from the app | Refunds $10 of the pack. Its credits go once, auto top-off pauses, and the next sign-in charges nothing |
   | Refund made in Stripe | Refunds the rest in Stripe, as from its Dashboard. The app takes back the rest of the credits |
   | Dispute opened | Pays with a card whose owner disputes it. Credits are held, auto top-off pauses, and a refund on top is refused |
   | Dispute won | Answers the dispute with Stripe's winning test answer. The credits return |
   | Refund a plan month and end the plan | Subscribes to Starter, then refunds the month. The credits go and the subscription ends |
   | Declined card pauses auto top-off | A card that saves but can't be charged. Auto top-off pauses |

**What it touches.** It makes a new database on your MongoDB server and a new customer in the sandbox, and deletes both at the end. Your own data isn't read or changed. The test payments stay in the sandbox's list. It refuses to start with a live key, or where `ENVIRONMENT` is production.

## Check by hand

A person still has to do these, because they happen on Stripe's pages or need your eyes. Do them once before going live, and again if those pages change:

1. **Buy a pack** on Settings → Billing with card `4242 4242 4242 4242`. The credits arrive.
2. **Choose a plan**, then cancel it. Billing says when it ends.
3. **Add a card** for auto top-off on Stripe's page. Billing shows it as on.
4. **Refund** a purchase in Platform Ops → Tenants → the organization → Billing. The amounts in the dialog make sense.
5. **On a server:** in Stripe, Developers → Webhooks, the endpoint's deliveries succeed. The command signs Stripe's events itself, so it doesn't test your webhook address or its secret.
6. **Renewals:** a month's renewal needs a Stripe test clock. The command doesn't cover it yet.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Refused: STRIPE_SECRET_KEY isn't a sandbox key` | A live key, or not a key | Put the sandbox's `sk_test_…` key in `.env`. Nothing was run |
| `Run pnpm stripe:sync` | The sandbox has no prices, or other ones | Run it, then check again |
| `connect ECONNREFUSED`, or `Server selection timed out` | MongoDB isn't running | Start it ([runbook 01](01-local-setup-and-first-boot.md)) |
| `not authorized on wisestack_stripe_check_…` | The database user may use only one database | Use a local MongoDB for this |
| `Waited 90 seconds for Stripe's … event` | Stripe was slow, or the key belongs to another sandbox | Run it again; check https://status.stripe.com |
| Any other `FAIL` | The app and Stripe disagree | The line says what was expected. `logs/stripe-check.log` has the details. Don't release until it passes |
| `SKIP` | It continues from a check that failed | Fix that one first |

## Undo

Nothing to undo. If the command was killed before it could tidy up, drop the databases named `wisestack_stripe_check_…`, and delete the customers named "WiseStackAI stripe:check" in the sandbox.
