# Phase 3 MVP features discussion
_Exported on 2/23/2026 at 23:35:04 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (898-965) 

---

**Cursor**

I'll start by reading the context files referenced in the task to understand the current codebase patterns before planning the implementation.

Now let me read the existing evaluation and recommendation schemas, and explore the existing codebase patterns for services, repositories, and API routes.

Let me read a few more specific files to nail down the exact patterns before planning.

Let me also check the middleware patterns and the AppLayout for navigation.

Now I have a thorough understanding of the codebase. Let me also check the audit helper/repository and the recommendation repository patterns.

I now have a thorough understanding of the codebase. Let me plan and implement Task 3.11.

Now let me write the plan to `tasks/todo.md` and start implementing.

Now let me implement the decision history service. The key insight: decisions are evaluations where `recommendations.selectedTier` exists (meaning someone selected a recommendation tier).

Now let me create the API routes. I need to create the directory first.

Now the Astro page, following the exact pattern from `evaluations.astro`.

Now the main `DecisionHistory.svelte` component — the chronological log with filters.

Now the `DecisionDetailView.svelte` — the full decision context with all three recommendations, selection rationale, and timeline.

Now let me add the Decisions nav item to the AppLayout sidebar. I'll place it after "Members" with a clock/history icon.

Now let me run lint checks on all new/modified files.

Let me check the error location and fix it.

The issue is that `modelId` in the interface is typed as `string`, so the `typeof` check narrows it to `never` in the else branch. Since `modelId` is always a string in the JSON response (ObjectId gets serialized), I can simplify this.

Clean. Now let me run the TypeScript check.

Let me check what those 7 errors are — I need to see if any are from my new files.

All 7 errors are pre-existing in `audit.test.ts` — none from my new files. My changes introduce zero new errors.

Now let me update the todo.md with results.

Task 3.11 — Decision History is complete. Here's a summary of what was built:

**7 files created/modified:**

| File | What |
|---|---|
| `src/lib/modules/evaluations/decision-history.service.ts` | Service with `getDecisionHistory` (paginated, filtered), `getDecisionDetail` (enriched), and `searchDecisions` |
| `src/pages/api/orgs/[orgId]/decisions/index.ts` | GET — list decisions with pagination, date range, team, and text search filters. Requires `evaluation.read` |
| `src/pages/api/orgs/[orgId]/decisions/[evaluationId].ts` | GET — decision detail with resolved model names, dataset name, user name, and timeline |
| `src/pages/app/decisions.astro` | Auth-protected page rendering `DecisionHistory` as Svelte island |
| `src/components/decisions/DecisionHistory.svelte` | Chronological log with filters (search, team, date range), pagination, click-to-expand |
| `src/components/decisions/DecisionDetailView.svelte` | Full decision context: all three recommendation tiers (selected highlighted), metadata, override reason, event timeline, evaluation context with model rankings |
| `src/layouts/AppLayout.astro` | Added "Decisions" nav item with clock icon |

**Key design decisions:**
- No new collection needed — decisions are evaluations where `recommendations.selectedTier` exists (an evaluation becomes a "decision" when someone selects a recommendation tier)
- Read-only — uses existing `evaluation.read` permission since decisions are historical records
- Search spans model name, provider name, preset name, and evaluation name via regex `$or` query
- Timeline is built from evaluation lifecycle timestamps (created → started → completed → recommendations generated → selection made)

