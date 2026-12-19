# Runbook: Projects and Quick Compare

## What and when

A member creates a project (one per application scenario), then compares models: one prompt sent to several models side by side. The UI calls a Quick Compare a **comparison** ("Compare models"), and the model a member picks from it a **model choice**; code, collections and the API keep the `quickCompare` names. It costs credits per model and is the usual way into a benchmark. Needs project and Quick Compare permissions in the org or team.

## Code path

1. Project: `src/pages/api/orgs/[orgId]/projects/index.ts` → `ProjectService` in `src/lib/modules/projects/project.service.ts`. `checkProjectLimit` reads the effective plan limits from `src/lib/features/billing/workflows/accounts/org-limits.ts`.
   - The Projects page (`/app/projects`, `src/components/find/ProjectListPanel.svelte`) opens with a **Needs you** panel when anything waits (changes requested, approvals, answer changes, failed benchmark runs, comparisons with no model chosen, new models found, benchmark drafts), each linking to the project tab where it is done. The same panel (`src/components/find/NeedsYouPanel.svelte`) opens the dashboard (`/app`, `src/components/app/DashboardView.svelte`), followed by the five most recently active projects, counts (projects, comparisons, watched model choices, organization members) and recent activity from `GET /api/orgs/<org>/dashboard` (completed benchmarks and drift alerts; a model choice watch's alert links to the project's Watches). An organization with no projects in the team sees "Create your first project" instead. Then the filter (All · Needs attention · Archived, `?filter=`), sort, search past 8 projects, and one card per project: status, the next step, "4 comparisons · 3 watched · 2 benchmarks" (zeros left out), the approved model, owner and last change.
   - The counts match the project tabs. They come in three requests for the whole page: comparisons from `src/pages/api/orgs/[orgId]/quick-compare/summary.ts` (`QuickCompareService.summarizeByProjects`; empty when the feature is off), model choice watches from `src/pages/api/orgs/[orgId]/prompt-watches/summary.ts` (empty when drift is off), and benchmarks from `GET benchmarks?projectIds=…&includeRuns=true` (each project's open benchmarks with their runs and its approvals without a benchmark, as its Benchmarks tab lists them; projects the caller can't open are skipped). `src/lib/find/project-card.ts` turns them into each card and the attention items. `src/lib/find/project-summaries.ts` loads all four (projects, then the three summaries) for the Projects page and the project switcher.
   - The project switcher (`src/components/find/ProjectSwitcher.svelte`, the chevron beside the project name in the breadcrumb) lists the current project first, then the rest by latest activity; archived ones only when current. Each row shows the same facts line as the cards and the most urgent thing waiting (hover for all). A row opens that project at the section you are on (`projectSectionHref` in `src/lib/find/routes.ts`): from Watches to its Watches, from a comparison or benchmark page to that list. Up/Down, Home and End move between the search box (past 8 projects) and the rows; Escape closes. On phones it spans the screen under the breadcrumb.
   - A project page has four tabs, simplest first (`src/lib/find/project-tabs.ts`, `src/components/find/ProjectTabs.svelte`): **Comparisons** (the project home, `/app/projects/<id>`), **Watches** (`/watches`), **Benchmarks** (advanced: `/benchmark`, which also shows the project's approvals and decision history, and `/datasets`) and **Settings** (`/settings`, Prompts at `/prompts`). No tab is locked behind another; a tab the viewer can't use shows the reason. Each tab shows a count from `src/lib/find/project-tab-counts.ts` (comparisons; watches on, or amber when some need a look; benchmarks needing attention).
   - The Comparisons and Benchmarks lists are compact rows (`ProjectWorkRows.svelte`, `ProjectWorkRow.svelte`): item, outcome (model choice or results), next step, updated, ⋯ menu. A comparison's next step comes from `comparisonNextStep` in `src/lib/find/project-tab-views.ts`: Running, Run failed, Choose a model, Awaiting approval, Changes requested, Approved, Watching or Model chosen; it reads the project's watches and no-benchmark approvals. The filter (All · Needs a choice · Awaiting approval · Watched) shows only filters that match something, and a search box appears past 8 comparisons. The chosen answer opens from the row's ⋯ menu (**View chosen answer**).
   - The Settings tab has two pages. **General** (`ProjectSettingsPage.svelte`) is one column of sections with an "On this page" index (`ui/SectionNav.svelte`; chips on phones): General (name, description), Compliance, Workload planning (when planning is on), Owner and team (`#owner`), and a Danger zone (archive or restore; delete asks for the typed name only after **Delete project…**). Each section's Save turns on only after a change, with Cancel. `#owner` and `#workload-planning` links land on their section. **Prompts** (`ProjectPromptsPage.svelte`) lists the project's prompts with the default first (its slots, a newer-version notice, the text behind a disclosure); **Make default** on any other row; search past 8 prompts.
   - Each project page checks the project on the server (`src/lib/find/project-page-guard.ts`) and answers 404 with "Project not found" when it is missing or hidden from the viewer.
   - Retired URLs redirect (301) with `legacyProjectStageHref` in `src/lib/find/routes.ts`: `/shortlist` → the project home, `/shortlist/<id>` → `/compare/<id>`, `/prompt` → `/prompts`, `/monitor` → `/watches`, `/decide` → `/benchmark`.
2. Compare models UI: one screen (`src/components/quick-compare/QuickCompareWizard.svelte`) with one Prompt card (text, **Use a saved prompt**, slots, optional attachments), then **Choose models**, which starts with the scenario because that narrows the list. `src/lib/find/quick-compare-scenarios.ts` lists the scenarios Quick Compare can't run (speech, video, reranking, embeddings; shown disabled as "can't be run yet") and the ones that need another kind of call (Image Generation is sent as `text-to-image`). It is separate from the catalog's `runsSupported`, which is about benchmark runs. A new comparison needs at least two models; the API and **Edit and rerun** accept one. Choosing a saved prompt records the version that was chosen. It opens at `src/pages/app/projects/[projectId]/compare/new.astro`, and on the project home itself while the project has no comparisons. Models are picked in `src/components/find/BenchmarkModelShortlistEditor.svelte`, also used by **Edit and rerun** and the benchmark wizard: search matches words in any order across name, creator and id, ignoring punctuation (`matchesModelSearch` in `src/lib/find/model-search.ts`); rows sort by largest context, lowest input price or name, and picking a model never moves a row (`sortModelRows`); prices are stored per 1K tokens and shown per 1M (`src/lib/find/model-pricing.ts`, also used by the registry). Results are at `compare/[matchId].astro`. The cost estimate comes from `src/pages/api/orgs/[orgId]/quick-compare/estimate.ts`.
   - Attachments: images or PDF pages (`src/components/quick-compare/AttachmentsInput.svelte`), uploaded one by one to the case-file API. Attaching any file shows only models that read images. The count and total size are limited by system configuration (see Settings); the browser checks them before uploading, and `resolveAttachments` in the service checks them again before charging.
   - Results page (`src/components/quick-compare/QuickCompareResults.svelte`, built from the `Comparison*` components beside it): a header with status and key facts, the prompt on a grey panel, then tabs **Review** (answers side by side with a pinned vote bar; keys A, B, T, P vote and N opens the next pair; or all answers as a grid), **Results** (the ranking, with Compare and Choose on each row) and **History** (earlier runs). The tab is in the URL (`#review`, `#results`, `#history`); without one the page opens on Results once every pair is rated or a model is chosen. Blind review hides Results, History and the Decision panel until names are revealed. Tab rules live in `src/lib/quick-compare-page.ts`. The **Decision** panel (model choice, approval, watches, reuse) sits on the right on screens 1280px and wider, and below the tabs otherwise.
   - Model choice: "Choose a model" in the Decision panel, or **Choose** on a ranking row, asks for a **name** (required, up to 80 characters) and an optional note. `POST quick-compare/<id>/winner` refuses a missing name (400). Choosing again keeps the earlier choice in `choiceHistory`. The project home shows each comparison's choice name and can filter to "With a model choice". Under the choice, the **Answer changes** switch turns on a drift watch that re-asks the chosen model this prompt on the drift schedule (see 13); the Watches tab lists these watches under "Model choices". The **New models** switch watches for new models (free): a matching model added to the registry raises an alert, and **Compare** opens `/compare/new?from=<comparison>&models=<chosen>,<new>`, where the composer copies that comparison's prompt, context, files and scenario and selects both models (the `prefill` prop of `QuickCompareWizard.svelte`). A draft saved earlier is only replaced after the member confirms.
3. Run: `src/pages/api/orgs/[orgId]/quick-compare/index.ts` (POST) → `QuickCompareService.createAndRun` in `src/lib/features/quick-compare/workflows/quick-compare/quick-compare.service.ts`:
   - `assertEnabled` checks the feature flag
   - deducts the estimated credits (ledger reason `quick_compare`)
   - queues a `quick_compare` job in the `jobQueue` collection (`enqueueRun`).
4. A worker process (`ROLE=worker` or `ROLE=all`, see `src/runtime/main.ts`) claims the job and runs `src/lib/features/quick-compare/workflows/quick-compare/quick-compare-job.ts`:
   - calls each model through `src/lib/modules/model-run/model-run.ts` (4 at once, 3 tries on 429 or 5xx), with the mock caller or the live one (`src/lib/modules/inference/chat-completion.ts`);
   - writes progress and the result with `recordRunUpdate`. Open pages update through live updates.
   - A page read of a match that has gone quiet runs `reconcileWithJob`, which fails and refunds it if its job is gone.
5. A failed or cancelled run refunds its credits (`refundCreditsIfNeeded`). Quick Prompt (one model, from the model page) runs the same way as a `quick_prompt` job.
6. Next, in the Decision panel on the results page (needs `benchmark.run` and benchmarks turned on):
   - **Benchmark this choice** starts a draft benchmark with this prompt and these models (`sourceMatchId`; see 08). Without a choice, "Create benchmark" under "Reuse this comparison" does the same.
   - **Approve this choice** (`src/components/find/ApproveChoice.svelte`) submits the chosen model for approval without a benchmark, with a written reason (at least 20 characters): `POST /api/orgs/<org>/projects/<project>/decision-without-benchmark`, which creates a `kind: "decision"` benchmark. A 409 `COST_GUARDRAIL_WARNING` asks for an override reason. Once submitted, the section shows whether it waits for approval, has changes requested or is approved; approvers review it on the Benchmarks page.

## Data

| Collection | Notes |
| --- | --- |
| `projects` | `ownerId`, `teamId`, `visibility` |
| `quickCompares` | `status`, `executionJobId`, `creditsCharged`, per-model responses; `attachments[]` (also on each of `runs[]`); `winnerInferenceId` with `choice {name, note, chosenBy, chosenAt}` and `choiceHistory[]`. Migration 045 turned the old single `attachment` into a list and named older winners after the comparison or its prompt |
| `creditUsageRecords` | `quick_compare` charge, and a refund if it failed |
| `jobQueue` | `type: "quick_compare"`, `status`, `attempts`, `lastError`, `payload` (the run as queued). Finished jobs are deleted after 7 days |

## Settings

Quick Compare feature flag (Admin → Feature flags). Attachment limits, per org, tier or globally (superadmin `PUT /api/admin/config/<key>`): `maxQuickCompareAttachments` (default 10 files) and `maxQuickCompareAttachmentsTotalMb` (default 100 MB in all). Each file must also fit `fileStorage.maxFileSizeBytes`. `INFERENCE_MODE=live` for real calls (the default in production, or when `LLM_OVERRIDE_URL` is set; `mock` otherwise). `OPENROUTER_API_KEY`, `OPENROUTER_TIMEOUT_MS` (default 60000). In development, `LLM_OVERRIDE_URL` sends every call to a local OpenAI-compatible server. A worker must be running: `pnpm dev:worker`, or `ROLE=all`.

## Test it

- Unit: `npx vitest run src/test/modules/quick-compare src/test/modules/billing/quick-compare-credits.test.ts src/test/modules/projects src/lib/quick-compare-rules.test.ts src/lib/db/migrations/045-quick-compare-attachments-and-choice.test.ts`.
- E2E: `pnpm test:e2e aiml-engineer.spec.ts`.
- Manual: in a project, Compare models, prompt "What is the capital of Australia? Answer with the city name only.", add GPT-4o-mini, run it. Expect "Canberra" and the balance down by 1.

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
| "Attach up to N files…" or "Attachments can add up to N MB…" | Past the system's attachment limits | Remove files, or raise `maxQuickCompareAttachments` / `maxQuickCompareAttachmentsTotalMb` for the org |
| "Name this choice…" | A model choice was saved without a name | Enter a name in the dialog |
| Stays "running" | The worker died mid-run | Another worker takes the job when its lease expires (60 s); otherwise reconcile (see 08) |

## Undo

Archive or delete a Quick Compare from its "More actions" menu. Charges for completed runs aren't refunded.
