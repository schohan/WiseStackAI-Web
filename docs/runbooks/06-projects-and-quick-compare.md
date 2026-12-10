# Runbook: Projects and Quick Compare

## What and when

A member creates a project (one per application scenario), then runs a Quick Compare: one prompt sent to several models side by side. Quick Compare costs credits per model and is the usual way into a benchmark. Needs project and Quick Compare permissions in the org or team.

## Code path

1. Project: `apps/control-plane/src/pages/api/orgs/[orgId]/projects/index.ts` → `ProjectService` in `apps/control-plane/src/lib/modules/projects/project.service.ts`. `checkProjectLimit` reads the effective plan limits from `apps/control-plane/src/lib/features/billing/workflows/accounts/org-limits.ts`.
2. Quick Compare UI: `apps/control-plane/src/pages/app/projects/[projectId]/shortlist/new.astro`. The cost estimate comes from `apps/control-plane/src/pages/api/orgs/[orgId]/quick-compare/estimate.ts`.
3. Run: `apps/control-plane/src/pages/api/orgs/[orgId]/quick-compare/index.ts` (POST) → `QuickCompareService.createAndRun` in `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/quick-compare.service.ts`:
   - `assertEnabled` checks the feature flag
   - deducts the estimated credits (ledger reason `quick_compare`)
   - submits to the execution plane: `apps/execution-plane/app/api/quick_compare.py` (`POST /jobs/quick-compare`).
4. Results come back two ways:
   - Push: the execution plane calls `apps/control-plane/src/pages/api/internal/quick-compare/[jobId]/status.ts`, which runs `applyStatusCallback`. Open pages update through live updates.
   - Pull: `syncFromBackend` is the fallback.
5. A failed or cancelled run refunds its credits (`refundCreditsIfNeeded`).
6. Next: "Create benchmark" on the results page starts a benchmark from this prompt (see 08).

## Data

| Collection | Notes |
| --- | --- |
| `projects` | `ownerId`, `teamId`, `visibility` |
| `quickCompares` | `status`, `executionJobId`, `creditsCharged`, per-model responses |
| `creditUsageRecords` | `quick_compare` charge, and a refund if it failed |

## Settings

Quick Compare feature flag (Admin → Feature flags); `EXEC_FEATURE_OPENROUTER_QUICK_COMPARE=true` and `EXEC_INFERENCE_MODE=live` on the execution plane for real calls (`pnpm bg:py:live` sets both); `INTERNAL_SERVICE_TOKEN` for the callback.

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/quick-compare apps/control-plane/src/test/modules/billing/quick-compare-credits.test.ts apps/control-plane/src/test/modules/projects`.
- E2E: `pnpm test:e2e aiml-engineer.spec.ts`.
- Manual: in a project, New Quick Compare, prompt "What is the capital of Australia? Answer with the city name only.", add GPT-4o-mini, run it. Expect "Canberra" and the balance down by 1.

## Debug it

- `db.quickCompares.find({projectId: <id>}).sort({createdAt:-1}).limit(1)`: check `status`, `executionJobId` and the error.
- `curl -H "Authorization: Bearer $INTERNAL_SERVICE_TOKEN" localhost:8001/jobs/quick-compare/<executionJobId>` shows the execution plane's view.
- Stuck "running": check that callbacks reach the control plane (`EXECUTION_PLANE_URL` and the token). The maintenance job reconciles stale jobs (see 08).

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Organization has reached the project limit (N)…" | `maxProjects` from the plan or a billing override | Raise the plan or the override (see 09) |
| "Insufficient credits" | Balance below the estimate | Top up (see 09) |
| Every response is mock text | The execution plane runs in mock mode | Start it with `pnpm bg:py:live` |
| Stays "running" | Callback rejected, or the job was lost | Check the token; reconcile (see 08) |

## Undo

Archive or delete a Quick Compare from its "More actions" menu. Charges for completed runs aren't refunded.
