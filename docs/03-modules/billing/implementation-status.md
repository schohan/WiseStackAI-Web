# Module: Billing — Implementation Status

## Overview

The Billing module manages subscription lifecycle, usage tracking, tier enforcement, and Stripe integration for organization billing. It implements UC-P.1 through UC-P.5 (purchase and upgrade use cases) and SYS-10 (Set Up Billing & Subscription Tiers). The module spans ~1,469 lines of core library code (schema, repository, service, Stripe) plus API routes, webhook handler, and admin endpoints. Stripe is the payment provider; free tier has no Stripe integration and limits are enforced locally.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Billing overview** — GET `/api/orgs/:orgId/billing` returns plan, usage, limits, credit balance, usage percentages, drift add-on status; reconciles drift add-on at period end
- **Credit balance and usage history** — GET `/api/orgs/:orgId/billing/credits` returns balance and optional paginated usage history (filters: limit, offset, from, to)
- **Plan selection** — GET `/api/orgs/:orgId/billing/plans` returns available plans with limits, priceIds, contactSales flag, and current plan marker
- **Checkout session** — POST `/api/orgs/:orgId/billing/checkout` creates Stripe Checkout for subscription (plan upgrade) or one-time (credit pack); supports plan, packId, successUrl, cancelUrl
- **Credit packs** — GET `/api/orgs/:orgId/billing/credit-packs` returns available packs (100, 500, 2000 credits) and whether org can purchase (paid plan + Stripe)
- **Customer portal** — POST `/api/orgs/:orgId/billing/portal` creates Stripe Customer Portal session for payment method and invoice management (Flow 4.1, 4.2)
- **Subscription cancel** — POST `/api/orgs/:orgId/billing/subscription/cancel` sets cancel_at_period_end; access until currentPeriodEndsAt
- **Subscription change plan** — POST `/api/orgs/:orgId/billing/subscription/change-plan` upgrades Team → Platform (proration via Stripe)
- **Subscription reactivate** — POST `/api/orgs/:orgId/billing/subscription/reactivate` clears cancel_at_period_end
- **Drift add-on enable** — POST `/api/orgs/:orgId/billing/add-ons/drift/enable` adds drift subscription item (UC-P.4, Flow 3.1)
- **Drift add-on cancel** — POST `/api/orgs/:orgId/billing/add-ons/drift/cancel` schedules removal at period end (Flow 3.2)
- **Stripe webhook** — POST `/api/webhooks/stripe` verifies signature; handles checkout.session.completed, customer.subscription.*, invoice.paid, invoice.payment_failed
- **Admin billing** — GET `/api/admin/billing/:orgId` returns org billing status; PUT `/api/admin/billing/:orgId` forces plan change (superadmin)
- **Schema** — BillingAccountDocument (plan, limits, usage, creditBalance, Stripe IDs, drift add-on fields); CreditUsageRecordDocument; TIER_LIMITS; error classes
- **Repository** — findByOrg, create, updatePlan, updateStripeFields, incrementUsage, resetMonthlyUsage; credit balance, usage history, deductCredits, addCredits; findByStripeCustomerId, findByStripeSubscriptionId
- **Service** — createBillingAccount, checkLimit, enforceSeatLimit, enforceTeamLimit, enforceProjectLimit, enforceEvaluationLimit; getBalance, getUsageHistory, deductCredits, addCredits; getBillingStatus, changePlan; reconcileDriftAddOnAtPeriodEnd
- **Stripe integration** — getStripe, isStripeConfigured; getAvailablePlans, getPriceIdForPlan, getCreditPacks, getCreditPackById; getOrCreateStripeCustomer; createCheckoutSession; createPortalSession; updateSubscriptionToPlan, cancelSubscriptionAtPeriodEnd, reactivateSubscription; drift add-on (addDriftAddOnToSubscription, deleteDriftAddOnSubscriptionItem); constructWebhookEvent, handleStripeWebhookEvent
- **Evaluation credit integration** — EvaluationService deducts credits on run, refunds on failure; run API returns lowBalanceWarning when balance < 10; getEstimatedCreditCost for UI
- **Golden synthesis credit integration** — `estimateSynthesisCredits` (2 per golden + 1 per document); `GoldenSynthesisService` deducts `creditsCharged` on commit with reason `golden_synthesis`
- **Audit** — billing.tier_change, billing.credit_deduct, billing.credit_add, billing.addon_enable, billing.addon_cancel

## API Endpoints (Implemented)

| Method | Path | Auth | Permission | Purpose |
|--------|------|------|------------|---------|
| GET | `/api/orgs/:orgId/billing` | Yes | billing.view | Billing overview (plan, usage, limits, credit balance) |
| GET | `/api/orgs/:orgId/billing/credits` | Yes | billing.view | Credit balance + optional usage history |
| GET | `/api/orgs/:orgId/billing/plans` | Yes | billing.view | Available plans with current plan marker |
| GET | `/api/orgs/:orgId/billing/credit-packs` | Yes | billing.view | Available credit packs and purchase eligibility |
| POST | `/api/orgs/:orgId/billing/checkout` | Yes | billing.manage | Create Stripe Checkout (subscription or one-time) |
| POST | `/api/orgs/:orgId/billing/portal` | Yes | billing.manage | Create Stripe Customer Portal session |
| POST | `/api/orgs/:orgId/billing/subscription/cancel` | Yes | billing.manage | Cancel subscription at period end |
| POST | `/api/orgs/:orgId/billing/subscription/change-plan` | Yes | billing.manage | Upgrade plan (Team → Platform) |
| POST | `/api/orgs/:orgId/billing/subscription/reactivate` | Yes | billing.manage | Reactivate cancelled subscription |
| POST | `/api/orgs/:orgId/billing/add-ons/drift/enable` | Yes | billing.manage | Enable drift tracking add-on |
| POST | `/api/orgs/:orgId/billing/add-ons/drift/cancel` | Yes | billing.manage | Cancel drift add-on at period end |
| POST | `/api/webhooks/stripe` | No (signature verified) | — | Stripe webhook handler |
| GET | `/api/admin/billing/:orgId` | Yes | superadmin | Admin: org billing status |
| PUT | `/api/admin/billing/:orgId` | Yes | superadmin | Admin: force plan change |

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.schema.ts` | 191 | BillingAccountDocument, BillingLimits, BillingUsage, CreditUsageRecordDocument, TIER_LIMITS, error classes |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.repository.ts` | 291 | Data access: billingAccounts, creditUsageRecords; Stripe lookups; credit deduct/add |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.service.ts` | 383 | Usage tracking, limit enforcement, plan changes, credit ops, drift reconciliation |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/stripe.ts` | 604 | Stripe client, plans, credit packs, checkout, portal, subscription ops, drift add-on, webhook handlers |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/index.ts` | ~53 | GET billing overview |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/credits.ts` | ~93 | GET credit balance + usage history |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/plans.ts` | ~79 | GET available plans |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/credit-packs.ts` | ~77 | GET credit packs |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/checkout.ts` | ~179 | POST checkout session |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/portal.ts` | ~89 | POST portal session |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/subscription/cancel.ts` | ~106 | POST cancel at period end |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/subscription/change-plan.ts` | ~165 | POST upgrade plan |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/subscription/reactivate.ts` | ~105 | POST reactivate |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/add-ons/drift/enable.ts` | ~152 | POST enable drift add-on |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/add-ons/drift/cancel.ts` | ~132 | POST cancel drift add-on |
| `apps/control-plane/src/pages/api/webhooks/stripe.ts` | ~44 | POST webhook handler |
| `apps/control-plane/src/pages/api/admin/billing/[orgId].ts` | ~119 | GET/PUT admin billing |

## Supported Workflows

- **Flow 1.1: Upgrade from Free to Paid (self-serve)** — Checkout POST with mode=subscription, plan=team|platform; Stripe Checkout; webhook updates tier, plan allowance credits
- **Flow 1.2: Upgrade to higher paid tier** — change-plan POST when org has subscription; Stripe proration
- **Flow 2.1: View credit balance and usage** — GET credits with includeHistory; balance + usageHistory
- **Flow 2.2: Run evaluation using credits** — EvaluationService deducts credits before run; run API returns lowBalanceWarning; InsufficientCreditsError (402)
- **Flow 2.4: Commit golden synthesis using credits** — GoldenSynthesisService deducts `creditsCharged` on commit; reason `golden_synthesis`
- **Flow 2.3: Purchase or top-up credits** — Checkout POST with mode=one_time, packId; webhook adds credits; policy: paid plan only
- **Flow 3.1: Subscribe to drift tracking** — drift/enable POST adds subscription item; webhook syncs driftTrackingEnabled
- **Flow 3.2: Cancel drift add-on** — drift/cancel POST sets driftAddOnCancelAtPeriodEnd; reconciliation removes item at period end
- **Flow 4.1: Update payment method** — Portal POST redirects to Stripe Customer Portal
- **Flow 4.2: View invoices** — Via Stripe Customer Portal (no dedicated invoices API)
- **Flow 4.3: Cancel or downgrade subscription** — cancel POST; reactivate POST to undo before period end

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| GET `/api/orgs/:orgId/billing/usage` — detailed usage breakdown | — | Not implemented. Usage is embedded in GET billing (usagePercentages, usage object). No dedicated usage endpoint. |
| PUT `/api/orgs/:orgId/billing/plan` — request plan change | POST `/api/orgs/:orgId/billing/subscription/change-plan` (upgrades only) | Different method and path. No PUT plan endpoint. Change-plan is POST and only supports upgrades; downgrade requires cancel. |
| GET `/api/orgs/:orgId/billing/invoices` — list invoices | — | Not implemented. Invoices are accessed via Stripe Customer Portal only. |
| GET `/api/admin/billing` — billing dashboard across all orgs | — | Not implemented. Only GET `/api/admin/billing/:orgId` for a specific org exists. |
| GET `/api/admin/billing/orgs/:orgId` | GET `/api/admin/billing/:orgId` | Path differs (no `/orgs/` segment). |
| PUT `/api/admin/billing/orgs/:orgId/plan` | PUT `/api/admin/billing/:orgId` with body `{ plan }` | Path differs; functionality equivalent. |
| Limit enforcement: enforceSeatLimit, enforceTeamLimit, enforceProjectLimit | BillingService has methods | Not called from membership/team/project creation APIs. Phase 2 plan expects these to be invoked before add member, create team, create project. |
| enforceEvaluationLimit (billing.usage.evaluationsThisMonth) | EvaluationService uses checkEvaluationLimit (counts from evaluations collection) | Evaluation limit uses evaluation count, not billing account usage counter. billing.usage.evaluationsThisMonth is never incremented. |
| Usage resets monthly on billing cycle date | resetMonthlyUsage exists in repo | No cron or scheduled job calls resetMonthlyUsage. |
| Notification module: usage warnings, billing alerts | — | Design lists Notification module as dependency; no integration for usage warnings or billing alerts. |
| Soft limits (warning at 80%, block at 100%) | Hard limits only | No soft-limit warning behavior; limits block at 100%. |
| Downgrade to lower tier (e.g. Platform → Team) | Cancel only; no downgrade | change-plan supports upgrades only. Downgrade requires cancel and re-subscribe to lower plan. |

## Integration Points

- **Organization module** — Billing account created during org provisioning (SYS-5); org.plan synced on plan change; BillingService.changePlan updates organizations collection.
- **Evaluation module** — BillingRepository.deductCredits/addCredits used in EvaluationService.runEvaluation; getEstimatedCreditCost for UI; InsufficientCreditsError on run; refund on failure.
- **Audit module** — createAuditEntry for billing.tier_change, billing.credit_deduct, billing.credit_add, billing.addon_enable, billing.addon_cancel.
- **Middleware** — requireAuth, requirePermission (billing.view, billing.manage), resolveTenantContext, requireSuperadmin (admin routes).
- **Config** — stripe.* from apps/control-plane/src/lib/config.ts: secretKey, webhookSecret, priceIdTeam, priceIdPlatform, priceIdCredits100/500/2000, priceIdDriftAddOnMonthly.
- **Membership/Team/Project modules** — BillingService.enforceSeatLimit, enforceTeamLimit, enforceProjectLimit exist but are not invoked by those modules.

## Enhancement Context

- **Stripe env vars** — STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET required for checkout/portal/webhooks. Plan prices: STRIPE_PRICE_TEAM_MONTHLY, STRIPE_PRICE_PLATFORM_MONTHLY. Credit packs: STRIPE_PRICE_CREDITS_100, STRIPE_PRICE_CREDITS_500, STRIPE_PRICE_CREDITS_2000. Drift: STRIPE_PRICE_DRIFT_ADDON_MONTHLY.
- **Free tier** — No Stripe; admin PUT can set enterprise. Self-serve upgrade requires checkout.
- **Plan allowance credits** — Webhook adds maxEvaluationsPerMonth credits on subscription created/updated when plan changes.
- **Drift reconciliation** — getBillingStatus calls reconcileDriftAddOnAtPeriodEnd; no separate cron. Consider cron for orgs with driftAddOnCancelAtPeriodEnd.
- **invoice.paid handler** — Handles one_time billing_reason; checkout.session.completed also handles credit packs. Possible redundancy; primary path is checkout.session.completed.
- **Credit pack policy** — One-time purchase only for paid plans (team, platform). Free tier must upgrade first.
- **Enterprise** — contactSales: true in getAvailablePlans; no priceId. Admin PUT can set enterprise plan directly.
