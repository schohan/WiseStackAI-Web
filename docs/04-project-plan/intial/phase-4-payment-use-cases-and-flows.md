# Phase 4 — Payment Use Cases and User Flows

Add **customer-facing purchase and upgrade flows** to the system: upgrading to a paid account, evaluation credits (view, use, top-up), optional drift-tracking subscription, and subscription/payment management. This phase implements the use cases and user flows defined in the product docs and depends on Phase 2 (billing tier definitions, usage tracking) and Phase 3 (evaluations that consume credits).

**Source documents:**
- [use-cases.md](../../00-product/use-cases.md) — tier model, UC-0.4 (Superadmin billing), Tier 1/2 context
- [use-cases-purchase-and-upgrade.md](../../00-product/use-cases-purchase-and-upgrade.md) — UC-P.1 through UC-P.5
- [purchase-and-upgrade-user-flows.md](../../00-product/user-flows/purchase-and-upgrade-user-flows.md) — flows 1.1–1.2, 2.1–2.3, 3.1–3.2, 4.1–4.3

---

## Scope Summary

| Concept | Description |
|--------|-------------|
| **Free tier** | Limited usage: small credit allowance and/or capped evaluations; no drift tracking. |
| **Paid account / Team plan** | Paid subscription: higher or unlimited evaluation credits, optional add-ons (e.g. drift), more seats/datasets. |
| **Evaluation credits** | Consumable balance used to run evaluations. Initial set from plan; top-up or upgrade for more. |
| **Drift tracking subscription** | Optional add-on enabling proactive drift monitoring and alerts; billed separately or bundled. |

---

## Dependencies

| Depends on | Why |
|------------|-----|
| **Phase 1** | Auth, RBAC, audit, middleware |
| **Phase 2** | Organizations, billing tier definitions, usage tracking (SYS-10), API keys |
| **Phase 3** | Evaluations (credit consumption), presets, golden datasets |

Phase 2 Task 2.7 establishes tier definitions and usage counters; **Stripe (or payment provider) integration is deferred** there. This phase adds payment processing and the self-serve flows.

---

## Use Case and Flow Mapping

### Use cases implemented (UC-P.x)

| ID | Use case | Primary actor | Outcome |
|----|----------|---------------|---------|
| UC-P.1 | Upgrade to a paid account | Org Admin | Org on paid plan; credits and features per plan |
| UC-P.2 | View and use evaluation credits | AI/ML Engineer, Org Admin | Transparent balance and consumption; evaluations consume credits |
| UC-P.3 | Purchase or top-up evaluation credits | Org Admin | One-time credit purchase; balance increased |
| UC-P.4 | Subscribe to drift tracking (optional add-on) | Org Admin, Platform Lead | Drift monitoring and alerts enabled; add-on billed |
| UC-P.5 | Manage subscription and payment method | Org Admin | Payment method updated; invoices viewed; cancel/renew |

### User flows implemented

| Area | Flows |
|------|--------|
| **Upgrade to paid** | 1.1 Upgrade from free to paid (self-serve), 1.2 Upgrade to higher paid tier |
| **Evaluation credits** | 2.1 View credit balance and usage, 2.2 Run evaluation using credits, 2.3 Purchase or top-up credits |
| **Drift subscription** | 3.1 Subscribe to drift tracking (add-on), 3.2 Cancel drift add-on |
| **Subscription management** | 4.1 Update payment method, 4.2 View invoices and billing history, 4.3 Cancel or downgrade subscription |

---

## Task Overview

| Task | Use case / Flow | Description |
|------|------------------|-------------|
| 4.1 | UC-P.2, Flow 2.1 | Evaluation credits model and API (balance, usage history, deduct on run) |
| 4.2 | UC-P.2, Flow 2.2 | Enforce credit check and deduction in evaluation run (integrate with Phase 3) |
| 4.3 | UC-P.1, UC-P.5, Flows 1.1, 1.2, 4.x | Payment provider integration (Stripe): checkout, subscription, payment method, invoices |
| 4.4 | UC-P.1, Flows 1.1, 1.2 | Upgrade/downgrade plan flows (self-serve and proration) |
| 4.5 | UC-P.3, Flow 2.3 | Purchase or top-up evaluation credits (one-time) |
| 4.6 | UC-P.4, Flows 3.1, 3.2 | Drift tracking as optional add-on (subscription and cancel) |
| 4.7 | UC-P.5, Flows 4.1–4.3 | Billing UI: subscription, payment method, invoices, cancel/downgrade |
| 4.8 | — | Credit display in header/dashboard and evaluation run UX (estimate, confirm, insufficient-credit handling) |

---

## Task Dependency Graph

```
4.1 Credits model & API
 ├─► 4.2 Enforce credits in evaluation run
 ├─► 4.5 Top-up credits (uses same balance)
 └─► 4.8 Credit display & run UX

4.3 Payment provider (Stripe)
 ├─► 4.4 Upgrade/downgrade plan flows
 ├─► 4.5 Top-up credits (one-time purchase)
 ├─► 4.6 Drift add-on subscription
 └─► 4.7 Billing UI (payment method, invoices, cancel)
```

---

## Task 4.1 — Evaluation Credits Model and API

**Implements:** UC-P.2 (View and use evaluation credits), Flow 2.1 (View credit balance and usage)

**What gets built:**
- Extend billing schema: credit balance (per org), credit usage history (per run or aggregated)
- Repository/service methods: getBalance(orgId), getUsageHistory(orgId, filters), deductCredits(orgId, amount, reason), addCredits(orgId, amount, reason)
- API: GET org billing/credits (balance + optional usage history)
- Ensure Phase 2 billing account supports a `creditBalance` (or equivalent) and usage records for credits

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.2)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flow 2.1)
- `docs/03-modules/billing/module-context.md` (if present)
- `docs/06-project-plan/intial/phase-2-tenant-lifecycle.md` (Task 2.7 Billing Module)

**Verification:**
- Billing account exposes credit balance and usage history via API
- Credits can be deducted and added atomically; balance and history stay consistent

---

## Task 4.2 — Enforce Credits in Evaluation Run

**Implements:** UC-P.2 (View and use evaluation credits), Flow 2.2 (Run evaluation using credits)

**What gets built:**
- Before starting an evaluation: compute estimated credit cost (e.g. from models × samples or tier rules)
- Check sufficient credit balance; if not, return clear error and prompt top-up/upgrade (per alternatives in UC-P.2)
- On successful evaluation completion: deduct credits and record in usage history (link to evaluation id)
- Optional: soft limit warning when balance is below a threshold

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.2)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flow 2.2)
- Phase 3 evaluation run implementation (e.g. `phase-3-mvp-features.md` task for UC-1.7)

**Verification:**
- Running an evaluation shows estimated cost and blocks or warns when insufficient credits
- After run, balance decreases and usage history shows the run

---

## Task 4.3 — Payment Provider Integration (Stripe)

**Implements:** UC-P.1, UC-P.5; foundation for Flows 1.1, 1.2, 4.1, 4.2, 4.3

**What gets built:**
- Stripe (or chosen provider) setup: products/prices for plans and add-ons, customer per organization
- Create/update Stripe Customer when org is created or first upgrade
- Checkout session for subscription (plan) and for one-time (credit packs)
- Webhook handlers: subscription created/updated/deleted, invoice paid/failed, payment method updated
- Map webhook events to: update billing account tier, add credits, activate/cancel drift add-on, store invoice references
- API routes: create checkout session, portal session (customer billing portal for payment method and invoices), optional attach payment method

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.1, UC-P.5)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flows 1.1, 1.2, 4.1, 4.2, 4.3)
- `docs/06-project-plan/intial/phase-2-tenant-lifecycle.md` (Task 2.7)

**Verification:**
- Test mode: complete subscription checkout; webhook updates org tier and billing account
- Customer can open billing portal and update payment method; invoices visible
- Failed payment handling and optional grace period/downgrade per UC-P.5 alternatives

---

## Task 4.4 — Upgrade and Downgrade Plan Flows

**Implements:** UC-P.1 (Upgrade to a paid account), Flows 1.1 (Free → Paid), 1.2 (Lower → Higher paid tier)

**What gets built:**
- Plan selection UI/API: list available plans (from system config or Stripe products), show price, included credits, seats, add-ons
- Upgrade path: free → Team (or higher); lower paid → higher paid; create Stripe checkout for subscription; on success (webhook or redirect), set org tier and apply new limits/credits
- Proration: handle mid-cycle upgrade (Stripe handles proration if using Stripe Billing)
- Downgrade/cancel: Flow 4.3 — cancel or downgrade at period end; subscription remains active until end; then revert tier and limits (Task 4.7 can own UI; this task ensures backend and Stripe subscription state stay in sync)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.1)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flows 1.1, 1.2, 4.3)

**Verification:**
- Self-serve upgrade from free to paid results in correct plan and credit allowance
- Upgrade from Team to higher tier applies new limits at next cycle or immediately per policy
- Cancel/downgrade keeps access until period end then reverts

---

## Task 4.5 — Purchase or Top-Up Evaluation Credits

**Implements:** UC-P.3 (Purchase or top-up evaluation credits), Flow 2.3

**What gets built:**
- Credit packs: define products (e.g. 100, 500, 2000 credits) and one-time Stripe price (or equivalent)
- UI/API: list packs and optional custom amount; create Stripe checkout for one-time payment; on success (webhook or redirect), add credits to org balance (Task 4.1) and record transaction in billing history
- Policy: only for paid plan or allow one-time on free tier per product decision
- If no payment method: prompt to add via billing portal or inline (Task 4.3)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.3)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flow 2.3)

**Verification:**
- One-time credit purchase adds to balance and appears in billing history
- Receipt/invoice available (Stripe invoice or receipt)

---

## Task 4.6 — Drift Tracking Optional Add-On

**Implements:** UC-P.4 (Subscribe to drift tracking), Flows 3.1 (Subscribe), 3.2 (Cancel)

**What gets built:**
- Stripe: product/price for “Drift tracking” add-on (monthly/yearly); attach as subscription item to main plan subscription when enabled
- Enable add-on: API + UI to add subscription item; webhook or API callback updates org feature flags (e.g. `driftTrackingEnabled`); drift monitoring (UC-2.4) and alerts (UC-2.5) become available
- Cancel add-on: remove subscription item at period end; at period end set `driftTrackingEnabled` false and disable drift for org
- Billing UI shows add-on status and option to enable/cancel (can be part of Task 4.7)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.4)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flows 3.1, 3.2)
- `docs/00-product/use-cases.md` (UC-2.4, UC-2.5)

**Verification:**
- Enabling drift add-on activates drift configuration and alerts for the org
- Cancelling disables at period end; no refund for partial period per UC-P.4

---

## Task 4.7 — Billing UI: Subscription, Payment, Invoices, Cancel

**Implements:** UC-P.5 (Manage subscription and payment method), Flows 4.1, 4.2, 4.3

**What gets built:**
- **Settings → Billing** (or equivalent): current plan, next billing date, credit balance summary, link to “Upgrade” / “Change plan” (Tasks 4.3, 4.4)
- **Payment method:** show current method; “Update payment method” opens Stripe Customer Portal or inline element to add/update card; confirm saved (Task 4.3)
- **Invoices / Billing history:** list past invoices with download/view (Stripe Customer Portal or API to list invoices and PDF links)
- **Cancel or downgrade:** “Cancel subscription” or “Downgrade to free”; confirm; set subscription to cancel at period end; show “Active until &lt;date&gt;” and option to re-subscribe before end (Flow 4.3)
- **Add-ons:** show Drift tracking status; enable/cancel (Task 4.6)
- **Credits:** link to credit balance and “Purchase credits” (Task 4.5)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.5)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flows 4.1, 4.2, 4.3)

**Verification:**
- Org Admin can update payment method, view/download invoices, cancel or downgrade, and see add-ons
- After cancel, access continues until period end then reverts

---

## Task 4.8 — Credit Display and Evaluation Run UX

**Implements:** UC-P.2 (transparent balance and consumption), Flows 2.1, 2.2 (display and run experience)

**What gets built:**
- **Credit balance in header or dashboard:** show “X credits remaining” (and optional link to Billing → Credits)
- **When starting an evaluation:** show estimated credit cost (from Task 4.2); confirm step with estimate; if insufficient credits, block with message and CTA to top-up or upgrade (Flow 2.2)
- Optional: usage detail page (per run, per team/org for admins) using Task 4.1 usage history

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/use-cases-purchase-and-upgrade.md` (UC-P.2)
- `docs/00-product/user-flows/purchase-and-upgrade-user-flows.md` (Flows 2.1, 2.2)

**Verification:**
- User always sees current credit balance where appropriate
- Evaluation run flow shows estimate and prevents run when insufficient credits with clear next steps

---

## Definition of Done — Phase 4

- [ ] Credit balance and usage history are stored and exposed via API; credits can be deducted and added atomically
- [ ] Evaluation run checks credit balance, shows estimated cost, and deducts credits on success; insufficient credits block run with top-up/upgrade prompt
- [ ] Stripe (or payment provider) is integrated: checkout for subscription and one-time, webhooks update org tier and credits
- [ ] Self-serve upgrade from free to paid and between paid tiers works; proration and period-end behavior are correct
- [ ] One-time credit pack purchase adds credits to org and appears in billing history
- [ ] Drift tracking can be enabled as add-on and cancelled at period end; org feature flag and drift behavior stay in sync
- [ ] Billing UI: current plan, payment method update, invoices, cancel/downgrade, add-ons, and credit purchase are available to Org Admin
- [ ] Credit balance is visible in header/dashboard; evaluation run shows estimate and handles insufficient credits
- [ ] Enterprise/quote-based upgrades can redirect to “Contact sales” without self-serve payment (config or feature flag)

---

## File Organization

| File | Contents |
|------|----------|
| `phase-4-payment-use-cases-and-flows.md` | This document: tasks 4.1–4.8 for payment use cases and user flows |

This phase extends the existing plan in `00-overview.md`. To add Phase 4 to the overview, add a row to the Phases table and a “Phase 4 — Payment & Upgrade Flows” section mapping tasks to UC-P.x and the purchase-and-upgrade user flows.

---

## Link to Existing Use Cases

- **Tier 1 (use-cases.md):** UC-1.x assume free/paid Team plan; UC-P.1 and UC-P.2/UC-P.3 define how users get and use **credits** for evaluations.
- **Tier 2 (use-cases.md):** UC-2.4 and UC-2.5 describe drift behavior; **UC-P.4** defines how the org **subscribes** to drift tracking and how it is billed.
- **UC-0.4 (Superadmin billing):** Superadmin continues to manage tiers and overrides at platform level; UC-P.x are **customer self-serve** flows. Enterprise/quote-based upgrades can defer to sales and then Superadmin or provisioning automation.
