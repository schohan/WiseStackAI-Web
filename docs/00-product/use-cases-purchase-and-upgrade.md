# WiseStackAI — Purchase and Upgrade Use Cases

Use cases for **customer-facing purchase and upgrade flows**: upgrading to a paid account, evaluation credits, and optional drift-tracking subscription. These complement the tier-based use cases in [use-cases.md](./use-cases.md) by defining the concrete user journeys and system behavior for billing and monetization.

**Source documents:** [problem.md](./problem.md), [personas.md](./personas.md), [use-cases.md](./use-cases.md).

---

## Model Overview

| Concept | Description |
|--------|-------------|
| **Free tier** | Limited usage: small credit allowance and/or capped evaluations; no drift tracking. |
| **Paid account / Team plan** | Paid subscription: higher or unlimited evaluation credits, optional add-ons (e.g. drift), more seats/datasets. |
| **Evaluation credits** | Consumable balance used to run evaluations. Users receive an initial set of credits (free or paid); can top up or get more via plan upgrade. |
| **Drift tracking subscription** | Optional add-on that enables proactive drift monitoring and alerts (economic, pricing, capability, deprecation, terms). Billed separately or as part of a bundle. |

---

## UC-P.1: Upgrade to a Paid Account

| Field | Description |
|-------|-------------|
| **Actor** | Org Admin (primary), or billing owner for the organization |
| **Goal** | Move the organization from free tier to a paid plan so the team gets more evaluation credits and optional features (e.g. drift tracking) |
| **Preconditions** | Organization exists and is on free tier (or lower paid tier). User has Org Admin or billing role. |
| **Main flow** | 1. User navigates to Billing or Subscription in settings. 2. Views current plan (e.g. Free) and usage. 3. Clicks Upgrade (or Change plan). 4. Selects a paid plan (e.g. Team plan) and sees price, included credits, seats, and optional add-ons. 5. Enters or confirms payment method (card, invoice if eligible). 6. Confirms purchase. 7. System charges according to billing cycle and activates the new plan. 8. User sees confirmation and updated plan details; evaluation credit balance is updated per plan (e.g. monthly credit allowance). |
| **Postconditions** | Organization is on the selected paid plan. Payment method is on file. Credits and features (per plan) are available. |
| **Alternatives** | Payment fails → show error and retry; plan not changed. User cancels → remain on current plan. Enterprise/quote-based → redirect to contact sales; no self-serve payment. |

---

## UC-P.2: View and Use Evaluation Credits

| Field | Description |
|-------|-------------|
| **Actor** | AI/ML Engineer (primary), Org Admin, any user who can run evaluations |
| **Goal** | Understand how many credits the org/team has and use them to run evaluations without hitting a hard paywall unexpectedly |
| **Preconditions** | User is logged in. Organization has a credit balance (free allowance or paid plan). |
| **Main flow** | 1. User sees credit balance in header, dashboard, or Billing (e.g. "X credits remaining"). 2. When starting an evaluation, user sees estimated credit cost for the run (e.g. based on number of models × samples). 3. User confirms and runs evaluation. 4. System deducts credits upon successful run (or at commit). 5. Balance updates; user can view credit usage history (per run, per team, or org-wide for admins). |
| **Postconditions** | Credits consumed are reflected in balance and history. Evaluations run only when sufficient credits exist (or soft warning if approaching limit). |
| **Alternatives** | Insufficient credits → block run and prompt to top up or upgrade. Free tier exhausted → prompt upgrade or purchase credits. |

---

## UC-P.3: Purchase or Top-Up Evaluation Credits

| Field | Description |
|-------|-------------|
| **Actor** | Org Admin (primary), or billing owner |
| **Goal** | Buy additional evaluation credits when the org is running low, without necessarily changing plan |
| **Preconditions** | Organization has a paid plan or is allowed to purchase credits (policy may allow one-time credit purchase on free tier). Payment method on file or entered at checkout. |
| **Main flow** | 1. User navigates to Billing → Credits (or Upgrade / Get credits). 2. Views current balance and optional usage trend. 3. Selects a credit pack (e.g. 100, 500, 2000) or enters custom amount if supported. 4. Sees one-time price and confirms. 5. System charges one-time and adds credits to org balance. 6. User sees updated balance and receipt. |
| **Postconditions** | Credit balance increased by purchased amount. Transaction appears in billing history. |
| **Alternatives** | No payment method → prompt to add payment method then complete purchase. Credit packs only on paid plan → prompt to upgrade first. |

---

## UC-P.4: Subscribe to Drift Tracking (Optional Add-On)

| Field | Description |
|-------|-------------|
| **Actor** | Org Admin (primary), Platform Lead (may enable for org) |
| **Goal** | Enable proactive model drift tracking and alerts for the organization via an optional subscription |
| **Preconditions** | Organization is on a plan that supports add-ons (e.g. paid Team plan or above). User has permission to manage subscription add-ons. |
| **Main flow** | 1. User navigates to Billing → Add-ons or Settings → Drift tracking. 2. Sees drift tracking as an optional subscription (e.g. monthly/yearly price). 3. Enables "Drift tracking" add-on and confirms. 4. System adds the subscription to the org's billing and activates drift monitoring (per UC-2.4). 5. Platform Lead or designated users can configure alert types and channels (existing use case). 6. User sees add-on on next invoice and can disable from same page. |
| **Postconditions** | Drift tracking subscription is active. Org can configure and receive drift alerts. Billing includes add-on until cancelled. |
| **Alternatives** | Already subscribed → show current status and option to cancel. Plan does not support add-ons → prompt to upgrade plan. Cancel add-on → drift monitoring disabled at end of billing period; no refund for partial period. |

---

## UC-P.5: Manage Subscription and Payment Method

| Field | Description |
|-------|-------------|
| **Actor** | Org Admin (primary), billing owner |
| **Goal** | Keep payment method up to date, view invoices, and cancel or change subscription without contacting support |
| **Preconditions** | Organization has or had a paid relationship (plan or one-time purchase). |
| **Main flow** | 1. User navigates to Billing → Subscription (or Payment method). 2. Views current plan, next billing date, and payment method. 3. To update payment: clicks Update payment method, enters new card (or selects existing), saves; system validates and stores. 4. To view invoices: opens Invoices / Billing history, downloads or views past invoices. 5. To cancel: clicks Cancel subscription (or Downgrade to free); confirms; subscription remains active until end of period, then reverts to free (or specified tier). 6. To renew after cancel: re-subscribe before or after period end per UC-P.1. |
| **Postconditions** | Payment method updated or subscription state changed as requested. Invoices available for record-keeping. |
| **Alternatives** | Failed payment on renewal → retry, then notify and optionally downgrade after grace period. Cancel with refund policy → per business rules (e.g. no refund for partial month). |

---

## Summary: Purchase and Upgrade Use Cases

| ID | Use case | Primary actor | Outcome |
|----|----------|---------------|---------|
| UC-P.1 | Upgrade to a paid account | Org Admin | Org on paid plan; credits and features per plan |
| UC-P.2 | View and use evaluation credits | AI/ML Engineer, Org Admin | Transparent balance and consumption; evaluations consume credits |
| UC-P.3 | Purchase or top-up evaluation credits | Org Admin | One-time credit purchase; balance increased |
| UC-P.4 | Subscribe to drift tracking (optional add-on) | Org Admin, Platform Lead | Drift monitoring and alerts enabled; add-on billed |
| UC-P.5 | Manage subscription and payment method | Org Admin | Payment method updated; invoices viewed; cancel/renew |

---

## Link to Existing Use Cases

- **Tier 1 (use-cases.md):** UC-1.x assume a free/paid Team plan; UC-P.1 and UC-P.2/UC-P.3 define how users get and use **credits** for evaluations.
- **Tier 2 (use-cases.md):** UC-2.4 (Configure drift monitoring) and UC-2.5 (Act on drift alert) describe drift behavior; **UC-P.4** defines how the org **subscribes** to drift tracking as an optional add-on and how it is billed.
- **UC-0.4 (Superadmin billing):** Superadmin still manages tiers and overrides at platform level; UC-P.x are **customer self-serve** flows. Enterprise/quote-based upgrades can defer to sales and then Superadmin or provisioning automation.
