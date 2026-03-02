# Phase 3 MVP features
_Exported on 2/23/2026 at 23:18:01 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (707-831) 

---

**Cursor**

This is a substantial module with backend and frontend work. Per your workflow rules, let me switch to plan mode first to lay out the approach before building.

Let me explore the codebase to understand existing patterns before creating the plan. I'll look at the context files and existing modules in parallel.

I now have a thorough understanding of the codebase patterns. Let me create the plan.

---

**User**

Implement the plan as specified, it is attached for your reference. Do NOT edit the plan file itself.

To-do's from the plan have already been created. Do not create them again. Mark them as in_progress as you work, starting with the first one. Don't stop until you have completed all the to-dos.

---

**Cursor**

Let me start implementing. I'll read the key reference files first, then build each file following the established patterns.

Now let me read the frontend reference files and the API route pattern.

Let me also read the audit helper and RecommendationView component for integration patterns.

Let me check the audit schema for available action types and the organization schema for the plan type.

Good, I have all the patterns. I need to add audit actions for the evaluation module first, then build each file. Let me also check if there are any existing evaluation-related files.

Clean slate. Let me first add the missing audit actions, then create the evaluation schema.

Now let me create the evaluation schema.

Now the service — the most complex file with mock evaluation logic.

Now the 4 API route files. I'll create them all in parallel.

Backend done. Now let me move to the frontend.

Now the three Svelte 5 components. Let me create EvaluationManager first.

Now the EvaluationSetup wizard — the most complex frontend component.

Now the EvaluationReport component — summary, per-model breakdown, per-sample details, and embedded RecommendationView.

All files created. Now let me verify — lint check all new files and run a type check.

Three lint warnings to fix. Let me address them.

**Fix 1**: EvaluationManager — nested button issue. The cancel button is inside the evaluation row button element.

**Fix 2**: EvaluationSetup — `teams` referenced in initial value. The `selectedTeamId` initialization references `teams` directly at the module level. I need to move this to a derived or handle it differently.

Now I need to set the team ID from the derived value when it's available. Let me add an effect for that.

Let me re-check lints on the fixed files.

Clean. Now let me run a TypeScript type check on the backend files to make sure everything compiles correctly.

All 7 type errors are pre-existing in `src/test/modules/audit/audit.test.ts` — none in my new files. Let me do one more thing: the plan calls for embedding `RecommendationView` in the report. Let me add that conditionally when the evaluation has a presetId.

Now add the `presetId` to the Evaluation interface and render RecommendationView at the bottom of the summary tab.

Now add the RecommendationView section at the bottom of the summary tab.

Clean. Let me do a final verification — confirm all files exist and review the key structural elements.

All 10 files are in place. Let me update the todo and write to the task tracker per the workspace rules.

Now let me update the task tracker per the workspace rules.

All tasks complete. Here's a summary of what was built:

**Backend (4 files)**
- `src/lib/modules/evaluations/evaluation.schema.ts` — Two collections, 5 status types, EvaluationDocument + EvaluationResultDocument interfaces, tier limits, 3 error classes, available metrics
- `src/lib/modules/evaluations/evaluation.repository.ts` — Full CRUD with org-scoping, bulk result insertion, paginated results, monthly count for tier enforcement
- `src/lib/modules/evaluations/evaluation.service.ts` — Create/run/cancel/list with mock evaluation engine (realistic random scores per metric/model/sample), composite ranking, audit logging, tier limit enforcement
- 4 API routes under `src/pages/api/orgs/[orgId]/evaluations/` — `index.ts` (list + create), `[evaluationId].ts` (detail + cancel), `[evaluationId]/run.ts` (trigger), `[evaluationId]/results.ts` (per-sample)

**Frontend (4 files)**
- `src/pages/app/evaluations.astro` — Auth-protected page with server-side role check
- `src/components/evaluations/EvaluationManager.svelte` — List view with status badges, cancel modal, navigation
- `src/components/evaluations/EvaluationSetup.svelte` — 4-step wizard (models → dataset → config → review & run)
- `src/components/evaluations/EvaluationReport.svelte` — 3-tab report (Summary rankings, Per-Model breakdown, Per-Sample details), embedded RecommendationView, CSV export

**Modified (1 file)**
- `src/lib/modules/audit/audit.schema.ts` — Added `evaluation.create` and `evaluation.cancel` actions

