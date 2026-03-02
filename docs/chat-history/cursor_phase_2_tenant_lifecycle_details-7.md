# Phase 2 tenant lifecycle details
_Exported on 2/22/2026 at 01:31:10 EST from Cursor (2.4.27)_

---

**User**

@phase-2-tenant-lifecycle.md (509-598) 

---

**Cursor**

I'll start by gathering all the context files referenced in Task 2.7 to plan the implementation properly.

Now let me read the actual implementation files to get the exact code patterns.

Let me also read the existing API routes and seed scripts for patterns.

Let me read one more tenant-scoped API route for the exact pattern, plus the organization schema and the audit helper.

Let me check the existing permissions setup for billing-related permissions.

I now have a comprehensive understanding of all the patterns. Let me implement Task 2.7.

Starting with the schema.

Now the seed script and API routes.

Now update the seed runner to include seed 004.

Now the API routes. First, the org billing route.

Now let me verify everything with lint checks.

All TypeScript errors are pre-existing in `src/test/modules/audit/audit.test.ts` — none in the new billing module files. The implementation is clean.

Task 2.7 — Billing Module is implemented. Here's what was built:

---

**1. Schema** — `src/lib/modules/billing/billing.schema.ts`
- `BillingAccountDocument` interface with plan, limits, usage, Stripe placeholders, and status
- `BillingLimits` interface covering all 8 limit dimensions from SYS-10 (seats, teams, projects/team, presets, golden datasets, dataset storage, evaluations/month, recommendations/month)
- `BillingUsage` interface for tracked counters
- `TIER_LIMITS` constant with exact values from the SYS-10 Tier Limits Reference table (-1 = unlimited)
- `LimitCheckResult` return type for enforcement checks
- Error classes: `BillingAccountNotFoundError`, `BillingLimitExceededError`, `InvalidPlanError`

**2. Repository** — `src/lib/modules/billing/billing.repository.ts`
- `findByOrg()` — get billing account for the org
- `create(plan)` — creates billing account with tier-appropriate limits
- `updatePlan(newPlan)` — changes plan and limits atomically
- `incrementUsage(field, amount)` — atomic `$inc` on a usage counter
- `resetMonthlyUsage()` — resets `evaluationsThisMonth` for cron jobs

**3. Service** — `src/lib/modules/billing/billing.service.ts`
- `createBillingAccount(plan)` — creates with correct limits
- `checkLimit(limitKey)` — returns `{ allowed, current, limit, percentUsed }`
- `enforceSeatLimit()` — live count from memberships collection
- `enforceTeamLimit()` — live count from teams collection
- `enforceProjectLimit(teamId)` — live count from projects collection
- `enforceEvaluationLimit()` — reads from usage counter
- `getBillingStatus()` — returns full account with computed usage percentages
- `changePlan(newPlan, ctx)` — updates billing + org plan + audit log

**4. Seed** — `src/lib/db/seeds/004-billing-tiers.ts` + updated `run-seeds.ts`
- Seeds tier limit definitions into `systemConfig` for reference (idempotent, versioned)

**5. API Routes**
- `GET /api/orgs/[orgId]/billing/` — billing status for org (requires `billing.view`)
- `GET /api/admin/billing/[orgId]` — superadmin view of org billing
- `PUT /api/admin/billing/[orgId]` — superadmin changes org plan

All files follow the established patterns: module layering, tenant-scoped queries, audit logging, `jsonResponse` helper, error class handling, and permission checks via existing RBAC (`billing.view`, `billing.manage`). No Stripe integration (deferred per spec). Zero lint errors introduced.

