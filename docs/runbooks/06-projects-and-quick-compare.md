# Runbook: Projects and Quick Compare

## What and when

A member creates a project (one per application scenario), then runs a Quick Compare: one prompt sent to several models side by side. Quick Compare costs credits per model and is the usual way into a benchmark. Needs project and Quick Compare permissions in the org or team.

## Code path

1. Project: `src/pages/api/orgs/[orgId]/projects/index.ts` → `ProjectService` in `src/lib/modules/projects/project.service.ts`. `checkProjectLimit` reads the effective plan limits from `src/lib/features/billing/workflows/accounts/org-limits.ts`.
   - The Projects page (`/app/projects`) shows one card per project. The list API adds each owner's name. Quick Compare counts come in one request from `src/pages/api/orgs/[orgId]/quick-compare/summary.ts` (`QuickCompareService.summarizeByProjects`; empty when the feature is off). `src/lib/find/project-card.ts` builds each card from the same checklist as the project page, so their progress agrees.
2. Quick Compare UI: `src/pages/app/projects/[projectId]/shortlist/new.astro`. The cost estimate comes from `src/pages/api/orgs/[orgId]/quick-compare/estimate.ts`.
3. Run: `src/pages/api/orgs/[orgId]/quick-compare/index.ts` (POST) → `QuickCompareService.createAndRun` in `src/lib/features/quick-compare/workflows/quick-compare/quick-compare.service.ts`:
   - `assertEnabled` checks the feature flag
   - deducts the estimated credits (ledger reason `quick_compare`)
   - queues a `quick_compare` job in the `jobQueue` collection (`enqueueRun`).
4. A worker process (`ROLE=worker` or `ROLE=all`, see `src/runtime/main.ts`) claims the job and runs `src/lib/features/quick-compare/workflows/quick-compare/quick-compare-job.ts`:
   - calls each model through `src/lib/modules/model-run/model-run.ts` (4 at once, 3 tries on 429 or 5xx), with the mock caller or the live one (`src/lib/modules/inference/chat-completion.ts`);
   - writes progress and the result with `recordRunUpdate`. Open pages update through live updates.
   - A page read of a match that has gone quiet runs `reconcileWithJob`, which fails and refunds it if its job is gone.
5. A failed or cancelled run refunds its credits (`refundCreditsIfNeeded`). Quick Prompt (one model, from the model page) runs the same way as a `quick_prompt` job.
6. Next: "Create benchmark" on the results page starts a benchmark from this prompt (see 08).

## Data

| Collection | Notes |
| --- | --- |
| `projects` | `ownerId`, `teamId`, `visibility` |
| `quickCompares` | `status`, `executionJobId`, `creditsCharged`, per-model responses |
| `creditUsageRecords` | `quick_compare` charge, and a refund if it failed |
| `jobQueue` | `type: "quick_compare"`, `status`, `attempts`, `lastError`, `payload` (the run as queued). Finished jobs are deleted after 7 days |

## Settings

Quick Compare feature flag (Admin → Feature flags). `INFERENCE_MODE=live` for real calls (the default in production, or when `LLM_OVERRIDE_URL` is set; `mock` otherwise). `OPENROUTER_API_KEY`, `OPENROUTER_TIMEOUT_MS` (default 60000). In development, `LLM_OVERRIDE_URL` sends every call to a local OpenAI-compatible server. A worker must be running: `pnpm dev:worker`, or `ROLE=all`.

## Test it

- Unit: `npx vitest run src/test/modules/quick-compare src/test/modules/billing/quick-compare-credits.test.ts src/test/modules/projects`.
- E2E: `pnpm test:e2e aiml-engineer.spec.ts`.
- Manual: in a project, New Quick Compare, prompt "What is the capital of Australia? Answer with the city name only.", add GPT-4o-mini, run it. Expect "Canberra" and the balance down by 1.

## Debug it

- `db.quickCompares.find({projectId: <id>}).sort({createdAt:-1}).limit(1)`: check `status`, `executionJobId` and the error.
- `db.jobQueue.findOne({_id: ObjectId(<executionJobId>)})`: the job's `status`, `attempts`, `leaseOwner` and `lastError`. Admin → Ops shows the same.
- Stuck "queued": no worker is running. Start one (`pnpm dev:worker`, or `ROLE=worker` in production).
- The worker logs each job with its id. The maintenance job reconciles stale matches (see 08).

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Organization has reached the project limit (N)…" | `maxProjects` from the plan or a billing override | Raise the plan or the override (see 09) |
| "Insufficient credits" | Balance below the estimate | Top up (see 09) |
| Every response is mock text | `INFERENCE_MODE` is `mock` (the default outside production) | Set `INFERENCE_MODE=live` and restart the worker |
| Stays "queued" | No worker is running | Start one; the job runs when it does |
| Stays "running" | The worker died mid-run | Another worker takes the job when its lease expires (60 s); otherwise reconcile (see 08) |

## Undo

Archive or delete a Quick Compare from its "More actions" menu. Charges for completed runs aren't refunded.
