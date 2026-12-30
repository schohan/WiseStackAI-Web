# Check Stripe payments with one command (2026-12-29, built, not yet run against the real sandbox)

Refunds, disputes and auto top-off had only been tested against stand-ins for Stripe, and checking them by hand takes many steps.

- [x] 1. `pnpm stripe:check` runs them with real sandbox payments through the app's own sign-in, worker, refund and webhook code, and prints PASS or FAIL for each.
- [x] 2. It uses a throwaway database and customer, and refuses a live key or production.
- [x] 3. Runbook 28, with the short list a person still checks by hand.
- [ ] 4. Run it against the real sandbox and fix what it finds.
- [ ] 5. Renewals, with a Stripe test clock.

---

# Model Comparison, clean-up: words, run names and failed answers (2026-12-29, built)

Three things in the plan that the six phases left behind.

- [x] 1. One set of words for decisions, on screens, in emails and in the decision brief: a model is chosen, submitted and approved, with or without a dataset test. "Picked", "proposed", "benchmark" and "monitoring baseline" are gone there. Older records show the new wording too; their stored name doesn't change (`src/lib/decision-name.ts`).
- [x] 2. A comparison's runs are "Prompt run 1" and a test's runs "Dataset test 1".
- [x] 3. "Failed answers" is a column in a test's results, off at first.
- [x] 4. Tests, help, runbook 08. Checked in the browser on desktop, and on a phone width in dark mode.

---

# Model Comparison, phase 6: a pass mark each team can set (2026-12-29, built)

Cost per passed case and low scores used a fixed 65% for everyone. How good is good enough depends on the work.

- [x] 1. An organization's pass mark in Settings → Governance, for organization admins. 65% until it is changed.
- [x] 2. A project follows it, or sets its own in its Settings: the owner, organization admins and admins of the project's team.
- [x] 3. Cost per passed case, low scores and the approval summary follow the mark that applies, and say which it is. Finished runs are read again with it; scores and approvals don't change.
- [x] 4. Tests, help, runbooks 06 and 08. Checked in the browser on desktop, and on a phone width in dark mode.

---

# Model Comparison, phase 5: must-haves, current model and evidence (2026-12-29, built)

An approver had to piece a decision together from several places, and nothing said how much evidence it rested on. Fifth of six phases.

- [x] 1. A must-haves line above the models: limits on average latency and cost per request. Suggestions stay under the cost limit, results mark what is over, and a filter shows only the models that meet them. Dataset tests start with the same limits.
- [x] 2. The model approved for the scenario is added to new comparisons as "Current model", and results say how the chosen or leading model compares with it on score, cost and speed.
- [x] 3. Evidence in words: "1 prompt, 3 votes" or "200 cases". Approvals without a dataset test, or on fewer than 20 cases, read as limited evidence.
- [x] 4. Cost per passed case in a run's results, with a Columns menu for run cost and extra scores.
- [x] 5. A waiting approval opens on one screen: must-haves, evidence, cost, risks, what it replaces, and the buttons. The same block is used without a dataset test.
- [x] 6. Tests, help, runbooks 06 and 08. Checked in the browser on desktop, and the approval on a phone width in dark mode.

---

# Model Comparison, phase 4: one results and decision view (2026-12-29, built)

Votes and dataset scores were on different pages, and a test's scores sat under its approval details. Fourth of five phases.

- [x] 1. The comparison's results table and cards show each model's dataset score beside its votes. Scores are only put together when dataset, version, prompt and measure are the same.
- [x] 2. A test's results page opens with the leading model, its evidence and the next step, then the scores. Approval, watch and record come after them.
- [x] 3. Models are chosen or submitted from their row in the table, which replaces the separate cards.
- [x] 4. A comparison shows the model approved, or waiting, from its dataset test, also when none was chosen on the comparison.
- [x] 5. The approval panel names the model being replaced instead of showing its id. A replaced approval no longer reads as approved.
- [x] 6. Tests, help, runbooks 06 and 08. Checked in the browser on desktop, and on a phone width in dark mode.

Next: 5. must-haves on cost and latency, current model, evidence labels, cost per passed case and a one-screen approval summary.

---

# Model Comparison, phase 3: one tab and one list (2026-12-29, built)

Comparisons and Benchmarks were two tabs with two lists, and a dataset test had two different setups. Third of five phases.

- [x] 1. The tabs are Model Comparison, Watches, Datasets and Settings.
- [x] 2. One list holds every comparison and dataset test, with a stage and a next step on each row. Tests started from a comparison share its row; older benchmarks have their own.
- [x] 3. Filters for what needs a choice, waits for approval, is watched or is a dataset test. One line on top when approvals wait. Approved models and decision history open on request.
- [x] 4. "Start with a dataset" is one form, shared with the comparison's Dataset test tab. The four-step wizard is removed. "Save for later" replaces the draft that was kept only in the browser.
- [x] 5. The old Benchmarks list and setup addresses redirect. A test's own page and results keep their address, so emails and notifications still open them.
- [x] 6. The screens say dataset test. API routes, permissions, tool names and stored data are unchanged.
- [x] 7. Tests, help, runbooks 06 and 08. Checked in the browser on desktop, and on a phone width in dark mode.

Next: 4. one results and decision view; 5. must-haves on cost and latency, current model and evidence labels.

---

# Model Comparison, phase 2: test finalists on a dataset (2026-12-29, built)

Testing a comparison's models on a dataset meant leaving for a four-step wizard, which took every model along. Second of five phases.

- [x] 1. Models can be kept as finalists in Results and Answers. They are saved on the comparison and survive a rerun.
- [x] 2. A Dataset test tab on the comparison: finalists ticked, one dataset, credits, Run. Only ticked models run.
- [x] 3. The comparison's saved prompt version goes with every case when it has a blank to fill. The page says what is sent.
- [x] 4. Defaults are said in words. Scores, judge, repeats, prompt and limits are under "Change scoring".
- [x] 5. Progress and each model's score show in the tab, with a link to the full results.
- [x] 6. The wizard and the tab share one settings component (`BenchmarkRunSettings.svelte`) and the same checks.
- [x] 7. Tests, help, runbooks 06 and 08. Checked in the browser on desktop, and on a phone width in dark mode.

Next: 3. one tab and list, which retires the wizard; 4. one results and decision view; 5. must-haves on cost and latency, current model and evidence labels.

---

# Remove compliance options from projects and model filters (2026-12-29, built)

A project could require HIPAA, GDPR, SOC 2 or a data region, and models were hidden by it. A model isn't compliant by itself: that depends on the host, the contract and how data is handled. No model in the development catalog had any of these values either, so ticking a box hid every model.

- [x] 1. Removed the project's Compliance section, the picker and registry filters, and the badges.
- [x] 2. Removed the organization's compliance policies and posture in Settings → Governance, with their permissions, flags and routes.
- [x] 3. Removed what depended on them: the compliance report type, the drift "terms" alert, the comparison dimension and the admin compliance editor.
- [x] 4. Settings → Model access (creators and hosts) stays, and is now the only hard model filter.
- [x] 5. Tests, help, docs, runbooks 06, 10 and 13, and the public site's claims.

Stored policies, project values and catalog fields were left in the database; nothing reads them. Old compliance reports still download, and old policy actions still show in the audit log.

Next, if wanted: a "Data handling" setting per host, for what can be checked (such as zero data retention).

---

# Table first, and optional approvals (2026-12-29, built)

Comparison results opened as cards for a few models, and every member's model choice waited for an approver.

- [x] 1. Results open as a table. The viewer's switch to cards is remembered.
- [x] 2. Members finalize their own choice by default, with a written reason, logged as self-approved.
- [x] 3. Organization admins choose in Settings → Governance whether an approver must approve instead. Organizations that saved approval settings before keep what they saved.
- [x] 4. The same rule covers picks from benchmark results.
- [x] 5. Tests, help, runbooks 06 and 08. Checked in the browser as a member and an admin.

---

# Model Comparison, phase 1: a lighter first screen (2026-12-29, built)

Starting a comparison showed every option and the whole catalog at once, and results couldn't be sorted. First of five phases that merge comparisons and benchmarks into one "Model Comparison".

- [x] 1. Three suggested models, each with a reason, are selected to start with. A prompt and Run are enough.
- [x] 2. The catalog and collections open in a panel from "Change models".
- [x] 3. Saved prompt, files, scenario, context and name are under "Add details", which says what it holds while closed.
- [x] 4. The outcome card shows only steps that were taken. The others are links.
- [x] 5. Results switch between cards and a table that sorts by any column, with a CSV download.
- [x] 6. Tests, runbook 06, help. Checked in the browser on desktop, and on a phone width in dark mode.

Next: 2. test finalists on a dataset from the comparison page; 3. one tab and list; 4. one results and decision view; 5. must-haves, current model and evidence labels.

---

# Type check Svelte components in CI (2026-12-28)

`astro check` skips code inside `.svelte` files, so a removed variable that was still used reached a commit.

- [x] 1. `pnpm check:svelte` runs `svelte-check`, in CI too. `pnpm check` runs it after `astro check`.
- [x] 2. Its 33 errors are fixed. Two were bugs: a new refresh job had no weekday selected, and the tenant page failed when operational settings were missing.
- [ ] 3. Its 37 warnings (accessibility, first value of a prop) are not checked.
- [x] 4. Deleted `_tenant-detail-template.svelte`, which was unused and didn't parse.

---

# Monthly credit limits, and members asking for more (2026-12-28)

One person or project could use the whole organization's credits, and a member who ran out had no way to ask for more.

- [x] 1. Organization admins set monthly limits by role, project and person in Settings → Credit limits. Without any, nothing changes.
- [x] 2. Every charge checks them, scheduled work and API keys too, and charges at the same moment can't pass a limit together.
- [x] 3. A charge and its ledger row are saved together.
- [x] 4. Pages that spend show what the person can still use. Members are told at 80% and when a run is stopped, admins about projects.
- [x] 5. Members ask for more in one step, and an admin approves for the month.
- [x] 6. Checked in the browser with an admin and a member, on desktop, phone and in dark mode.

---

# Live credit balances and low-credit alerts (2026-12-28, built)

An open tab kept the balance it loaded with, most members never saw it, and nobody was told as credits ran low.

- [x] 1. Every member sees the balance in the account menu. Prices, purchases and history still need `billing.view`.
- [x] 2. The balance updates by itself: every minute in a visible tab, on returning to the tab, and when paid work starts or ends.
- [x] 3. A header badge when credits are low or used up.
- [x] 4. Billing admins are told at 25% and 10%, once a day at most for each level, unless auto top-off will handle it.
- [x] 5. Billing admins are told when auto top-off adds credits.
- [x] 6. Tests, billing and webhook docs, runbook 09, help.

Not built: spending limits per member or project, and members asking for credits.

---

# Top off credits when a member signs in (2026-12-28, built)

Auto top-off ran only after a paid run. An organization already at or below its threshold stayed there.

- [x] 1. Signing in checks the member's organizations and starts a top-off for each that has it on and is low. It never delays or blocks the sign-in if billing fails.
- [x] 2. Many people signing in at once buy one pack: one job per organization, and the worker reads the balance again.
- [x] 3. An earlier charge whose outcome wasn't saved is settled with Stripe before charging again. Simulated top-offs add credits only while the balance is low.
- [x] 4. Tests, billing doc, runbook 09, help.
- [x] 5. A refund pauses auto top-off, so the next sign-in doesn't charge the customer again. The refund dialog says so.
- [x] 6. Found in the sandbox: Stripe refuses automatic charges to cards issued in India, and the app kept retrying without saying so. It now pauses and gives the reason on Billing, for these cards and for any other charge Stripe won't accept.

---

# Superadmins adjust a tenant's credits (2026-12-28, built)

Superadmins could only add credits. Undoing a wrong grant took a hand-made database edit.

- [x] 1. Add, subtract or set a balance, with a required reason. Balance, ledger, purchase history and audit entry are saved together or not at all.
- [x] 2. Corrections don't count as spend, and never charge a customer's card by themselves.
- [x] 3. **Adjust credits** dialog on the tenant's Billing tab, showing the result before saving.
- [x] 4. Purchase history and the audit page show the change.
- [x] 5. Tests, runbook 09, billing and admin docs, admin help.
- [x] 6. Combined with Stripe refunds: a balance that a refund left below zero can be raised, but not lowered further.

---

# Stripe payments, step 1: make payments safe (2026-12-28, built, not yet tried against Stripe)

Checkout, plan change and webhook code existed, but nobody had paid through it. Reading it showed credits could be claimed, doubled or missed.

- [x] 1. Checkout takes a pack or plan name only; price and credits come from the server. No second subscription.
- [x] 2. Credits are added once per payment, and only when it is paid.
- [x] 3. Renewals add credits, and the renewal date is saved. Both read fields Stripe removed in March 2025.
- [x] 4. An upgrade charges the full new price now and restarts the month, so money matches credits.
- [x] 5. Events can arrive twice, late or in any order. Each is logged in `stripeEvents`.
- [x] 6. Tests in Stripe's current format, including renewals. Billing feature doc and runbook 09.
- [ ] 7. Repeat the main cases against a Stripe sandbox, with a test clock for renewals.

Next, each on its own:

- [x] Step 2. One catalog of plans and packs (1 credit = 1¢), and `pnpm stripe:sync` to create them in Stripe. `STRIPE_PRICE_*` settings, the drift add-on and the old Business price are gone. Not yet run against a sandbox.
- [x] Step 3. Packs, plans, moving down a plan, cancelling and purchase history on the billing page. Simulated payments switch off when a Stripe key is set. Clicked through with a stand-in for Stripe, not yet in a sandbox.
- [x] Step 4. Auto top-off charges the saved card: agreement, monthly limit, one charge at a time, pause and email when a payment fails. Clicked through with a stand-in for Stripe, not yet in a sandbox.
- [x] Found in the first sandbox purchase: with no webhook (`stripe listen` wasn't running) paid credits never arrived. The billing page now asks Stripe itself, and the log says when webhooks are missing or refused.
- [x] Step 5. Refunds (admin page or Stripe) and disputes take back credits, and return them when a refund fails or a dispute is won. Not yet in a sandbox.
- [x] Step 6. Ready to go live: key checks at startup, `BILLING_CHECKOUT_ENABLED`, pricing and terms pages, steps in runbook 09.
- [ ] Try everything in the sandbox, decide on sales tax, have the terms reviewed (governing law is still a placeholder), then go live with runbook 09.

---

# Portable project playbook for other projects (2026-12-23, built)

- [x] 1. `docs/project-playbook.md`: stack-neutral rules for an LLM, covering structure, shared UI, backend, settings, testing, deployment, operations, a maturity checklist, templates and prompts.
- [x] 2. A row in `docs/README.md`.
- [x] 3. Checked: doc path test, section links, tables, no product names.
- [ ] 4. Try it on a real second project and fix what is unclear.

Also fixed: `Dockerfile` built on Node 22 while `.nvmrc` says 24. Both are 24 now.

---

# Finer run limits: from every 15 minutes (2026-12-22, built)

- [x] 1. Limits and schedules offer every 15 or 30 minutes, 1, 2, 4, 8 or 12 hours, then every day, week or 30 days. "Every 6 hours" is gone; nothing had used it.
- [x] 2. Org admins and members are offered the finer choices as soon as the superadmin's limit allows them. The defaults stay daily for watches and weekly for benchmarks.

---

# Choose how often watches and benchmarks run, within limits (2026-12-22, built)

Watches all followed one organization schedule, and benchmarks couldn't repeat at all.

- [x] 1. People who run comparisons turn on a watch and choose how often its answer check runs. Before, only org admins could.
- [x] 2. A benchmark can repeat on its own, from a Schedule panel on its page.
- [x] 3. Org admins set the fastest allowed for each (Settings → Governance); superadmins set the platform's (Admin → Run limits), which an org can't loosen.
- [x] 4. The strictest limit applies on every save and every scheduler pass, so tightening one also slows schedules saved earlier. Nobody's choice is rewritten.
- [x] 5. Pickers list only allowed choices, say whose limit it is, and show the credits a month.
- [x] 6. Tests for both limit levels, roles, the due checks and overlapping passes. Help, runbooks 05, 08, 10, 11 and 13.

---

# Help on every screen (2026-12-22, built)

Few screens explained themselves, each in its own way: a popover, a folded paragraph, a box that expanded, a side panel.

- [x] 1. One help icon in the top bar, on every screen with something to explain. It opens a panel from the right: what the screen is for, what to enter, how to read the values.
- [x] 2. Help written from each screen's own code, so limits and defaults are the real ones.
- [x] 3. Help for part of a screen uses the same icon and panel: adding a dataset, a benchmark's run settings.
- [x] 4. Older help (billing, datasets, model scoring, watches, prompts, benchmark results) moved into the panel and removed from the pages.
- [x] 5. A test fails when a new page has no help and isn't listed as needing none.

---

# Logs page: values that match their labels (2026-12-22, built)

A rerun's panel said it started when the comparison's first run did.

- [x] 1. Only the queue's and worker's own lines tie a job to a request, so an older run's lines, or a request that cancels the job, stay out. Same for `trace`.
- [x] 2. A request starts when it arrived, not when its first line was written.
- [x] 3. A job whose request came before the chosen time is no longer listed as a request of its own.
- [x] 4. No more "1 min 60 s"; the chart's day bars show the hour they start.
- [x] 5. Start, time taken, status, organization, user, jobs and result compared with the raw lines of 1,537 requests.
- [x] 6. Job lines (queued, started, completed, failed) name the comparison, benchmark, dataset, check or prompt run they are for.
- [x] 7. Timeline, All lines and `trace` go by when each call began, not when its line was written.

---

# One job ID per request in the logs (2026-12-22, built)

Quick Compare, dataset generation and drift check lines gave their own record's ID as `jobId`, so one request's timeline showed two.

- [x] 1. `jobId` is only ever the queue job. Records use `comparisonId`, `synthesisJobId` and `checkId`; a comparison's run is in `runId`.
- [x] 2. Workflow loggers no longer accept a `jobId`.
- [x] 3. The logs page no longer shows a `runId` as a job ID.
- [x] 4. Tests on the written lines, runbook 16.

---

# Database down: a plain page instead of a system error (2026-12-22, built)

The home page's navbar and the app pages asked for the session with no database check. The failure came 10 to 20 seconds later, sometimes halfway through a page, where Astro shows its own error screen (in production, a cut-off page). API calls waited without an answer.

- [x] 1. Pages and APIs that need the database learn within 3 seconds that it is down and answer 503: the page "We'll be right back", or `DB_UNAVAILABLE`. Public pages load as if signed out.
- [x] 2. Pages render in full before they are sent, so any failure gets an error page.
- [x] 3. Closed "Error details" panel on the 500 and 503 pages, in dev and test only, with URL passwords removed.
- [x] 4. A request tries to reconnect at once, and those tries no longer use up the 60 background retries.
- [x] 5. Tests; checked with MongoDB stopped and started again, and in a production build with `ENVIRONMENT` set to production and to test.

---

# Deployment index: which script and guide to use when (2026-12-22, built)

- [x] 1. "Start here" at the top of `deploy/README.md`: setting up, running an environment, and `server/` against `vps/`.
- [x] 2. Root README, runbooks README and VPS playbook point to it.
- [x] 3. VPS playbook corrected: MongoDB must be a replica set, `setup.sh` doesn't support in-stack storage, `ops restore` takes no rename options.
- [x] 4. `setup.sh` rebuilds a live commit when the site's address changed: the image is labelled with the address it was built for. Tested with a stand-in Docker; the label itself needs a real image build.

---

# Docs and public pages: catch up with December's changes (2026-12-21, built)

- [x] 1. Home, features, pricing and changelog: estimates from real usage, cost limits, model watches, comparison outcome. Removed the "shared models across workspaces" claim.
- [x] 2. Feature docs, product docs, module docs and the README.

---

# Planning estimate: measured tokens, a range, and labels (2026-12-21, built)

- [x] 1. Suggest token counts from the project's live benchmark runs, or its live comparisons.
- [x] 2. Optional low and high request volume; Planning shows the cost as a range.
- [x] 3. Each number is labelled: starting number, estimate or measured.
- [x] 4. Ask for the estimate when someone sets a cost limit, submits a model for approval or turns on a watch. The limit is checked against the plan as it is now, not the one the run used.
- [x] 5. Accept real usage: totals typed in, or a provider's usage CSV, read in the browser and checked before use. Not yet tried with a real export file.

---

# Planning page: fix the misleading figures (2026-12-21, built)

- [x] 1. Cheaper alternatives work for General projects, search the whole registry, and need an equal or higher published score.
- [x] 2. Sample runs no longer count as measured benchmark cost.
- [x] 3. Plans still on the form's starting numbers are labelled.
- [x] 4. Every scenario's current approval counts, with the volume split between them.
- [x] 5. "Preferred strategy" and "Overlap signals" removed.

---

# Comparison results page: outcome first (2026-12-21, built)

Reviewed `/app/projects/<id>/compare/<id>`. The page said which model was chosen three times and hid the watch results at the bottom of the sidebar.

**Plan**
- [x] 1. Approval status: count only the model chosen now, include approvals made through a benchmark, and ignore withdrawn and rejected proposals. Same rule on the Comparisons list.
- [x] 2. Outcome card above the tabs: choice, benchmark, approval, watches, one main button. The sidebar is gone.
- [x] 3. Watch tab with the full-width answer difference; a late schedule shows as late, not "No change".
- [x] 4. Results as cards for up to 4 models, with cost per 1,000 runs; a table for more. "Leading" needs 3 votes.
- [x] 5. Blind review covers the names without moving the page.
- [x] 6. Save as test case and add to collection moved to the ⋯ menu.
- [x] 7. Runbooks 06 and 13, tests.

---

# Staging, step by step: green CI first, then one real server (2026-12-19, proposed)

Reviewed `deploy/`, the Dockerfile, CI, the runbooks and the open deployment items below. Ran the whole stack in an isolated copy on this laptop (own project, image and volumes; mock models; MongoDB and storage in containers).

**Findings**
1. CI has failed on every push since December 15. Two of its four jobs were broken, both in deployment: the script check (a false alarm about an unused variable) and the Docker stack test (new stacks use the machine's own MongoDB since then, and a GitHub runner has none). The type check, build, unit tests and browser smoke passed.
2. The deployment code is mostly done. The open items from December 11 were built but never ticked. What is missing is proof on a real server.
3. Rehearsed and working: first setup, a second setup run, two web and two workers, a Quick Compare and an invite sign-up through the gateway, the same again with one web and one worker killed, a maintenance pass, and a backup and restore. For the restore, 32 documents and an uploaded file were deleted and a user was changed; all 52 collections compared came back identical (short-lived ones such as sessions, leases and queued jobs were left out), and so did the file.
4. Not rehearsed here: `provision`, `release` and `rollback` (they need a server), HTTPS, Atlas, a real S3 bucket, real email, and live models.

**Plan**
- [x] 1. Fix the two CI jobs. Both pass locally.
- [ ] 2. Push, and confirm all four CI jobs pass on GitHub.
- [x] 3a. Host chosen (2026-12-19): the home server `ubuntu-server` for staging, MongoDB in Docker, files on Tigris, logs and alerts in Grafana Cloud. An older staging from December 7 runs there and must be retired first (runbook 21, step 2).
- [x] 3b. Playbook written: `docs/runbooks/21-set-up-a-server.md` and `docs/runbooks/22-monitoring-and-alerts.md`, with the scripts they need (monitor container, alerts, off-site backups, nightly schedule, bucket and Grafana checks). Rehearsed on a laptop against a local Grafana, Loki, Prometheus and S3 store; five of the nine alerts were made to fire, and the same nine went quiet after recovery.
- [ ] 3c. Create the Tigris buckets and keys and the Grafana Cloud account (you).
- [x] 4a. Old staging retired on the server (2026-12-21, by you). The first playbook's step 4 (pushing the code from the laptop) didn't work.
- [x] 4b. The steps are now one script, `deploy/server/setup.sh`, with one settings file; the server fetches the code with a read-only deploy key. Tested on a throwaway Ubuntu 24.04 machine.
- [ ] 4c. Run it on the server (runbook 21, steps 3 to 5). Secrets are typed on the server, never in chat or git.
- [ ] 5. `deploy/ops check staging`, then the first `deploy/ops release staging <commit>`, in mock mode. Run the release twice.
- [ ] 6. Rehearse on the server: backup, restore, rollback, stopping a worker, and MongoDB being unreachable.
- [ ] 7. Switch to live models with a small spending limit on the key, then work through `docs/release/staging-acceptance.md`.
- [ ] 8. Turn on nightly and off-site backups and load the alerts on the server; see one alert arrive by email (runbook 21, steps 8 and 9).
- [ ] 9. Update `docs/production-readiness.md` and the runbooks with what was learned.

**Needed from you (step 3c)**
- Two private Tigris buckets (uploads, backups), each with its own key.
- A Grafana Cloud account and a write-only token.
- A yes to deleting the old staging's data once it is backed up.
- Later: an OpenRouter key with credit and a spending limit, and a Resend key for email.

---

# Benchmark setup, Run step: an honest price, a sensible judge, settings that work (2026-12-19, built)

Reviewed the Run step of `/app/projects/<id>/benchmark/new` (`BenchmarkCreationWizard.svelte`, `BenchmarkMetricsChecklist.svelte`, `BenchmarkPromptPicker.svelte`, `BenchmarkRunConfig.svelte`), and what the server does with each setting. Used at 1280px light and 375px dark on a new "Content Writing" benchmark. The dataset and every save were stood in for, and the submit was answered with "Insufficient credits". No run was started.

**Findings**
1. Two judge scores are missing from the price. "Criteria met" and "Citation accuracy" call the judge on every answer, but neither the estimate nor the charge counts it (checked by running the pricing code): 2 models × 40 cases is 80 credits with Criteria met, 120 with Answer relevancy. The list of judge scores in `credit-costs.ts` is separate from the one the run uses.
2. The judge is picked by alphabet (seen). Out of 612 models it chose "AionLabs: Aion 3.5", because that sorts first. The person isn't told, and the judge decides the ranking.
3. The judge is one plain list of 612 models with no search or prices (seen). Its help says it "scores faithfulness and factual correctness", also when neither is chosen.
4. Several Advanced settings do nothing (from the code). Seed, Timeout, and every provider parameter except `max_tokens` and temperature are saved but never reach the model. Concurrency is capped at 8, while its help says to raise it up to 100.
5. Broken settings are sent anyway (seen). With half-written JSON, the error shows but Submit works and drops the parameters without a word. Temperature 9 and concurrency 50 were submitted as typed.
6. Scores are offered that the server then refuses (from the code). Criteria met needs criteria and Field accuracy needs fields on the dataset. The person finds out only after Submit.
7. Errors show at the top of the page, out of sight (seen): "Insufficient credits" was 1,123px above the window after pressing Submit at the bottom. Focus doesn't move.
8. A bad limit isn't marked (seen). "2s" in Max average latency says nothing until Submit, and then only in that message at the top.
9. The balance isn't shown (seen). Whether it covers the run is known only after Submit, though the server has a balance endpoint.
10. Scores are ten names without an explanation (seen): "Reference overlap" beside "Reference completeness" and "Abstention". Each has a written description that isn't used here. Nothing says which ones use a judge and cost more.
11. Nothing says what decides the ranking (from the code). Some scores never count towards it. With only Answer relevancy or Expected label chosen, every model ties on quality and the cheapest ranks first.
12. Full run is the default and shows no price beside Quick check (seen), so the saving isn't visible. "Costs about 3×" on Consistency isn't a figure either.
13. "Limits" appears twice with different meanings (seen): what to recommend, and under Advanced, what stops an answer. "Max cost (USD)" reads as a cap for the run, and the summary says "cap $5", but it applies to each answer.
14. The order puts name and description first (seen), then prompt, scores, judge, size, profile, limits and Advanced in one panel. On a phone the page is 3,789px with Advanced open, and the summary comes last.
15. A quick check is refused for problems in cases it won't run (from the code): the prompt, fields, criteria and files of the whole dataset are checked first.
16. The prompt's blanks are checked against the first 100 cases only (from the code), and a prompt that failed to load can still be submitted.
17. Submitting shows two spinners and a message under the panel (from the code), and "Submit benchmark" doesn't say it spends credits.
18. The step has its own look (seen): hand-made choice cards, `form-input` on selects, amber text instead of notices, mixed legend styles.

**Plan**
- [x] 1. One list of judge scores for both the price and the run, so Criteria met and Citation accuracy are priced like the others. A test fails if they ever differ.
- [x] 2. Choose the judge on purpose: the last one used in this project, else a short list of strong general models kept in code, never a model being compared. If none is available, ask. Say why it was picked.
- [x] 3. A searchable judge picker with prices, suggested ones first, and help that names the scores it will give.
- [x] 4. Make Seed, Timeout and provider parameters reach the model call, or remove them. Seed and Timeout: send them. Other provider parameters: keep only `max_tokens`, as its own "Longest answer" field. Concurrency: 1 to 8.
- [x] 5. Check every field as it is typed, with the reason beside it. Submit waits for them, and the server refuses out-of-range values too.
- [x] 6. Offer Criteria met and the field scores only when the dataset has criteria or fields. Otherwise show them greyed with the reason.
- [x] 7. Show errors next to Submit, where the person is. Go to the field when one is at fault.
- [x] 8. Show the balance with the estimate. When it doesn't cover the run, say so before Submit, with "Add credits" for those who can.
- [x] 9. List scores in two groups, "Suggested for this dataset" and "More", each with its description, and mark the ones that use a judge.
- [x] 10. Say which score ranks the models, and warn when none of those chosen can.
- [x] 11. Put the credits on each choice: Quick check, Full run, Balanced, Consistency.
- [x] 12. Rename: "Only recommend models under" for the first Limits, "Stop an answer after" for the second, with "per answer" on cost and tokens.
- [x] 13. Order by what matters: scores and judge, size and answers per case, prompt, recommendation limits, Advanced, then name and description. On a phone the summary comes first, folded.
- [x] 14. Check only the cases that will run.
- [x] 15. Check the prompt against every case that will run, and block Submit while it can't be read.
- [x] 16. One button, "Run benchmark · 80 credits", with one busy state.
- [x] 17. Shared styles: one choice-card component (listed in the coding standards), `form-select`, notices and section titles. The task type picker uses it too.
- [x] 18. Tests for pricing, judge choice, settings and checks; scoring doc and runbook 08 updated; keyboard, phone and dark mode; then the full checks and the browser check.

**Decided:** Criteria met and Citation accuracy are charged like the other judge scores, 0.5 credits per answer (80 to 120 in the example), re-runs included.

**Not planned:** pricing by which judge is chosen. Every judge costs the same 0.5 today; changing that is a billing decision of its own.

**Review**
- Price and run now share one list of judge scores (`runtime/metric-ids.ts`), with a test that compares it to the schema's.
- `run-controls.ts` holds the limits for every setting. The form checks them as they are typed, and the server refuses a run outside them before any charge. A saved "cases at once" above 8 still runs, at 8.
- Seed and timeout reach the model call (Anthropic takes no seed). Longest answer no longer cuts the judge's replies short, which it did before.
- Step 2 differs a little from the plan: the project's last judge is kept only when it is on the suggested list. This project's last judge was "Aion 3.5", picked by alphabet, and would have come straight back.
- `dataset-run-facts.ts` works out what a run can score and fill, for all cases and for the first 20. The Run step uses it, and the server now checks only the cases it will send.
- Also fixed: a saved draft forgot "Quick check", so reloading turned it into a full run.
- The browser check caught one bug the tests missed: the judge list was empty, because the filter looked for "text" and the catalog says "Text-to-text". The test now uses the catalog's words.
- Phone, dataset of 40 cases, Advanced closed: 2,996px. It was 3,789px with Advanced open, so the two aren't a like-for-like comparison; with Advanced open it is 3,683px.
- Not tried: a real save or a paid run from the new step, and the seed and timeout against a live provider (covered by tests with a stand-in). A worker running on its own needs a restart to pick up the runtime changes.


---

# Benchmark setup, Dataset step: the right dataset, scored the right way (2026-12-19, built)

Reviewed the Dataset step of `/app/projects/<id>/benchmark/new` (`BenchmarkDatasetPicker.svelte`, its selection and loading code in `BenchmarkCreationWizard.svelte`, and the fit rules in `scenario-fit.ts`). Used at 1280px light and 375px dark on a new "Legal Document Summarization" benchmark. The dataset list and every save were stood in for. The panel for a prompt from a comparison was read in the code only.

**Findings**
1. Changing the dataset keeps the old one's scores (seen). With a summaries dataset, the Run step chose Factual correctness. After going back and choosing a receipts dataset (extract fields), Factual correctness stayed, and the field scores it suggests weren't chosen. The run can be submitted like that.
2. 12 of the 25 scenarios that can run have no dataset type that fits (checked by running the rules). "Legal Document Summarization" lists a "Summarize" dataset under "Other datasets", says "No datasets fit this scenario yet" (seen), and the Run step then warns that it isn't the right kind (seen). Only the scenario's own template fits. Also affected: Financial Report Summarization, Topic Classification, Named Entity Recognition, Structured Data Extraction, Meeting Action Extraction, Code, SQL, Content Writing, Translation, Cost Optimization and Drift Detection.
3. When the list can't be loaded, the step says "No datasets yet. Use Add dataset to get started" under an error with no way to retry (seen).
4. "generate cases" is offered for every scenario without a fit (seen), but generating always makes a Document Q&A dataset (from the code). It fits only the three scenarios about documents, so the new dataset lands under "Other datasets".
5. What is wrong with a dataset shows only after leaving the step (seen). "Not the right kind", "not reviewed" and "Mark dataset reviewed" are on Run; so is "sends images these models can't read" (from the code). Choosing the receipts dataset says nothing here.
6. A dataset with 1 case is chosen without a word (seen: "1 cases · ~3 credits"), though one case can't rank models.
7. The estimate grows on the next step (seen): 80 credits here, 120 on Run, because the scores aren't known yet. The sidebar also lists the scenario's suggested scores, which Run then replaces.
8. Version and "Preview records" sit under the whole list (seen): 1,151px down on a 900px window, the preview at 1,228px. Nothing near the chosen row points there.
9. A search hides the chosen dataset, while its version and preview stay (seen). "No datasets match your search" has no "Show all".
10. The same help is shown twice (seen): "What a good dataset looks like" repeats the sidebar's text. The step's description names "Upload and Generate", which are now inside Add dataset.
11. On a phone the first dataset is 1,037px down, after the title, buttons, generation box, help and search (seen). The search shows even with one dataset, unlike the records and project lists, which wait until there are enough.
12. "In progress" never changes by itself (from the code). Generation started here shows its state from when the page loaded, until the panel is opened and closed.
13. "A few more cases are drafted for you" is out of date (from the code): drafting now starts only when asked. A leftover from the last change.
14. Warnings can belong to the previous dataset (from the code). If the new one's records don't load, the old warnings, "reviewed" state and prompt check stay. A slow reply for the first dataset can also land after the second one's.
15. People who can't add datasets see an empty list and no word on who can (from the code).
16. Rows are separate toggle buttons, not one group of choices, so a screen reader isn't told it is one choice of many (from the code). The list uses fixed greys, and the version select the wrong field style.
17. "Records", "cases" and "examples" are used for the same thing across the list, the footer and the results page (seen).

**Plan**
- [x] 1. Choosing another dataset or version picks its suggested scores again. Scores the person changed by hand are kept only where they work for the new dataset, and the Run step says which were dropped.
- [x] 2. Name the dataset types each of the 12 scenarios takes (`datasetTaskTypes` in the catalog), e.g. summarization for the summaries, classification for Topic Classification, extraction for entities and structured data. Cost Optimization and Drift Detection take any. A test fails when a runnable scenario names none.
- [x] 3. Load failure shows the reason and Retry in place of the list, never "No datasets yet".
- [x] 4. Offer "generate cases" only where Document Q&A fits. Elsewhere offer the template and Upload.
- [x] 5. Show what matters about the chosen dataset on this step: wrong kind, images its models can't read (with Remove), not reviewed (with Mark reviewed), personal data. Run keeps only what still blocks it.
- [x] 6. Say so when there are fewer than 10 cases: "Results from 1 case can't tell models apart." It doesn't block.
- [x] 7. Load the suggested scores as soon as a dataset is chosen, so the estimate and the sidebar are the same on both steps.
- [x] 8. Open version and Preview in the chosen row itself. Preview opens in the same record panel as the dataset page.
- [x] 9. Keep the chosen dataset listed while searching, and add "Show all".
- [x] 10. One help text (the sidebar's; above the list on a phone), a shorter step description, and search only for long lists, so datasets start in the first phone screen.
- [x] 11. Update generation while it runs, and say when it is ready to check.
- [x] 12. Correct the "drafted for you" text.
- [x] 13. Clear warnings when the dataset changes, ignore late replies, and say when its records can't be checked.
- [x] 14. Say who can add datasets when the person can't.
- [x] 15. Make the list a radio group with arrow keys, with shared styles, and use "cases" throughout benchmark setup.
- [x] 16. Check keyboard, phone and dark mode. Tests for score changes, fit and loading; runbooks 07 and 08 updated; then the full checks and the browser check.

**Decided:** step 1 replaces scores when the dataset changes, because scores that don't suit the dataset still cost credits.

**Not planned:** blocking a run whose dataset doesn't fit the scenario. People may have a good reason, and the warning covers it.

**Review**
- Scores: `dataset-scores.ts` decides them, with tests. Only scores the person added are named as left out; naming the automatic ones was noise.
- Fit: the scenario API takes `datasetTaskTypes` from the catalog in code, so stored scenarios need no seed run or migration. The template list no longer depends on that field (naming types would have removed 13 templates).
- Chat Assistant takes question sets too, since its own template is one.
- Few cases: the existing warning for under 20 cases moved here and says "cases". Under 10 it adds that results can't tell models apart.
- Checked in the browser with stand-in data and saves blocked, at 1280px and 375px, light and dark: load failure and Retry, switching datasets, a late reply, a failed check, images with Remove, Mark reviewed, search, preview, arrow keys, generation becoming ready. The first dataset on a phone is 554px down (was 1,037px).
- Not tried: a real save or run, the view for people who can't add datasets, and the panel for a prompt from a comparison.

---

# Cases from your prompt: ask before spending, and score the right way (2026-12-19, built)

Reviewed "Create cases from your prompt" (`PromptCaseBuilder.svelte`, opened from the Dataset step of a benchmark that started from a comparison), the case drafting job, and the scores a saved dataset gets. The panel was opened on its own at 1024 and 375px, light and dark. Drafted cases and every save were stood in for.

**Findings**
1. Opening the panel spends 6 credits (seen). Drafting starts at once, before the person has chosen what they are testing or said yes. The price shows only under the list.
2. Closing while it drafts still charges (seen, and in the code). There is no warning, the job isn't cancelled, and it is charged when the cases are ready. Nobody can get those cases back: drafting jobs are left out of the Datasets list.
3. One failed status check loses cases that get paid for (seen). The panel stops waiting after a single failed check, or after 2 minutes, while the job carries on and charges. Its button then drafts, and charges for, new ones.
4. "What are you testing?" says it sets the default metrics, but four of its six choices suggest the same two (checked by running the code). Answer questions, Classify, Summarize and Chat all get Accuracy and Completeness. Both compare wording, so a good email worded differently scores low. The scores each type lists as its own (`defaultMetrics`) aren't used anywhere.
5. A blank optional answer is saved as "the answer is empty" (from the code). Elsewhere it means "nothing to compare", and the records then say "No expected answer".
6. The answer the person already picked isn't offered (from the code). Case 1 is the prompt from the comparison and always needs its answer written. "Save as test case" on the same comparison does suggest the chosen answer.
7. Images and PDFs from the comparison are dropped without a word (from the code). The benchmark draft keeps only the prompt and context, so case 1 asks about a file that isn't there. "Save as test case" keeps the files.
8. The shared context isn't shown (seen), though it is saved on every case and sent to the model.
9. "Draft 3 more" ignores what is on screen (seen). It uses the original prompt, even after case 1 was rewritten, and the task chosen. It isn't told which cases exist, so it can write them again.
10. A taken name is found only at Save (seen): "Dataset name … already exists in this scope", far from the field. The suggested name is the same every time, so a second try from the same benchmark always hits it.
11. Remove is final, and focus is lost (seen).
12. Long answers are cut off in a four-line box (seen: 96 of 536 pixels).
13. Save is 2,471 pixels down on a phone with 4 cases (seen). It doesn't stay in view, and a blocked Save gives the reason but doesn't go to the case.
14. Drafted cases lose their mark once saved (from the code). "Drafted, check it" shows only here; the saved records carry `source: "drafted"`, which no page shows.
15. A personal-data warning isn't shown (from the code). The server returns one when the prompt holds personal data, and the panel ignores it.
16. The panel still has its own look (seen): hand-made badges and greys, and the criteria editor too.
17. Reloading the page loses the cases without a warning (from the code).

**Plan**
- [x] 1. Start with case 1 and a button: "Draft 3 more cases · 6 credits". Nothing is spent until it is pressed.
- [x] 2. Put "What are you testing?" first, with the name, so drafting uses the right task.
- [x] 3. Closing while drafting asks first, then cancels the job, so it isn't charged.
- [x] 4. Keep waiting through failed checks. After a long wait or an error, "Check again" picks up the same job instead of paying for another.
- [x] 5. Suggest scores by what is being tested. Answer questions and Summarize use the judged "factual correctness" instead of word overlap. Classify keeps exact comparison. Take Chat or agent off this panel, because these cases hold no tools or turns. Remove or use `defaultMetrics`, so there is one list.
- [x] 6. Save a blank optional answer as "no expected answer", using the same rule as generated questions.
- [x] 7. Offer the chosen answer for case 1 ("Use the answer you picked from GPT X"), to be checked, never filled in silently.
- [x] 8. Carry the comparison's files to case 1 and mark the dataset as having images. Say that drafted cases have no files.
- [x] 9. Show the shared context once, above the cases, with a way to edit or remove it.
- [x] 10. Draft from case 1 as it reads now, and tell the model which cases exist.
- [x] 11. Suggest a free name. A taken one is shown under the field, with focus on it.
- [x] 12. Undo after Remove, with focus kept. Boxes grow with their text (`use:autogrow`).
- [x] 13. Keep Save in view (`.drawer-footer`), and go to the first problem when it is blocked.
- [x] 14. Show "Drafted" on the saved record and its panel, from the `source` it already carries. (The review screen can't be used: it only handles datasets that extract fields.)
- [x] 15. Show the personal-data warning, and warn before a reload.
- [x] 16. Use the shared styles here and in `CriteriaEditor.svelte`.
- [x] 17. Check focus, phone and dark mode. Tests for drafting, cancelling, scores and saving, runbook 07 and `docs/features/golden-synthesis.md` updated, then the full checks and the browser check.

**Decided:** build it with the new scores. step 5 changes the scores suggested for every new benchmark on an "Answer questions" or "Summarize" dataset, not only ones made here. Judged scoring adds half again to a run's base credits (`judgeScoring: 0.5`). Benchmarks already set up keep their scores.

**Not planned:** keeping half-finished cases on the server. This is a short form, and the reload warning covers it.

**Review (built 2026-12-19)**
- Opening the panel sends nothing. Stop, or closing while it drafts, cancels the job, and a test proves a cancelled draft isn't charged.
- A failed status check is tried again. After 2 minutes, "Check again" waits for the same job.
- New benchmarks on "Answer questions" and "Summarize" datasets suggest factual correctness when cases have answers. Other types are unchanged. The unused `defaultMetrics` list is gone.
- The benchmark draft now keeps the comparison's files and the chosen model's answer (`chosen-answer.ts`). Drafts made before this have neither.
- Case 1 also keeps the comparison's id, like "Save as test case" does.
- A taken name is checked against the project's datasets while typing, and again by the server on save.
- Drafted records show a "Drafted" badge. A record with no answer says "No expected answer" in its panel, where the heading used to be left empty.
- Checks: full tests and type checks pass with no new errors. The panel was used at 1024 and 375px, light and dark, with drafts and saves stood in for.
- Not checked: a draft by a real model, a real save, and a judged run. Closing the browser tab while it drafts warns, but doesn't cancel the job.

---

# Checking generated questions: score what was corrected, and never get stuck (2026-12-19, built)

Reviewed the step that checks generated questions before they are saved (`SynthesisReviewTable.svelte` inside `DatasetIntakeShell.svelte`, the commit route, "Dataset generation" on the Datasets list, and what benchmarks read from the saved records) at 1440 and 375px, light and dark. The generated questions and every save were stood in for.

**Findings**
1. Corrected answers are ignored by scoring (seen, and in the code). Questions from documents store the answer twice, as `expected` and as `reference`. Editing changes only `expected`: the save sent "Corrected answer." with the reference still "Answer 1.". The AI-judged scores and the sample runner read `reference` first (`dataset-normalizer.ts`, `judge-metrics.ts`), so they compare with the answer the person replaced.
2. A name that is already taken is a dead end (seen). The name is refused only at Save, and this step shows it as plain text, so it can't be changed. The only way out is to generate again. Credits are no longer lost when this happens.
3. "Can't be answered" can't be changed (seen). Giving such a question a real answer keeps it marked unanswerable, so the refusal score rewards a model for saying it doesn't know.
4. A blank answer saves as "the answer is empty" (seen). Elsewhere, no answer means "don't compare". Turning off expected answers before generating makes every record like this (from the code).
5. Edits live only in the open panel (seen). Close, a reload or a signed-out session loses them, and reopening shows the model's version. The panel warns on Close, but there is no way to save and finish later.
6. Questions can be paired with the wrong passages (from the code). When the model returns a row without a question or answer, it is skipped and the later ones move up, so they get another question's passages and type.
7. If saving the records fails after the dataset is created, an empty dataset keeps the name (from the code, `createDataset`). The next try is then refused as a duplicate.
8. The question about the right passage isn't answered: "Its 3 passages" doesn't say which one holds the answer (seen), though the record stores it and the record panel shows it.
9. The cost isn't shown here, and removing questions doesn't lower it (from the code). People pay for every question generated, at Save.
10. Save is turned off with no reason when a question is blank or all are removed (seen). With 100 questions, the blank one has to be found by scrolling.
11. Remove is final (seen): no undo, and focus is lost.
12. Finished and failed generations can't be discarded (seen). A failed one opened from the list offers only Close, with no way to try again, so it stays on the list for good.
13. All questions are in one long list, up to 20 for each document, with no filter by document or type and nothing that marks one as checked.
14. Answers longer than three lines are cut off in a small box (seen).
15. Fewer questions than asked for isn't mentioned (from the code).
16. What the dataset tests is saved by a second request, and a failure there is hidden (from the code). The dataset then lacks its type, which benchmarks use to suggest scores. The description isn't shown at this step.
17. The panel says "Dataset generation" when reopened and "Generate a dataset" the first time, and shows the model's name alone on a line with no label (seen).

**Plan**
- [x] 1. Keep the answer and the reference the same when a question is edited, in one shared function. Add a check on the server too, so an old page can't save them apart.
- [x] 2. Add a read-only query to runbook 07 that finds records saved with a corrected answer and an old reference, and how to fix them.
- [x] 3. Make the name and description editable at this step, and save them with the records. A taken name is shown beside the field, before Save where possible.
- [x] 4. Add "Can't be answered" as a checkbox on each question. Ticking it sets the standard answer; unticking asks for a real one.
- [x] 5. Save a blank answer as "no expected answer", and say so under the field.
- [x] 6. Keep edits on the job as they are made, so closing is safe and reopening continues. Warn when the same generation was changed in another tab.
- [x] 7. Match each returned question to its own task, and leave out only the broken one. Say "18 of 20 questions were written".
- [x] 8. Remove the empty dataset when its first version can't be saved.
- [x] 9. Record what the dataset tests in the same save.
- [x] 10. Show which passage holds the answer, open by default for the question being checked.
- [x] 11. Show "40 credits when you save · 299,902 left". Charge only for the questions kept, plus the documents read.
- [x] 12. Filter by document and type, and show "To fix (2)". A blocked Save says why and goes to the first problem.
- [x] 13. Undo after Remove, with focus kept in place. Answer boxes grow with their text.
- [x] 14. Discard for finished and failed generations, with a question first. Try again for a failed one, using the same documents or text.
- [x] 15. Use one title for the panel, and label the model ("Written by GPT X").
- [x] 16. Check focus, phone and dark mode. Tests for each save rule, runbook 07 and `docs/features/golden-synthesis.md` updated, then the full checks and the browser check.

**Decision:** people pay only for the questions they keep, plus the documents read.

**Review**
- `review-edits.ts` holds the rules the screen and the server share. `finishReviewed` runs on every save, so the answer and its reference can't differ, even from an old page.
- Changes are kept on the job (`PATCH …/synthesis-jobs/<id>`) with a revision number. A page that missed a change gets "Load the latest".
- `SynthesisReview.svelte` replaces `SynthesisReviewTable.svelte`. New shared pieces: `.drawer-footer` and `use:autogrow`.
- Differs from the plan: the passage with the answer is always shown under its question, instead of opening for the one being checked. The checkbox reads "Its passages can't answer this". Discard is inside the panel, not on the list.
- Tests: `review-flow.test.ts` (routes, saving, charging, retry), `synthesis-review.test.ts`, and one for matching questions to tasks. All 1,865 tests pass, no new type errors.
- Browser check with stand-in data at 1440, 1024 and 375px, light and dark: name conflict, kept, failed and conflicting changes, undo, filters, discard and try again.
- Not checked: a real model writing the questions, and a real save from the browser.
- `wisestackai_dev` has no records with an old reference. Runbook 07 has the query for other databases.

---

# Add document images: make it work, show the cost, survive failures (2026-12-19, built)

Reviewed "Add document images" on a field extraction dataset (`DatasetImageBatch.svelte`, the `files` and `synthesis-jobs` routes, the `from_images` mode of the generation service and runner) at 1440 and 375px. Uploads, jobs and saves were stood in for. One real request was sent to the job route, which refused it before creating anything.

**Findings**
1. The flow can't work (seen). The page doesn't send `projectId`, and the job route needs it: 400 "projectId is required". The images are uploaded first, so each try leaves stored files behind. `wisestackai_dev` has no generation jobs at all, of any kind.
2. No cost is shown. Each image costs 3 credits (from the code: 2 a record, 1 a file), up to 150 a batch. The Generate drawer shows its cost and the balance.
3. Credits are taken before the records are saved (from the code, `commitJob`). If saving then fails, for example on the storage limit, the credits stay spent, and trying again charges again. Two saves of one job at the same moment can both charge. This also affects Generate from documents.
4. If one file fails to upload, everything stops (seen). The message doesn't name the file ("Files can be up to 10 MB"), and Retry uploads every file again.
5. If saving the records fails, the only way on is to start over: upload and read every image again (seen).
6. One rejected image fails the whole batch while reading (from the code), even after 49 were read.
7. An image whose reply can't be read is added with no fields, and nothing says so (from the code). Those fields now count as "not scored".
8. Cancel is disabled while images are read (seen), and leaving the page doesn't ask. The abandoned page keeps checking, then saves the records and takes the credits (seen).
9. Coming back, the page shows nothing about the running job (seen). It appears on the Datasets list as "Dataset generation" with the dataset's own name. Opening it leads to the Generate drawer's question and answer form. Editing an answer there saves the fields as plain text, which can't be scored by field (from the code).
10. One failed status check ends the flow with an error while the job carries on (from the code).
11. Only a count of the chosen images is shown: no names, previews, or way to remove one. The same image can be added twice. Over 50, the rest are dropped (seen).
12. PDFs can't be added here, although records and the review screen accept them.
13. After adding, nothing says how many records were added or starts the review.
14. An organization that requires a clean personal-data scan refuses pasted text before it goes to a model. Images can't be scanned, and the page doesn't say they are sent to a model unscanned.
15. The form is an inline card with its own colours and a plain browser file input. It pushes Review records and the records down, and focus stays on the page body. The other ways to add records use a drawer.
16. Images are uploaded and read one at a time, so 50 images take 50 waits in a row.

**Plan**
- [x] 1. Send `projectId`. Check the dataset, fields, limits and credits before any upload. Test the route with the exact request the page sends, so the two can't drift apart again.
- [x] 2. Take credits and save as one step that can be repeated: claim the job first, charge once per job, and give the credits back if saving fails. Covers Generate from documents too. Tests for a failed save, a retry and two saves at once.
- [x] 3. Move the form into the shared drawer (`GuideSlideOver`), with the upload panel Generate already uses, made to accept images: drop, names, small previews, Remove, and Retry for each failed file. Files already uploaded aren't sent again.
- [x] 4. Skip an image that is already in the batch, and say which were left out over 50.
- [x] 5. Show "Up to 36 credits for 12 images · 299,902 left" before starting, and why it can't start when it can't.
- [x] 6. Say that a model reads the images and that they aren't scanned for personal data. Refuse them when the organization requires a clean scan, as pasted text is.
- [x] 7. Read up to 4 images at a time. One that fails doesn't stop the rest: its record arrives empty, marked "Couldn't be read", and isn't charged. Fail the job only when none could be read.
- [x] 8. Have the worker add the records when reading ends, so closing the page is safe. Say so on the progress view, with Cancel.
- [x] 9. Show a running or failed batch on the dataset page, with progress, Cancel or Retry. Keep image batches off the Datasets list, so they never open in the question and answer form.
- [x] 10. Keep checking after a failed status check, and stop when the page is closed.
- [x] 11. When done: "12 records added in v4. 1 couldn't be read." with Review records as the main button, opening the first new record.
- [x] 12. Use the shared classes; check focus, phone and dark mode. Update runbook 07 and `docs/features/golden-synthesis.md`, then run the full checks and the browser check.

**Not planned (needs its own decision):** PDFs. Pre-filling one means turning pages into images or using only models that read PDFs. Until then the drawer says to attach PDFs through a file upload.

**Review**
- Built as planned, with one change: images upload when the person presses **Read N images**, not when they are chosen. So the credits, limits and file checks come first, and a batch that is abandoned leaves no files behind.
- The request the page sends is now a test (`image-batch-flow.test.ts`): start, read in the worker, add and charge. It also covers a failed save and a second try, three saves at once, a save that was cut off, credits running out, and a late cancel.
- A failed save gives the credits back, for Generate from documents too. The monthly generation budget counts those refunds.
- `FileDropZone.svelte` is the new shared drop box. The document and dataset-file uploads use it too.
- A second fix on the way: cancelling a job whose records were already saved used to mark it cancelled. It is now refused.
- Checked at 1440 and 375px, light and dark, with uploads, jobs and saves stood in for. No real image was read by a model, and no credits were spent.
- Still open: PDFs, and batches are shown only to the person who started them.

---

# Label cases screen: save only what changed, keep edits, finish clearly (2026-12-19, built)

Reviewed the Label cases screen of a field extraction dataset (`CaseLabeller.svelte`, `labelling.ts`, the `cases/[caseId]` route) at 1440 and 375px, light and dark, with stand-in cases and writes blocked. No real case was labelled.

**Findings**
1. Marking a case reviewed without touching it changes its expected values (seen). Every save rebuilds the answer from the form's text:
   - A line item named "Tea | large" at 4 is saved as name "Tea", price "large".
   - Values in the answer that aren't dataset fields, such as `tax`, are dropped.
   - Numbers and true/false become text. The scorer reads these the same, so scores don't change.
2. Empty values are dropped too (from the code). The scorer skips a field that is missing, so a model that invents a value there is not marked down. An empty list saved as reviewed stops being scored. The hint says "Leave a field blank if the document doesn't show it", but not that this stops scoring. Image pre-fill has the same gap: it throws away the model's "not shown" (`null`) answers in `synthesis-prompts.ts`.
3. Previous, Next and Done discard edits without asking (seen). Leaving the page does too (from the code).
4. "not a price" in a money field and "31/31/2026" in a date field are accepted and marked reviewed (seen).
5. Line items are typed as text split by "|". One missing or extra "|" shifts the columns, with no warning.
6. A PDF shows only as a link beside an empty half page (seen), so checking means switching tabs.
7. Saving a case jumps to the next one to review, and focus falls to the top of the page (seen). Keyboard users start over for each case.
8. Saving the last case shows nothing new except "all reviewed" in the small text (seen).
9. Opening the screen leaves focus on the page body; there is no page title or back link like the other dataset screens, and Done looks like the weakest button.
10. If the cases fail to load, only the error shows: no Retry (seen). When someone else changed the dataset, the message says to reload, which loses the edits.
11. The route compares only version numbers (from the code). Two people labelling the same case in the same version overwrite each other silently.
12. All cases are loaded before the first is shown, 100 at a time, one page after another.
13. With an image attached, the case's text (prompt or OCR) is hidden here, though the record panel shows it.
14. On a phone the first field is at 945px, below the whole image, so you scroll between the document and each field. Previous and Next are only at the top.
15. The only way in is "Label cases". The record panel says "Check them with Label cases" but has no link, and you can't jump to one case or see only the ones to review.
16. Names differ: "cases" here, "records" on the rest of the page.

**Plan**
- [x] 1. Save only the fields the person changed, on top of the stored answer. Untouched values, their types and values outside the fields stay exactly as they are. Tests for each case in finding 1.
- [x] 2. A field the person clears is saved as "should be blank" (`null`, or an empty list), so inventing a value there scores as wrong. Image pre-fill keeps its "not shown" answers the same way. A field that was never in the answer stays unscored, and is marked "Not scored". Reword the hint to say so.
- [x] 3. Edit line items in a small table, one input per column, with Add row and Remove. Plain lists stay one per line.
- [x] 4. Check money, number and date fields with the scorer's own rules. Show the problem under the field, and let the person save anyway when the document really says that.
- [x] 5. Ask before losing edits on Previous, Next, Back, browser back and closing the tab, with the shared `ConfirmDialog`.
- [x] 6. Send the answer the person started from. If it changed meanwhile, the server refuses (409), and the screen shows the newer values and keeps the person's edits.
- [x] 7. Show PDFs in the page, with "Open in a new tab". Show the case's text under the image, folded.
- [x] 8. Page layout like New version: back link, "Review records" title, progress bar ("5 of 12 reviewed"), Previous and Next, and a "To review / All" toggle.
- [x] 9. After a save, move focus to the next record's first field and announce it. After the last one, show "All 12 records reviewed" with "Back to dataset".
- [x] 10. Load the first page of records at once and the rest behind it. Retry on failure.
- [x] 11. Phone: a shorter document preview that opens full size, and a bar at the bottom with Previous, Next and Mark reviewed.
- [x] 12. Add a "Review" button to the record panel that opens that record here.
- [x] 13. Say "records" throughout, use the shared classes, update runbook 07 (including how to find and restore values changed by old saves from the audit log), then run the full checks and the browser check.

**Not planned (needs its own decision):** repairing answers already changed by earlier saves. `wisestackai_dev` has none: no labels in its audit log and no extraction datasets (read-only check, 2026-12-19). Other databases are not checked.

**Review**
- A save sends only the person's changes on top of the stored answer, and no answer at all when nothing changed. Tests cover each case in finding 1.
- Saves are refused when the record or the dataset version changed meanwhile. Two saves at the same moment: one wins, the other is told. The page shows the newer values and keeps the person's edits.
- Changes from the plan: plain lists also use one row per item, so an item with a line break in it survives. An empty field says what it means and has a link to switch between "should be blank" and "not scored".
- The open record is in the address (`?review=<id>`), so Back leaves the screen and a reload keeps the place.
- The record panel has **Review** for a record to review and **Edit answer** for the others.
- Image pre-fill keeps the model's "not shown" answers, so benchmark scores on records pre-filled or cleared from now on can be lower than before. Stored records don't change.
- The answers changed by earlier saves can be found with the read-only query in runbook 07.
- Checked in the browser at 1440 and 375px, light and dark, with stand-in records and writes blocked. No real record was reviewed, and no real PDF was shown.

---

# Add dataset drawers: read files correctly, ask less, keep unsaved work (2026-12-19, built)

Reviewed the three drawers opened by "Add dataset" on a project's Datasets page (`DatasetImportSlideOver.svelte`, `intake/`, `SampleDatasetGallery.svelte`) at 1440 and 375px, light and dark, with writes blocked. Nothing was uploaded, generated or imported.

**Findings**
1. A CSV is split at every comma, even inside quotes (seen). `"Hello, can you help?","Yes, of course"` is sent as input `"Hello` and expected `can you help?"`. No warning, and Save is on. Any dataset or new version uploaded from a CSV with commas in its text may hold cut records.
2. A quoted CSV cell with a line break is refused as an invalid row (seen).
3. Our own JSON template and the "Customer support" sample are refused: "must use the typed contract: id, kind, input, expected, environment, metadata, and tags" (seen). The format box above says rows need only `input` and `expectedOutput`.
4. Cause of 1 to 3: the form has its own parser in `GoldenImportPanel.svelte`. The server's parser already handles quotes, line breaks, `expectedOutput`, and DeepEval and Ragas files, but uploads never reach that part of it.
5. The file is the last thing asked for. On a phone the picker is about 1,750px down, below nine task cards, the name and the description.
6. A click on the backdrop discards everything typed, without asking (seen). Escape doesn't close the drawer, focus stays on the page behind, and that page still scrolls.
7. Edits made while reviewing generated records live only in the drawer (from the code). Closing it loses them.
8. "Generate from documents" shows the upload format box and templates, which don't apply to it.
9. Generation starts with jargon: "goldens", "chunks", "multi-hop", "distractors", "context groups". Three tuning fields sit open before the button.
10. The cost can be wrong: 500 questions shows 1,000 credits though the server caps it at 20 per document. The credit balance isn't shown, and a disabled Generate button doesn't say why.
11. If one of several documents fails to upload and a later one works, the error disappears (from the code). After a failed generation, "New generation" clears the uploaded documents.
12. Templates: 26 entries with no search, 13 categories for them, scrolling inside a small box with half the drawer empty. "Add dataset" shows only after expanding a row.
13. A template already in the project says "In library", and its "Add dataset" button opens the existing one instead of adding (from the code).
14. Template previews show raw JSON, such as `{"prompt":"How many days…"}`.
15. If templates fail to load, the list says "No templates match this filter." with no retry: the error is shown only in the gallery layout, which nothing uses (from the code). That layout is dead code.
16. Hand-written greys, reds and panels instead of the shared classes; review fields have labels not tied to their inputs.

**Plan**
- [x] Move the server's row parsing into one shared module with no database imports, and use it in the form and on the server. Delete the form's parser.
- [x] Accept the files we promise: CSV with quotes and line breaks, a byte-order mark, `input` + `expectedOutput`, and the DeepEval, Ragas and typed shapes. Errors name the row and what to change.
- [x] Test every downloadable template and sample against the parser, so one can't be refused again.
- [x] Upload asks in this order: file, a preview as text with the record count, what it tests, name (filled in from the file name), description folded. Format help is one line with template links.
- [x] Runbook: a read-only check that lists stored records which look cut (an input that starts with an unclosed quote). It changes nothing.
- [x] One drawer shell: Escape closes, focus moves in and returns, the page behind stays still. Closing with unsaved input asks first. Reuse the existing slide-over if it fits.
- [x] Review of generated records: closing with edits asks first. Records show as text, with labelled fields and no raw kinds.
- [x] Generate: documents first, then name, then questions per document. The question mix is folded under "Question mix" in plain words. "From contexts" becomes "Paste text".
- [x] Show the capped cost next to the credit balance, and say why Generate is off.
- [x] Keep every failed upload listed with its reason and a retry. Keep the documents after a failed generation.
- [x] Templates: search, the drawer's own scroll, an Add button on each row, and "Open" with "Already added" for ones in the project. Fold the category filter if search makes it unnecessary.
- [x] Template previews use `record-text.ts`. A load failure shows its reason and Retry. Delete the unused gallery layout.
- [x] Shared classes throughout, dark values, 1440 and 375px. Update runbook 07 and the dataset guides.

**Not planned (needs its own decision):** repairing records already cut by a CSV upload (the original file is needed, so upload it again as a new version), Excel files, saving review edits to the server as they are typed.

**Review**
- Parser: `dataset-rows.ts` is now the only one. The form previews with it and the API saves with it. Each downloadable template and sample has a test that uploads it as it is.
- Found while sharing it, and fixed: a row with no expected answer got the question as its answer; an answer written as JSON in a CSV was dropped; older Ragas files (`question`, `contexts`) failed.
- A row with no expected answer now expects nothing. The form counts such rows before saving.
- Files of logged requests are recognised, and the person can switch how a file is read.
- `GuideSlideOver` now handles Escape for the front panel only, keeps Tab inside and returns focus. The add drawer uses it.
- Only choosing a file does not ask before closing; typed records, a typed name, uploaded documents and review edits do.
- Deleted: the form's parser, `DatasetUploader.svelte`, the gallery layout, the template "samples" guide and `preview-text.ts`.
- The template category filter is gone: search covers the category.
- The read-only check for cut records found none in `wisestackai_dev` (6 versions with records). Other databases still need it (runbook 07).
- Checked in the browser at 1440 and 375px, light and dark, with writes blocked or stood in for. No real upload, generation or import was run.

# Project datasets: records first, safe versions, an honest delete (2026-12-19, built)

Reviewed `src/components/datasets/DatasetManager.svelte`, `DatasetViewer.svelte`, `DatasetRecords.svelte`, `DatasetPiiPanel.svelte`, `DatasetTaskSettings.svelte` and the version form at `/app/projects/6b24116c9ecfedd083e096c1/datasets` (one sample dataset of 12 records; another project's dataset was opened by link). Writes were blocked.

**Findings**
1. A refused delete gives no reason (reproduced). The dialog stays open and says nothing; the message is drawn only on the list page, and there it reads `Dataset "6b24…" is referenced by active benchmarks`, with an id and no benchmark names.
2. Two saves at once can both create "v2" (from the code). `createVersion` works out the next number from what it read and `pushVersion` doesn't check it. Runs look a version up by its number, so a run could use the other file's cases. `appendSamples` can also drop cases added in between. Same fault as prompts had.
3. Another project's dataset opens inside this one through `?dataset=` (reproduced), under this project's name, with Edit and Delete.
4. A broken link says "Dataset saved. Could not open its details." (reproduced). Nothing was saved.
5. Opening a dataset doesn't change the address. Reload or Back loses your place, and a dataset can't be shared. Two parameters (`dataset`, `datasetId`) do the same job.
6. The records are the last thing on the page. The nine-option "What are you testing?" form is always open above them: the first record is at about 1,160px on desktop and 1,800px on a phone, where the page is 3,340px tall.
7. Records show raw JSON, `{"prompt":"How many days…"}`, instead of the question. The "Criteria" column shows tags. The record panel repeats raw JSON and ends with internal fields (Environment, Metadata).
8. Records can't be searched, and the open record has no next or previous.
9. "Add Version" replaces every case, but nothing says so, or that benchmarks keep the version they chose. The form opens with a long file-format guide and sample downloads; the file picker is below the fold, and it uses its own narrow layout.
10. Nothing shows which benchmarks use a dataset or which version, in the list or on the page.
11. Labelling changes the current version in place even when runs already used it (from the code), so an old run's cases may no longer match what it was scored against.
12. The list rows lack what the dataset tests, when it changed and who uses it. Search shows for a single dataset. The empty page says only "Use Add dataset".
13. `window.confirm` for masking and removing cases, a hand-written delete dialog, hand-written menu and colours; "Dataset generation" drafts still look for a scope that no longer exists.
14. The scan panel takes as much room for "Clean" as for a problem.

**Plan**
- [x] **Versions are never mixed up:** a new version is added only if the dataset is still at the version it was built from; adding cases tries again on the newer one. A unique index on dataset and version, with a check for existing duplicates first. Tests.
- [x] **Delete says what's in the way:** it first lists the benchmarks that use the dataset, by name with links, and asks only when there are none. Any error shows in the dialog. `ConfirmDialog`. Tests.
- [x] Opening a dataset puts `?dataset=<id>` in the address, so Back, reload and sharing work; the old `datasetId` still opens it. A dataset from another project, or a broken link, says "This dataset isn't in this project".
- [x] **Records first.** Under the title: one line (version, records, what it tests, who uses it), any personal-data problem, then the records. What it tests becomes a summary with **Change**, opening the form; it stays open when nothing is set.
- [x] Records read as text: the question or prompt itself, the expected answer, tags named "Tags"; JSON only where the case really is structured. Internal fields go under "Details".
- [x] Search in the records (on the server, the version's whole list), and Previous / Next in the record panel, with arrow keys.
- [x] **New version** says "Replaces all 12 records in v1. Benchmarks keep the version they chose." The file picker comes first; the format guide and samples are folded below it. Project layout.
- [x] "Used by" on the dataset page: benchmarks with the version each runs, and whether a newer one exists. A count in the list.
- [x] Labelling a version that a finished run has used starts a new version first, and says so; otherwise it edits in place as now. Tests.
- [x] List rows: name, what it tests, version and records, updated date, used by, personal-data mark. Search past 8 datasets. The empty page offers the three ways to add one.
- [x] The scan is one line when clean, masked or kept; the full panel only for open findings. `ConfirmDialog` for mask and remove.
- [x] Shared menu, badges, notices and role colours in the files touched; remove the dead scope code.
- [x] Runbook 07, coding standards if a shared piece is added, todo review; vitest, svelte-check, astro check; browser at 1440 and 375px, light and dark, writes blocked or stand-in data.

**Not planned (needs its own decision):** editing, adding or removing single cases here; downloading a dataset; the generate and template drawers beyond shared styles; moving a dataset to another project.

**Review**
- Versions: `pushVersion` only moves a dataset on from the version it was read at; the loser gets 409 `VERSION_CONFLICT`. Adding cases tries again on the newer version (storage overage is charged once). Migration 048 makes `{datasetId, version}` unique, and stops and names any existing duplicates. A number left by a save that stopped half way is freed after a minute. **`pnpm db:migrate` has not been run on this database.**
- An upload also says which version it replaces, so it can't replace one the person hasn't seen.
- Delete: `usage` lists benchmarks, including archived ones and ones whose past runs used the dataset, because those already blocked it. The list shows as a notice on the page rather than in the dialog, which opens only when nothing blocks. A failed delete, or a benchmark added in between, shows its reason.
- Labelling a version that a run has used (queued and running count too) starts a new version with the same review state and accepted findings.
- **Changed from the plan:** when nothing says what a dataset tests, the page shows a one-line prompt with "Choose" instead of the open form, which still pushed the records to 1,970px on a phone.
- Added: a personal-data finding is a link that shows its record.
- First record: 1,160px to 670px on desktop; on a phone 1,800px to about 1,010px with open personal-data findings.
- Checked in the browser at 1440 and 375px, light and dark, with every write blocked or stood in for: links, Back and Forward, another project's dataset, delete (blocked, failed, blocked in between), search, paging past 50 records, new version, labelling into v2, an empty project. No real upload, delete, mask or label was run.

# Project prompts: versions you can see, a default you can trust (2026-12-19, built)

Reviewed `src/components/find/ProjectPromptsPage.svelte`, `src/components/prompts/PromptEditorPage.svelte` and `PromptPinPanel.svelte` at `/app/projects/6b24116c9ecfedd083e096c1/prompts` (two test prompts, no default). States this project lacks (old default, default that won't load, 73 prompts, read-only viewer) were checked with stand-in data and writes blocked.

**Findings**
1. Two people saving at once can both create "v4" with different text (from the code). `update` works out the next number from what it read and `appendVersion` doesn't check it, so a run or approval that names v4 may later show the other text.
2. A project can be given another project's prompt as its default (from the code). `prompt-pin.ts` checks the prompt can be read, not that it belongs to the project; new benchmarks then silently start with no prompt. The editor doesn't check it either: it opens any readable prompt under any project's address and offers to make it the default there.
3. Earlier versions can't be read anywhere in Prompts. The page promises "what you approve is what ships" and approvals name a version, but only the current text (and the default's) is shown. There is no list, no dates, no way back to an older text.
4. "v3 exists" doesn't show what changed, so making it the default is a guess.
5. If the default can't be loaded, its prompt vanishes: the page shows only "Version 1 of this prompt does not exist.", leaves that prompt out of the list, and has no Retry or Clear default. A new comparison starts blank without saying why.
6. Search covers only the 50 loaded prompts. With 73, searching for one of the other 23 says "No prompts match", and there is no way to load more.
7. The editor drops the project: no title, tabs or breadcrumb, just a "Project prompts" link.
8. Save is on when nothing changed, and never says a text change makes a new version (only the panel below does, and only when the prompt is a default). Saving returns to the list with no confirmation; the list ignores the `?focus=` the editor sends.
9. A new version isn't the default, and nothing after saving says so.
10. Slots are not explained where they are typed. Nothing tells you `{{incident}}` was recognised, and a typo such as `{{incident}` is saved silently. "Fills {{incident}} from each benchmark case" also leaves out comparisons, where you type the value.
11. Delete can't succeed for a default or a prompt a benchmark uses, but you learn that after confirming, and the benchmarks aren't named. Its button is blue, not red.
12. "Projects using this as their default" lists projects, but a prompt belongs to one project, so the list is always this project or nothing.
13. Rows don't show who wrote a prompt, or that only its author or an admin can edit it. A description hides the text, so you can't read a prompt without opening it. The default row has no date or description.
14. `window.confirm` for the default, a hand-written dialog in the editor, hand-written colours in both prompt files. On a phone the summary is cut to about 20 characters.

**Plan**
- [x] **Versions are never mixed up.** Saving a text change succeeds only if the prompt is still at the version you opened. Otherwise: "Someone saved v4 while you were editing", your text is kept, and you can view theirs or save yours as the next version. Tests.
- [x] **A default must be the project's own prompt**, checked on the server; the editor treats a prompt from another project as not found. Tests.
- [x] **Version history in the editor:** each version with date and author, its text, and **Compare with current**. **Use this text** puts an older text in the form, saved as a new version. The default version is marked. `?version=` opens one directly.
- [x] "v3 is newer than the default" gets **See what changed** before **Make v3 the default**, using the same comparison.
- [x] A default that can't be loaded keeps its row, with the reason, Retry and Clear default. A new comparison says the default couldn't be loaded.
- [x] Search asks the server (it already supports it), and **Show more** loads the rest.
- [x] The editor uses the project layout, with breadcrumb and Settings / Prompts tabs.
- [x] Save is on only after a change. Its label says what happens: "Save as v4" for a text change, "Save" for name or note. The list then marks the saved prompt, and says "v4 saved. The default is still v1" with **Make v4 the default**.
- [x] Slots: a line under the text lists the ones found and how they are filled ("you type it in a comparison; each case fills it in a benchmark"), and points out unfinished braces. Saving stays allowed.
- [x] Delete shows first what still uses the prompt, with links, and asks only when nothing does; red button in `ConfirmDialog`.
- [x] The default panel becomes one line about this project ("Default for this project: v1") with its button.
- [x] One row layout for every prompt: name, version, Default badge, two lines of text, author and date, **Show text**. Read-only prompts say "Only <author> or an admin can edit".
- [x] `ConfirmDialog`, role colours and shared classes in the three files.
- [x] Runbook 06, coding standards if a shared piece is added, todo review; vitest, svelte-check, astro check; browser at 1440 and 375px, light and dark, writes blocked or stand-in data.

**Not planned (needs its own decision):** moving or copying prompts between projects; letting every project member edit every prompt; who may change the default (today anyone with `project.update`, while Settings needs the owner or an admin).

**Review (built):**
- Saving new text is one guarded database update: it matches only if the prompt is still at the version the edit started from, so version numbers can't repeat even for saves in the same instant (tested with four at once). A change of name or note alone never conflicts.
- The editor is rebuilt on the project layout with `PromptVersions.svelte` (history, comparison, reuse) and `PromptSlotHelp.svelte`. `PromptPinPanel.svelte` is gone; its one useful line sits under the title.
- Comparisons of versions reuse `OutputDiff.svelte` from Watches, now listed in the coding standards.
- `GET prompt-templates/<id>/usage` replaces `pinned-by` and is the same check delete makes.
- Versions, prompts and defaults already stored were not checked for past mix-ups.
- Checked with writes blocked and stand-in data: saved notice, newer version, changing and clearing the default, a default that won't load, 73 prompts, search, save conflict, reuse, leaving with changes, blocked and allowed delete, read-only, another project's prompt; 1200/1440 and 375px, dark on a phone. The two test prompts are unchanged.
- Not run: a real save, default change or delete in the browser. The note in a new comparison about a default that can't be loaded was not opened.

# Project settings: changes that do what they say (2026-12-19, built)

Second look at the page rebuilt on 2026-12-17. The layout (one column, index, rows) holds up. These are about what the settings do.

**Review findings (/app/projects/6b24116c9ecfedd083e096c1/settings):**
1. **Archiving doesn't stop spending.** "Hides it from the active lists" is all it does. The scheduled answer checks (`queueDuePromptChecks`, paid), the new model scan and the approved model scan never look at the project's status, so an archived project keeps using credits and sending alerts.
2. **Delete misses the watches on model choices.** The page says projects with active monitoring can't be deleted, but `deleteProject` only checks benchmark watches. A project with answer checks on can be deleted, and those paid checks then run with no page left to turn them off.
3. **Delete doesn't say what stays.** Only the project record is removed. Its comparisons, benchmarks, datasets and prompts stay stored but can no longer be opened. The text says "the project and its model selection". Blockers appear only after typing the name.
4. **Any compliance tick blocks every model here.** None of the 611 active models in the registry is listed as HIPAA, GDPR or SOC 2, and none of the 100 sampled lists a region. Ticking one box and saving leaves nothing to pick and refuses every run. The page gives no count and no warning, and doesn't say whether the models already chosen or approved still pass.
5. **Saving one section discards unsaved edits in another.** Tick HIPAA, edit the description, press Save changes: the tick is gone (reproduced with writes blocked). `ProjectComplianceSection` resets whenever the project object changes.
6. **Workload planning shows numbers nobody saved.** This project has no plan, yet the form shows 10,000 requests, 1,000 and 250 tokens as if set, with Save off, so they can't be accepted as they are. The organization's or team's plan would also show here as the project's own. If loading fails, the same defaults appear and saving would overwrite the real plan.
7. **The team named may be the wrong one.** "Owning team" shows the team picked in the top bar, not the project's `teamId`, and the button opens the general teams page.
8. **Who can see the project isn't shown.** Projects have a visibility (this one is "team"), but Settings never mentions it. The API lets anyone with `project.update` change visibility or team, while name, compliance and status need the owner or an admin.
9. **After transferring ownership the page still acts as if you own it** (edit forms, Danger zone) until a reload. The confirmation is the browser's own box, not the shared `ConfirmDialog`.
10. **Leaving with unsaved changes gives no warning**, with up to three separate forms on the page.
11. **Region matching differs:** pickers ignore upper and lower case, the drift scanner doesn't, so "eu" passes in one and fails in the other. Regions are free text, so a typo quietly matches nothing.
12. **Phone:** the section chips scroll away with the page (2,820px tall), and two of the five are off screen with no hint.

**Plan:**
- [x] **Archived projects stop.** Scheduled answer checks, new model scans and approved model scans skip archived and missing projects; restoring resumes them. "Check now" is refused while archived. The archive row says what pauses ("3 answer checks, 1 approved model watch"), and an archived project shows a notice with Restore at the top of Settings. Tests.
- [x] **Delete checks first.** Model choice watches block deletion too. Opening **Delete project…** lists what blocks it, with links to Watches or the running benchmark, and what becomes unreachable with counts; the typed name appears only when nothing blocks. Tests.
- [x] **Compliance shows its effect before saving:** "0 of 611 models meet this", updating as boxes change, using the pickers' own rule. Amber when none do. Also names this project's chosen and approved models that would no longer pass. Saving stays allowed.
- [x] Regions chosen from those the registry lists, still allowing others, with a note when no model lists one. The drift scanner uses the same shared rule as the pickers. Tests.
- [x] **Sections keep their edits:** a section resets only when its own saved values change. Test.
- [x] **Workload planning tells the truth:** no plan shows "Not set: cost estimates have no monthly volume yet" with the numbers as suggestions and Save available; an organization or team plan says whose it is ("Using the organization's plan") and saving makes one for this project; a failed load offers Retry and no form.
- [x] **Owner and team:** the project's own team by name, linking to that team; who can see the project in words ("Everyone in the General team"), read-only. Changing visibility or team through the API needs the owner or an admin. Tests.
- [x] Transfer uses `ConfirmDialog`; afterwards the page updates to what the viewer may still do.
- [x] Warn before leaving with unsaved changes; mark the section in the index.
- [x] **Phone:** chips stay under the top bar and the current one scrolls into view (in `SectionNav`, so other settings pages gain it too).
- [x] Runbooks 06 and 13, coding standards if a shared piece is added, todo review; vitest, svelte-check, astro check; browser at 1440 and 375px, light and dark, with writes blocked or stand-in data. No real archive, delete or transfer.

**Not planned (needs its own decision):** deleting a project's comparisons, benchmarks and datasets with it; filling in certifications for registry models; editing visibility or moving a project to another team here.

**Review (built):**
- Pausing is one rule, `pausedProjectIds` (`project-activity.ts`), used by the answer checks, the new model scan and paid quality re-checks; the approved model scan reads the project it already loads. A deleted project counts as paused, so checks left behind by earlier deletes stop too.
- Delete asks the server what is running each time it is opened (`GET projects/<id>/activity`); the server still refuses on its own.
- Compliance counts come from one request (`GET projects/<id>/compliance-options`) and the pickers' own rule, so they change as boxes are ticked. Here any certification gives 0 of 611.
- Also fixed: renaming the project from the header left the old name in the form, where saving would have put it back.
- "Manage team & members" is now "Open Teams", shown only to people who may open that page. It can't open one team directly; the Teams page has no link for that.
- Checked with writes blocked: edits kept across saves, transfer, restore, a refused delete, a running benchmark as blocker, the organization's plan, a failed load, 1200/1440 and 375px, dark on a phone. The test project is unchanged.
- Not run: a real archive, delete or transfer.

# Watches page: alerts in the right place, one kind of row (2026-12-19, built)

Reviewed `src/components/find/ProjectWatchesPage.svelte`, `src/components/drift/ChoiceWatchPanel.svelte` and `src/components/find/DriftWatchPanel.svelte` at `/app/projects/6b24116c9ecfedd083e096c1/watches` (four model choices, one approved model, one open alert), at 1440px and 375px, light. The order (needs a look, other choices, approved models) and the row with two switches stay. Not seen on screen: a changed answer, a failed or skipped check, an approved model with its watch on, and a member who can't configure; findings on those are from the code.

**Findings**
1. Alert links open in the wrong place. The notification for a model choice links to `/watches?driftAlert=<id>`, but only the approved-model panel reads that parameter, and it doesn't check the alert is its own. The "Outage apology emails" alert showed inside the approved model's panel, headed "NEW_MODEL DRIFT · NEW", asking for a reason to dismiss. With several approved models each would show it (from the code). The right row stays closed.
2. Open alerts on approved models are not shown here unless you arrive by such a link. The counts, "Needs a look" and the tab badge cover model choices only, so the page can read all zeros while an approved model has an alert (from the code).
3. Turning New models off hides found models without settling them. "Outage apology emails" has the watch off, 19 found models in its details, an open alert, and "New models found: 0" at the top.
4. The approved model is named "6b22e25b638b6b3d6360c6b1". The approval stores its name (`withoutBenchmark.modelName`), but `approvedModelModelLabel` only looks in benchmark recommendations.
5. Approved models use a different layout: a card inside a card, headed "Watch for changes / Model changes", with a button where the rows above have a switch. The model name is small print.
6. Choices that were never watched are missing. The list holds only comparisons with a watch record, so "of 4 model choices" counts records, not choices, and you can't turn on a first watch from here (from the code).
7. The page says "on your organization's drift schedule" several times and never says what it is (daily here) or when it last ran. "Not checked yet" and "not scanned yet" look the same whether the next run is tonight or the scheduler has stopped. The schedule can only be changed inside an approved model's settings while its watch is on, though it applies to the whole organization.
8. The Answer switch starts a paid check on every run. The cost is in a hover tooltip on the row, which touch screens never show, and no total is given.
9. A skipped check (cost above the cap) shows a neutral "Check skipped" and is not under "Needs a look", although the watch isn't working.
10. A row moves between the two groups as soon as its state changes. It is rebuilt there, so its open details and keyboard focus are lost (from the code).
11. Four tiles say "3, 0, 0, 1d ago" above four rows that already show it. On a phone they push the first choice down to 727px, and each row is 155px tall because Details takes its own line.
12. "Alert below similarity 0.85", "Confidence 100% · Registry data complete" are internal wording. New model prices are per 1K tokens; the rest of the app shows per 1M since the shortlist change.
13. Hand-written colours, chips and panels in all three files; `.badge--*`, `.panel`, `.notice` and `.chip` exist.

**Plan**
- [x] Alert links: `?driftAlert=` opens the row it belongs to, scrolls to it and marks it. A panel shows an alert only when it is about that panel's model. An alert that is already settled says so.
- [x] Alerts for approved models are loaded with the page and shown on their row. They count in "Needs a look" and in the tab badge, with tests.
- [x] Turning New models off asks nothing, keeps the found list out of sight and resolves its open alert. Turning it on again starts from now. Server change, with tests.
- [x] The approved model's real name: from the recommendation, else the stored approval name, else "Model name unavailable"; never an id. With tests.
- [x] Approved models become the same row: model name, what it was approved from, status, one **Model changes** switch, Details. The panel on benchmark pages keeps its place and gets the same cleanup.
- [x] List every current model choice, watched or not, with its switches off when there is no watch. "3 of 4 model choices" then counts choices.
- [x] One line under the title replaces the tiles: "Checks run daily · last run Dec 18, 6:00 AM · 3 answer checks, 3 credits per run". It says so when a run is overdue. **Change schedule** there edits the organization's schedule for people who may, and says it applies to every project.
- [x] The Answer switch shows "1 credit per check" as text on the row.
- [x] Skipped checks count as needing a look, with the reason on the row.
- [x] Groups are set when the page loads, and a row stays put and open while you work on it.
- [x] Phones: Details sits beside the name, so a row takes two lines.
- [x] Plain wording: "Alert when the answer is less than 85% similar". Alert headings such as "New models found". Prices per 1M tokens with the shared formatter.
- [x] Role colours and shared classes in the three files.
- [x] Runbooks 13 and 06, todo review and checks: vitest, svelte-check, astro check; browser at 1440px and 375px, light and dark, plus the three benchmark pages and the comparison page that share these panels. Changed, failed and skipped checks use stand-in data; no paid check.

Not planned: changing how similarity is measured, what a check costs, or which models count as a match.

**Review (built):**
- Alerts: the page loads open alerts on approved models with everything else (`prompt-watches.ts`), and a linked alert opens only the row it is about (`alertRowKey`). Checked with the real "Outage apology emails" alert that used to open in the approved model's panel. The benchmark pages also ignore a linked alert about another model.
- Every alert link is built by `FIND_ROUTES.driftAlert` and opens Watches at the right row. Dashboard links to comparison alerts used to open Watches without naming the alert, and updates to them linked to `/benchmark/undefined`.
- Found while checking: the results page turned a watch on for the run, while Watches and the benchmark page only read the benchmark, so a model that was being watched showed as Off ("text gen model" here). Both now count as one watch, and alerts naming the run find their row. Where watches are stored is unchanged.
- Finding 4 was partly wrong: this approval came from a benchmark run, so its name is in the run's model list. The name is now read from the recommendation, then the run, then the approval.
- Rows: `WatchRow` and `WatchSwitch` are used by both panels. The alert itself is `DriftAlertNotice`, the organization's settings `DriftOrgSettings`; settings now have a Save button instead of saving on each change.
- An acknowledged alert on an approved model stays on its row but no longer counts as needing a look.
- The late-run warning is real on this setup: the organization's drift schedule has never run (`lastScheduledScanAt` is missing), so the "on" watches here aren't being checked. Nothing calls maintenance locally; see runbook 10.
- The open alert on "Outage apology emails" predates the new rule, so it stays open until New models is turned on and off once.
- Not done: no real watch, alert or schedule was changed, and no check was run.


# Comparison results page: votes that count once, answers that all show (2026-12-18, built)

Reviewed `src/components/quick-compare/QuickCompareResults.svelte` and the `Comparison*` parts at `/compare/6b246e869ecfedd083e097b0` (two models, one vote, a saved choice), at 1440px and 375px: Review, Results, All responses, blind review and Edit and rerun. The layout (header, prompt, tabs, decision panel) is the reference for other pages and stays. Not seen on screen: a run with failures, image answers, earlier runs, or more than two models; findings on those are from the code.

**Findings**
1. Image answers without text don't count. The runner treats an answer with only images as a success (`model-run.ts:110`), but the page (`successfulFrom`), the choice list (`successfulRunModels`) and the server's vote and choice checks (`quick-compare.service.ts:1256`, `:1274`) require text. An image comparison can finish as "Completed" and show "No response recorded", with no voting and no choice.
2. A pair can be voted on again and again, and each vote counts (`addJudgment` always appends). Reopening a reviewed pair asks "Which response fits better?" as if it were new and doesn't show the earlier vote.
3. Run again clears every vote (`judgments: []`) without saying so. Earlier runs in History don't show the votes they had.
4. Models that failed disappear. With some answers in, Review, Results and All responses list only the models that answered; a line says "1 of 2 models failed" but not which or why.
5. Blind review isn't blind to position: answer A is always the current leader. Switching it on also keeps the pair whose names you just saw.
6. Phone: the ranking is 702px wide in a 341px box, so Latency, Cost, Compare and Choose are off screen with nothing to show they exist.
7. "No votes from your votes yet." is the text before any vote. "Your votes" also covers votes by other people in the team.
8. All responses shows a bare "79.8" beside each model: the catalog score, not a score for this answer.
9. Answers start with a stray space (template whitespace inside `whitespace-pre-wrap`).
10. Latency is always in ms and cost always has six decimals, with several local formatters for the same values.
11. The ⋯ menu stays open on an outside click. Delete uses the browser's `confirm()`.
12. With no name, the title and the prompt line show the same words.
13. Hand-written colours and card styles in the results page and its `Comparison*` parts.

**Plan**
- [x] One rule for "this model answered" (text or files, no error), used by the page, the choice list, the server's vote and choice checks, and the comparisons list, with tests. Saving as a test case still needs text.
- [x] One vote per person per pair: voting again replaces your earlier vote, whichever side each answer is on. The server enforces it, with tests. Existing repeat votes stay as stored, and the newest counts.
- [x] A reviewed pair shows "You preferred A" with "Change vote" and, when there is one, "Next pair".
- [x] Votes are kept with their run and History shows each run's ranking. "Run again" says that voting starts fresh. Runs archived before this have no votes to show.
- [x] Failed models are listed under the answers in Review and at the end of the ranking, each with its reason.
- [x] Blind review: sides are shuffled for each pair, and turning it on moves to an unreviewed pair when there is one.
- [x] Phone ranking: one block per model with rank, preferred, latency, cost, Compare and Choose, all visible. The table stays from `sm` up.
- [x] Text: "No votes yet."; "Reviewer votes" in place of "Your votes". The catalog score goes from All responses; star ratings stay.
- [x] Shared formatters for latency ("45 ms", "12.3 s") and small costs, used here and in `ResponseUsage`; the stray space goes.
- [x] Menu closes on outside click and Escape; `ConfirmDialog` for Delete. The choice and collection dialogs keep their forms and take the shared dialog look.
- [x] The prompt line is hidden when it only repeats the title; "Show full prompt" stays when there are files, context or more text.
- [x] Role colours and shared classes (`.panel`, `.notice`, `.chip`) in the page and its parts.
- [x] Runbook 06, todo review and checks: vitest, svelte-check, astro check; browser at 1440px and 375px, light and dark. Failures, images and several runs are checked with mock data in tests or in the page, not with a paid run.

Not planned: changing the tabs or the decision panel, or how the ranking is calculated beyond counting one vote per person per pair.

**Review (built):**
- Answers: `hasAnswer` in `src/lib/quick-compare-rules.ts` is the one rule, used by the page, choice list, comparisons list (an image answer now opens from **View chosen answer**) and the server's vote and choice checks.
- Votes: `addJudgment` replaces the same person's earlier vote on a pair; `latestVotes` does the same when reading older comparisons, so their rankings can shift. Judge votes and old votes with no recorded person are all kept. Which pair comes next follows the viewer's own votes; the ranking uses everyone's.
- Found while checking: changing a vote to a tie could make a model nobody had voted on the "leader" (alphabetical), which dropped progress to 0. The leader now comes from models with votes.
- The ranking switches from blocks to a table at `lg`, not `sm` as planned: the table needs about 700px and would still be cut off on tablets.
- New shared pieces, listed in the coding standards: `.dialog` (also used by `ConfirmDialog`) and `use:dismissable`.
- Checks: 1,766 tests pass, astro check 0 errors, svelte-check better than before (`QuickCompareResults.svelte` from 9 errors to 5, all older). Browser at 1440px light and 375px dark: the real comparison, plus the page with stand-in data in a frame (a failed model, a silent one, an image answer, an earlier run).
- Not done: no vote was saved to the real comparison and no run was made; saving and replacing votes is covered by the database tests. No real image comparison has been run.


# New Quick Compare page: prompt first, then models (2026-12-18, built)

Reviewed `src/components/quick-compare/QuickCompareWizard.svelte` and its parts (`QuickCompareScenarioChips`, `QuickComparePromptSelect`, `AttachmentsInput`) at `/compare/new`, at 1440px and 375px. The same form shows on the project home while a project has no comparisons. The model list was redone earlier today and stays as it is.

**Findings**
1. The prompt is the one thing you must write, and it is the third card. At 1440x900 it starts 531px down; on a phone 680px down, under the run bar. Models start at 914px and 1,096px.
2. Scenarios that can't be run are offered with no warning. With "Speech Transcription" chosen, a prompt and one model, the run bar shows no problem and the button is ready. Speech (3 scenarios), video (2), reranking and embeddings are in this group. The benchmark wizard's `runsSupported` flag is close but not the same: it also covers Image Generation, which Quick Compare can run, and leaves embeddings out.
3. The run's category comes only from the capability filters (`deriveQuickCompareCategory`), not the scenario. "Image Generation" on its own is therefore sent as text generation, and the service asks for image output only for `text-to-image` (from the code; not run).
4. "Pick two or more to compare", but one model is accepted and the bar doesn't mention it.
5. Choosing a saved prompt drops its version (`apply()` in `QuickComparePromptSelect` passes no `version`). The server then uses the latest version, so a prompt edited meanwhile is recorded against the wrong one, and picking the project's default prompt by hand loses the "default prompt" note.
6. Saved prompts sit in their own collapsed card with a Search tab and an "In this project" tab, for what is usually a short list. After choosing, "Using …" shows below the list, away from the prompt text.
7. A prompt's slots show below Attachments, away from the prompt that needs them.
8. The run bar says "Write a prompt to compare." before anything has been typed, on a line of its own under the buttons. On a phone the bar is 130px tall.
9. "Other scenario…" is a full-width select (its `w-auto` loses to `.form-input`) holding 31 entries in no visible order.
10. Discard draft, applying an example and copying an earlier comparison use the browser's `confirm()`; the benchmark wizard's Discard draft uses `ConfirmDialog`.
11. Enter in "Comparison name" submits the form, which can start a run that costs credits (from the code; not tried).
12. "1 credits". Hand-written colours and a local chip style in the form and its three parts; `.chip` exists.

**Plan**
- [x] One "Prompt" card first: the text, then its slots, then attachments. "Use a saved prompt" is a button in the card's header that opens the list inside the card; "Using Apology email v2 · Clear" shows under the text.
- [x] Saved prompt list: one list with a search box above it, no tabs. Pass the version, with a test.
- [x] Scenario moves to the top of "Choose models", since it narrows that list: recent ones as `.chip`, then "Other scenario…" at its own width, grouped by category.
- [x] Take the run's category from the scenario's task when no capability filter is set, so Image Generation asks for images, with tests. Scenarios whose task Quick Compare can't run are disabled in that list and marked "can't be run yet"; Image Generation stays available. If one arrives from an older draft or a copied comparison, the run bar says why it can't run.
- [x] Run bar: ask for a second model when one is selected ("Choose at least two models to compare."). Edit and rerun and the server keep accepting one.
- [x] Run bar: the reason sits beside the count and appears only after something is filled in or Run is pressed; "1 credit". Aim for one row of buttons and one line of text on phones.
- [x] `ConfirmDialog` for discard, example and copy.
- [x] Enter in "Comparison name" doesn't start a run.
- [x] "Optional settings" keeps context, name and the workload link, with the same summary style as "More filters".
- [x] Role colours and shared classes in the form and its parts; check other users of `AttachmentsInput` and `.chip`.
- [x] Runbook 06, todo review and checks: vitest, svelte-check, astro check; browser at 1440px and 375px, light and dark, the page and the empty project home, with a saved prompt, slots, an attachment, an example and a copied comparison. No run submitted.

Not planned: splitting the page into steps. One prompt and a few models fit one screen once the prompt leads.

**Review (built):**
- Order: one Prompt card (text, saved prompts, slots, attachments), Optional settings, then Choose models with the scenario at its top. On a phone the prompt starts 427px down instead of 680px, above the run bar.
- Saved prompts: one searchable list behind "Use a saved prompt"; replacing typed text asks first. The chosen version is sent ("Using Apology email (test) v1"; the request carried `promptTemplateVersion: 1`).
- Scenarios: `src/lib/find/quick-compare-scenarios.ts` (tests) lists the seven Quick Compare can't run. They are disabled in the picker, skipped as the project's starting scenario, and block the run if an older draft has one. The picker is grouped by category.
- Image Generation is sent as `text-to-image`. Checked by blocking the create request in the page and reading its body; no run was made.
- Added while building: text models picked before switching to Image Generation stayed selected and would have been asked for images. The run bar now names them (`modelMakesImages`).
- Run bar: reason beside the count, only once something is filled in or Run is pressed; two models needed. On a phone it is 114px tall instead of 130px, and taller when the reason is long.
- `ConfirmDialog` for discard, example and copy. Enter in "Comparison name" no longer submits.
- `QuickCompareResults.svelte` still has one browser `confirm()`; that page wasn't part of this.
- Checked: vitest, svelte-check against main, astro check; browser: the page at 1440px light and 375px dark and light, the empty project home at 1440px light, with a saved prompt, a slot, an attachment, an example and a copied comparison.


# Model shortlist editor: pick models without losing your place (2026-12-18, built)

Reviewed `src/components/find/BenchmarkModelShortlistEditor.svelte` (about 1,100 lines) in its three layouts: the benchmark wizard's Models step (Named Entity Recognition), a new Quick Compare, and Edit and rerun on a finished comparison. 1440px for all three; 375px in dark for the wizard only. Shared parts: `ModelCollectionAccordion`, `MoreFilters`, `DiscoveryFilters`, `CapabilityFilterTiers`, `FilterSlider` (the last four are also used by the registry).

**Findings**
1. Picking a model moves it to the top. "Recommended" lists chosen models first and re-sorts on each click: choosing the 23rd row moved it to row 1, out of the visible list. Picking several similar models means finding your place each time.
2. "Recommended" isn't a recommendation. `sortModelRows` orders it by context window, so with nothing chosen its first 14 rows are the same as "Largest context".
3. Search needs an exact run of characters. "gpt 5.4" finds nothing though "GPT-5.4" is listed; "google flash" and "openai/gpt" also find nothing.
4. Prices are per 1K tokens at 4 decimals, so cheap models lose theirs: "$0.0000 / $0.0001 / 1K" for GLM 5.3 Flash (batch). The registry table shows prices per 1M.
5. Edit and rerun shows two result lists at once: with the catalog open, typing in "Search to add a model" lists matches under the box and filters the catalog below it too.
6. On a phone the selected models sit below the whole list (about 1,550px down), and the wizard footer's "Continue to dataset" wraps to its own line. That footer is from today's wizard rework: I checked it on Dataset and Run but not on Models.
7. "Reads images" is on 210 of 313 rows, as a hand-written badge.
8. In Quick Compare, sort and category are inside More filters; the wizard shows them outside.
9. Dead code: the only caller of the plain `workflow` layout passes `showStepNav={false}`, and nobody passes `promptDetail` or `modelsDetail`, so the Prompt / Models navigator never renders.
10. Hand-written colours on 49 lines here and 20 in `ModelCollectionAccordion`; three copies of the model row.

**Plan**
- [x] Keep rows still: choosing a model no longer re-sorts the list. The Selected panel is where chosen models are gathered.
- [x] Drop "Recommended"; offer Largest context (default), Lowest input price and Name. Tests in the `model-pricing` suite.
- [x] Search by words in any order across name, creator and id, ignoring punctuation ("gpt 5.4", "google flash", "openai/gpt"), as a tested helper used by every list and count.
- [x] Prices per 1M tokens in rows and the price sliders, with enough digits that a priced model never reads as $0. Check every other user of `formatPerKPrice` and the slider formatters before changing them.
- [x] Edit and rerun: one result list at a time. While the catalog is open, search only filters it.
- [x] Phone: a "N selected" button above the list that opens the selected models there; shorten the wizard footer so its main button stays on one line on every step.
- [x] "Reads images" becomes muted text on the facts line; keep `.badge--info` off rows.
- [x] Quick Compare shows sort next to the match count, like the wizard (shared `SegmentedControl`, a select on phones). Category stays in More filters there, since the scenario above it already sets it.
- [x] One `ModelPickRow.svelte` for catalog, collection and search rows; remove the unused navigator and its props.
- [x] Role colours and shared classes in this file, `ModelCollectionAccordion` and the small shared filter parts (check the registry pages, which use them too).
- [x] Runbooks that describe choosing models, a todo review, and checks: vitest, svelte-check against main, astro check; browser at 1440 and 375, light and dark, in all three layouts and on the registry, with no runs submitted.

# Scenario filters that match no models (2026-12-18, built)

Choosing Named Entity Recognition in the benchmark wizard opened Models on "Extract entities (0)".

**Root cause:** task rules in `discovery-categories.ts` need specialist tags ("Named Entity Recognition", "PII Detection", "Summarization", "Code"), and no model in the 611-model catalogue carries them; general models have modality tags only. 18 of the 32 scenarios opened empty, not just this one. Loosening the rules would label general models as specialists in the registry, which `discovery-categories.test.ts` rules out; dropping only the task would list embedding models for Document Q&A.

- [x] `resolveScenarioDiscovery` (`src/lib/find/scenario-discovery.ts`): the scenario's own task if any model on offer matches, else the closest general task, else every model.
- [x] The shortlist editor opens on that filter, and its note says when no model is tagged for the scenario's task. A filter changed by hand is kept.
- [x] Tests: every scenario in the catalogue against a representative set of models, and each fallback path.
- [x] Runbook 08.

**Review:** all 32 scenarios list models in the wizard (the smallest is Reranking, 14); Named Entity Recognition lists 313. Show all, Only models that fit and Reset filters work; checked at phone width and in dark mode. svelte-check is unchanged (54 existing errors). Nothing was submitted, and the test draft was discarded.

**Review (built):**
- Order: `sortModelRows` no longer looks at what is chosen. Picking the 26th row in the wizard left it where it was (moved 0px). Largest context is the default, then Lowest input price and Name.
- Search: `matchesModelSearch` (`model-search.ts`, tests) is used by the list and the filter counts. "gpt 5.4" finds 4 models, "google flash" 10, "openai/gpt" 51; each found none before.
- Prices: `formatPer1MPrice` / `formatModelPrice`. GLM 5.3 Flash (batch) reads "$0.02 in / $0.07 out per 1M". The registry's price filter, its model cards and the detail page used 1K beside a 1M table or host range, so they moved to 1M too. Stored values and filter values are still per 1K.
- Edit and rerun: the quick list under the search box hides while the catalog is open, and the placeholder says "Search the catalog below".
- Phone: "2 selected · Show" above the list opens the selected models, with Clear; the side panel is hidden there. The wizard's button reads "Continue" under `sm` (full label for screen readers), so the footer is one line on Models.
- Quick Compare has the sort beside the match count. Phones get a select in every layout.
- `ModelPickRow.svelte` replaces the three row copies; the unused navigator and its props are gone. Role colours in the editor, the collections list and the shared filters; the slider uses the line and brand tokens.
- Also: splitting a button label left a double gap in "Continue  to dataset", and the same in the Previous / Next example buttons on run results. Fixed in both.
- Seen, not changed: `CandidateModelList.svelte` and `registry/ModelDetail.svelte` aren't imported anywhere.
- Checked: vitest, svelte-check against main, astro check; browser: the wizard and a new Quick Compare at 1440px light and 375px dark, Edit and rerun and the registry filters at 1440px light, the registry at 375px dark. No run was submitted.


# Benchmark setup wizard: one clear path to a run (2026-12-18, built)

Reviewed `/app/projects/<id>/benchmark/new` at 1440px, 375px and dark, on a blank start and on a saved draft (Speech Transcription scenario, 2 models, the Named Entity Recognition sample, 12 cases). Code: `BenchmarkCreationWizard.svelte` (1,306 lines), `BenchmarkCreationStepper`, `BenchmarkDatasetPicker`, `BenchmarkMetricsChecklist`, `BenchmarkRunConfig`, `BenchmarkSummaryRail`, `BenchmarkPromptPicker`, `ScenarioCardGrid`. The model shortlist editor (1,106 lines, shared with Find) is left for its own review.

**What gets in the way**
1. A "Shortlist only" scenario can be submitted. Speech Transcription says on step 1 that runs can't call these models yet, then lets you attach a text dataset and press Submit benchmark. Nothing later repeats the warning.
2. The scenario and dataset can disagree without a word. The dataset step lists the NER sample under "Other datasets" (not a fit), and the run step suggests metrics from the dataset (Reference overlap, Line-item F1, …), while the rail still shows the scenario's metrics (word_error_rate, latency).
3. Metric chips don't show which are on. Selected chips are a faint blue tint, unselected ones grey; no count, no check.
4. Quick check is offered on a 12-case dataset while its own text says a full run is already quick.
5. The step heading says the same thing three times: stepper "Run", "Step 4 · Run", then a panel titled "Ready to run". Step 4's description talks about naming, which is the first field.
6. On a phone the stepper is a four-row list (about 180px) before any content, and the sticky footer is cramped: "Discard draft" breaks over two lines, the dataset name wraps beside the button, and on step 3 the Add dataset button shows through it.
7. Hand-written colours: about 80 `slate-`/`gray-`/`blue-` classes across these files (36 in the wizard), and the error box, copied-from note and amber lines are page-local looks instead of `.notice--*`.

**Plan**
- [x] Shortlist-only scenarios stop at Models: Dataset and Run are locked with the reason "Runs can't call these models yet", the Models step shows that as a `.notice--info`, and the footer's button reads "Done" (back to the benchmarks list, draft kept). `canSelectBenchmarkStep` gains the rule, with tests.
- [x] Say when the dataset doesn't fit the scenario: on the run step, a `.notice--warning` "Named Entity Recognition — Sample isn't a Speech Transcription dataset, so its metrics are used instead of the scenario's." The rail lists the metrics that will actually be scored (the selected ones), not the scenario's.
- [x] Metric chips use the shared toggle look (`.segmented-item`-style pressed state or checkbox chips with a check), with "3 of 8 selected" next to the label.
- [x] Hide Quick check when the dataset is at or under the quick-check size; show just "All 12 cases".
- [x] One heading per step: drop the "Ready to run" panel title, use `.section-title` for "Step 4 · Run", and reword step 4's description to "Check what will be scored, then submit."
- [x] Phone: a compact stepper ("Step 3 of 4 · Dataset" with a thin progress bar) under `sm`; footer keeps Back and the primary button on one line, puts the count/dataset line above them, and Discard draft moves into the step header's line.
- [x] Replace hand-written colours in these files with role colours (`text-ink*`, `border-line`, `bg-surface*`) and `.notice--*` for the error, copied-from and amber notes.
- [x] Runbook 08 (`docs/runbooks/08-benchmark-runs.md`, setup section), review, checks: vitest, svelte-check against main, astro check, browser at 1440/375, light and dark, on the blank start, this draft, and a runnable scenario through to the run step (without submitting).

**Review (built):**
- Shortlist-only: `canSelectBenchmarkStep` locks Dataset and Run when `runsSupported` is false, with the reason "Runs can't call these models yet" (test added). Models shows a `.notice--info`, and its button is **Done** (saves the draft, back to the benchmarks list). The Speech Transcription draft that used to sit on Run with Submit now reopens on Models. Step 1 keeps the scenario preview's own warning (my extra notice there repeated it, so it was dropped).
- Fit: on Run, "Chat Assistant — Sample isn't a Named Entity Recognition dataset, so the metrics below come from its cases…" (`datasetFitsScenario`, the same rule the dataset list uses). The summary panel shows "Scored by (n)" with the selected metrics on Run, and "Suggested metrics" before; both now use catalogue names ("Word error rate", "Precision"), as does the scenario preview.
- Metrics are shared `.chip`s with `aria-pressed` and a ✓ / +, and "3 of 10 selected" by the label.
- Run size: 12 cases shows "All 12 cases. With this few, a full run is already quick." instead of a disabled Quick check.
- Headings: "Ready to run" removed; step titles use `.section-title`; step 4 reads "Check what will be scored and how, then submit." The run form is a `.panel`.
- Phone: the four-row stepper is a progress bar (step number for screen readers; the heading names the step). Footer: the summary line sits above, Back / Discard draft / the main button share one line; the dataset name joined the summary line.
- Colours: role colours (`text-ink*`, `border-line`, `bg-surface*`, `bg-canvas` for the footer) and `.notice--*` replace the hand-written slate/gray in the wizard, stepper, rail, dataset picker, prompt picker, metrics list and scenario grid. Remaining amber lines are status text with dark values.
- Also: Discard draft used the browser's `confirm()`; it now uses the shared `ConfirmDialog`.
- Found, not fixed (shortlist editor, out of scope): Named Entity Recognition opens Models filtered to "Extract entities (0)", so nothing matches until Reset filters.
- Checked: vitest, svelte-check (same as main), astro check; browser at 1440px and 375px, light and dark: the shortlist-only draft (locked steps, Done), a fresh Named Entity Recognition draft in the test project through to Run with the Chat Assistant sample (warning, chips, count, rail, run size), the phone stepper and footer on Dataset and Run, and Discard draft through the dialog (the test draft is gone). Nothing was submitted.


# Record detail: why each score is what it is (2026-12-18, built)

Scope: an opened example in a run's Records (`BenchmarkResultsDashboard.svelte`, the `outputSummary` and `executionDetails` snippets, and `BenchmarkCaseDetail.svelte`, shared with the examples showcase).

**Review findings:**
- **Scores aren't explained.** Example 6 shows "Accuracy 64.3% · Low" with nothing on what that means or why. "Accuracy" is the page's own name for the metric the catalogue calls **Reference overlap** ("deterministic token coverage against the expected text", `BENCHMARK_METRIC_DEFINITIONS`): the share of the expected answer's words found in the output. So a correct answer that words things differently scores "low accuracy". The table and badges repeat the misleading name.
- **The reason is in raw JSON.** Judge metrics do carry a reason (`evaluatorEvidence.metrics.answer_relevancy.reason`), but it's only in the "Evaluator evidence" JSON under Details. Overlap metrics have no evidence at all, though the missing words are easy to compute: here 9 of 14 expected words were found (64.3%), missing "and", "the", "finance", "business", "partner".
- **Details repeats itself.** The usage line ("20 ms · 35 tokens · $0.001048") is followed in Details by a grid of the same latency, total tokens and cost, plus input and output tokens.
- **What the example is.** Its tags ("chat_assistant", "approvals") and case id aren't shown, though tags are a filter.
- **Moving around.** After reading a long example, **Hide** is back at the top, and there is no next or previous example; you close it, find the next row and open that. An opened example can't be linked to (the URL says `#records`).
- Layout at phone width and dark mode were checked with the Records rework; they hold up.

**Plan:**
- [x] **Real metric names everywhere.** `comparisonMetricLabel` uses the catalogue labels (Reference overlap, Completeness…) instead of renaming `accuracy` to "Accuracy"; the table, badges, low-score summary and detail all follow. Each metric name in the detail has its catalogue description as a tooltip (`title`) and in the "How to read" help.
- [x] **A reason under each score.** In an opened answer, each score gets one short line: for overlap metrics (`accuracy`, `completeness`), "Missing from the answer: and, the, finance, business, partner" (or "Uses every word of the expected answer"); for judge metrics, the judge's `reason`; for criteria, the existing checklist. The word list uses the scorer's own tokenizer, moved from `benchmark-engine.ts` to a shared helper both import, with tests.
- [x] **Expected words highlighted.** When an answer is open, the expected output marks the words that answer missed (`<mark>`, amber, with a dark value), so the gap is visible at a glance; with two models, the mark follows the answer you point at or focus.
- [x] **One usage line.** Keep "20 ms · 35 tokens (11 in, 24 out) · $0.001048"; drop the repeated grid from Details, which keeps the evaluator evidence and retrieved context.
- [x] **What it is.** Above the expected output: the example's tags as badges and its case id in small text.
- [x] **Moving around.** Opened examples get **Previous** / **Next example** at the bottom and **Hide** there too; the URL becomes `#records/6`, so an example can be linked and reopens on load (the list scrolls to it).
- [x] Runbook 08 updated.
- [x] Checks: vitest, svelte-check (no new errors), astro check; browser at 1440px and 375px, light and dark: example 6 (both answers, the missing words, the highlight), a judge reason, Next/Previous, a `#records/6` link opened fresh, and the examples showcase.

**Review (built):**
- Names: `benchmarkMetricLabel` / `benchmarkMetricDescription` (`metric-labels.ts`, tests) replace the two local label functions on the results and benchmark pages, so `accuracy` reads "Reference overlap" as in setup; JSON format compliance takes its catalogue name too. Each score's name in an answer has the description as its tooltip, and the "How to read" help explains overlap.
- Reasons: `scoreReason` (`score-reasons.ts`, tests) gives one line per score. Example 6: "Missing from the answer: and, the, finance, business, partner." under Reference overlap 64.3%, and the judge's reason under Answer relevancy ("mock judge" in this mock run). Long lists stop at 12 words "and N more".
- Scorer and page share `overlapTokens` (`workflows/runtime/text-overlap.ts`, tests); `benchmark-engine.ts` imports it, so the words listed are the ones the score counted.
- Highlight: the expected output marks the missed words with a new shared `.text-mark` (amber, dark value; listed in the coding standards) for the answer being pointed at, tapped or focused, which gets an amber border; a line under it says whose answer the marks follow. Only in runs scored with an overlap metric; the showcase passes nothing and is unchanged.
- One usage line with the token split; Details now holds only retrieved context and evaluator evidence (and is left out when there are neither). This also removed the two old `ResponseUsage` type errors (svelte-check: 2 fewer than main).
- Tags and case id above the expected output. Previous / Hide / Next under an open example, following the list as filtered and sorted, on one line on phones ("← Previous", "Next →"). `#records/6` or `#low-scores/6` opens and scrolls to that example on load, and the URL follows as you move.
- Checked: vitest, svelte-check, astro check; browser at 1440px and 375px, light and dark: `#records/6` fresh, the marks moving between the two answers, Next to example 7 and back, Hide, the benchmark page ("Reference overlap, Answer relevancy"), and the showcase (inputs still shown, no marks).


# Low scores view: why it's low, with the other answers beside it (2026-12-18, built)

Scope: Records with **Show: Low scores** (`#low-scores`) on a run's results: `BenchmarkResultsDashboard.svelte` and the helpers in `production-benchmark-analysis.ts`. Failed uses the same path and gets the same fixes.

**Review findings:**
- **The other answers disappear.** The filter drops answers one by one before they're grouped into examples. Example 6 lists only "GPT-6.3 Astra · Low", and opening it shows only that answer: GLM's passing answer to the same question is hidden, so you can't see what a good answer looked like or whether only one model struggled.
- **"82% · Low" contradicts itself.** The chip shows the answer's average (82%), but it's low because one score (Accuracy 64.3%) is under 65%. The row never says which score.
- **No pattern.** Seven rows, but nothing says where the trouble is: which score fails most (here Answer relevancy, on 12 of 13 low answers) or whether one model has more low answers than the other.
- **Order.** Low scores keeps dataset order; the worst example isn't first unless you change Order.
- **Getting here.** The Overview, where you decide, never mentions low scores. You find them only by opening Records and picking Low scores.
- Layout, phone width and dark mode hold up; nothing to fix there.

**Plan:**
- [x] **Keep whole examples.** In Low scores and Failed, an example is shown when any answer is low (or failed), with all its models' answers, in the row's badges and when opened. The Model filter still narrows answers. Helper and tests.
- [x] **Say which score.** A low answer's badge names its weakest score: "GPT-6.3 Astra · Accuracy 64%" (red); others keep their average ("Z.ai: GLM 5.3 Flash 83%", neutral). The opened answer already marks low scores.
- [x] **Where it's low.** Above the list in Low scores: one line, "13 low answers in 7 examples · Answer relevancy 12, Accuracy 2 · <model> 7, <model> 6" (this run's counts). Each count after the first dot is a link that narrows the list (the metric to answers low on that score, the model to that model). Helper and tests.
- [x] **Worst first.** Choosing Low scores (or opening `#low-scores`) sorts lowest score first; the Order select still changes it.
- [x] **From the Overview.** Under the results table: "7 examples scored low on at least one measure → Review low scores" linking to `#low-scores` (only when there are some).
- [x] Runbook 08 updated.
- [x] Checks: vitest, svelte-check (no new errors), astro check; browser at 1440px and 375px, light and dark: example 6 with both answers, the summary links, `#low-scores` sorted worst first, the Overview link, and All unchanged.

**Review (built):**
- `filterResults` applies Model, tag, status and minimum to answers, then in Low scores and Failed keeps every remaining answer of an example that has a match. Example 6 now shows "OpenAI: GPT-6.3 Astra · Accuracy 64%" (red) beside "Z.ai: GLM 5.3 Flash (TEE) 89%", and both answers open. With a model chosen, only that model's answers count and show.
- Summary panel (`.panel--muted`): "13 low answers in 7 examples", "Low on Answer relevancy 12 · Accuracy 2", "From OpenAI: GPT-6.3 Astra 7 · Z.ai: GLM 5.3 Flash (TEE) 6"; each is a toggle (`aria-pressed`). Accuracy narrows to examples 7 and 6.
- Choosing Low scores, opening `#low-scores` or following the Overview link ("7 examples scored low on at least one measure. Review low scores →") sorts lowest first; All and Clear filters go back to dataset order. The general line drops "Scores under 65%…" in this view, since the panel says it.
- A hallucination rate is shown as the rate on a badge, not its complement.
- Helpers `weakestScore`, `lowScoreSummary`, `lowMetric`, and `weakest` on the chips, with tests (10 in the file).
- Checked: vitest, svelte-check (errors per file same as main), astro check; browser at 1440px and 375px, light and dark: Overview link, worst-first order, both answers in example 6, the metric and model links on and off, back to All. On a phone the longest badges wrap to two lines; still readable.


# Run Records tab: scan, filter, compare (2026-12-18, built)

Scope: the Records and Low scores tabs of a run's results (`BenchmarkResultsDashboard.svelte`, the `records` and `low-scores` branches), `BenchmarkCaseDetail.svelte` (also used by the examples showcase) and the filter helpers in `production-benchmark-analysis.ts`.

**Review findings:**
- **Rows say nothing until opened.** Each row is "Example 3 · 2 executions" and the question, then **Show**. No model's score or a failure shows, so finding the examples where models disagree or fail means opening all 12 one by one.
- **Two lists for one job.** Low scores is a second list of the same records, capped at 8 (`slice(0, 8)`), so its tab count "8" is the cap, not the real number. Its **View record** jumps to Records and loses the low-score view.
- **Filters.** Four equal boxes take a full row on desktop and four rows on a phone before any record. Tag has no choices in this run ("All tags" only). Status lists raw values ("completed"). "Minimum average score" wants 0–1 while every score shows as a %. There's no way to clear them, and "No executions match these filters" offers nothing.
- **Opened record.** The input shows twice (row and "Input" box). Expected output sits in a narrow left column with the model outputs stacked on the right, so the outputs can't be compared side by side. Each output has "· Attempt 1" (one attempt per example here), a "Completed" badge, and a five-figure usage grid (latency, input, output and total tokens, cost) before its scores.
- **Words.** "executions", "model executions" and "Attempt" are engine words. Score colours (green/amber/red) have no legend, and the overview table no longer uses them.
- **Styles.** `BenchmarkCaseDetail` and `ResponseUsage` use hand-picked `slate`/`gray`; the filter labels use `text-xs` instead of `.form-label`; the pager is hand-built in one line.

**Plan:**
- [x] **One list: Records with a "Show" choice.** A `SegmentedControl` **All · Low scores · Failed** (Failed only when some records failed) over one list. Low scores uses every record below 65%, not the first 8. The Low scores tab goes; `#low-scores` opens Records with Low scores chosen. Tabs: Overview · Records (count).
- [x] **Rows you can scan.** Each row: "Example 3", the input (two lines), and one chip per model with its average score ("GPT-6.3 Astra 79%"). A chip under 65% is red with a "Low" label, a failed call says "Failed". The row keeps **Show**/**Hide**. Sorting by **Dataset order** or **Lowest score first**.
- [x] **Filters that fit.** The Show choice and a **Model** select stay in view. Tag and status move behind a **More filters** disclosure, each shown only when it has more than one value; statuses in words ("Completed", "Invalid output"). Minimum score becomes a % field. A **Clear filters** link appears when any is set, and the empty state offers it too.
- [x] **Opened record.** Drop the repeated Input box (the row shows the full input once open). Expected output full width, then the model outputs side by side (one column on phones), each with: model name, "Attempt N" only when the run has more than one attempt, a status badge only when not completed, the scores line, the output, then one usage line ("18 ms · 49 tokens · $0.0014") with the token breakdown in **Details** next to the evaluator evidence and criteria.
- [x] **Scores.** Keep the colour but explain it: one line above the list, "Scores under 65% are marked low", and the "Low" text on the chip so colour isn't the only signal.
- [x] **Words:** "executions" → "answers" ("12 examples · 24 answers"); "No executions match" → "No records match these filters."
- [x] **Styles:** role colours in `BenchmarkCaseDetail` and `ResponseUsage` (also used by the examples showcase and three other places, checked there), `.form-label` on filters, a shared pager row.
- [x] Runbook 08 updated; tests for the new low-score and sorting helpers.
- [x] Checks: vitest, svelte-check (no new errors), astro check; browser at 1440px and 375px, light and dark: Records with each Show choice, a filter cleared from the empty state, an opened record, `#low-scores` from an old link, and the examples showcase page that shares the record detail.

**Review (built):**
- Tabs are Overview · Records. `#low-scores` opens Records with **Low scores** chosen, and choosing it writes `#low-scores` back, so old and new links agree. The Show counts are in examples ("Low scores (7)"), matching the rows; the old tab's 8 was the cap.
- Rows: "Example 7", the input (full once opened, so the separate Input box is gone here; the showcase still shows it via `showInput`), and a badge per model, "OpenAI: GPT-6.3 Astra 30% · Low" in red, neutral otherwise. Lowest score first puts examples 7, 12, 3 on top in the test run.
- Filters: Show (`SegmentedControl`), Model (only with 2+ models) and Order in one row, side by side on phones; Tag and Status under More filters only when they have choices (none in this run), statuses in words; the minimum is a %. Clear filters in the summary line and the empty state ("No low scores in this run." when that's the case).
- Opened record: expected output full width, answers in two columns from a wide container (one on phones); each answer leads with its scores (low ones say "Low"), "Attempt N" only with several attempts, a status badge only when it failed, then criteria, "18 ms · 44 tokens · $0.001088" and Details.
- Helpers in `production-benchmark-analysis.ts` (`effectiveScore`, `LOW_SCORE`, `isLowScoreResult`, `isFailedResult`, `averageScore`, `modelScoreChips`, `sortSampleGroups`, `statusLabel`, `show` in `CaseFilters`) with 4 new tests.
- Styles: role colours in `BenchmarkCaseDetail` and `ResponseUsage`, `.form-label` filters, `divide-line`; the pager is restyled in place (one use, so no new shared class).
- Checked: vitest, svelte-check (errors per file same as main), astro check; browser at 1440px and 375px, light and dark: All, Low scores, an old `#low-scores` link, Lowest first, a 99% minimum with Clear filters from the empty state, opened records, and the ticket-routing showcase (`/app/examples/benchmarks/TOPIC_CLASSIFICATION`), whose outputs now sit side by side.


# Run results page: the decision first, then the evidence (2026-12-18, built)

Scope: one run's results (`/benchmark/<id>/runs/<runId>`: `ProjectBenchmarkRunResultsPage.svelte` around `BenchmarkResultsDashboard.svelte`, 1,613 lines, with `BenchmarkSteps`, `RecommendationApprovalPanel`, the comparison table, case filters and record detail).

**Review findings:**
- **Which run?** The header says the benchmark's name and "Model Drift Detection · Dataset v1"; the run number, date and status appear nowhere (the crumb says "Run results"). A back arrow repeats the breadcrumb; "Copy to new benchmark" sits alone top right as a text button.
- **The stepper.** Dataset → Models → Run → Review → Approve takes a row on desktop and three on a phone, to say what the "Awaiting approval" card right under it says again. Now that the benchmark page shows where it stands, it adds nothing here.
- **The decision is split.** The proposal card (with Discussion) is at the top; "Model recommendations" (one card, "Update reason") below it says "Select a model to submit it for approval" though one is already submitted; the **Decision record** is a disclosure at the very bottom; the watch card repeats the benchmark page's ("You can watch this model once it is approved").
- **The evidence is hard to read.** The comparison table doesn't mark the leader or the proposed model; "Mock runner · … was not called" under every model; Rank repeats the row order; scores are red, amber and green with no legend (50.0% red for both models). On a phone it scrolls sideways with the model column wrapping to four lines.
- **Tabs.** "Errors" lists low-scoring results, not errors. Records and low scores show raw JSON (`{"prompt":"…"}`): `inputPreview` only unwraps `{"text": …}`. The tab isn't in the URL, and they are plain buttons, not the shared `Tabs`.
- **Loose pieces.** "Add to a collection" is a bare form strip between the table and the watch card. "Set up workload to estimate production costs" floats under the recommendation.
- **Styles.** 53 hand-written `slate`/`gray` uses in the dashboard, 12 in the approval panel; skeletons and not-completed states hand-built.

**Plan:**
- [x] **Header:** "Run #1 · text gen model", status badge (Completed, Running, Failed), "Dec 17, 2026 · 2 models · 12 examples · Chat Assistant — Sample v1". Breadcrumb ends "Run #1"; drop the back arrow; actions: ⋯ (Copy to new benchmark, Add to a collection) and, for a later run, a "Latest run" link.
- [x] **Drop the stepper** on this page (it stays where setup happens, the wizard).
- [x] **One Decision panel first** (`.panel--accent` when the reader acts): no proposal → the recommended picks (performance, balanced, budget) as choices with **Submit for approval**; proposed → the model, reason, who and when, Approve/Request changes for approvers or Withdraw/Update reason for the proposer, with the discussion; approved → the model and the watch switch (the watch card folded in). The decision record (timeline) becomes a "History" disclosure inside it.
- [x] **Results table:** leader and proposed model marked with badges; Rank column folded into the row order; the mock note once above the table ("Sample run: no provider was called"); score colours explained by a one-line legend, or dropped for plain numbers with the best per column in bold. On phones the model column sticks and names stop wrapping to four lines.
- [x] **Tabs** on the shared `Tabs` with the tab in the URL (`#overview`, `#low-scores`, `#records`); "Errors" renamed **Low scores** with a count. `inputPreview` shows a single text field of any name (`prompt`, `input`, `question`), else `key: value` lines; tests.
- [x] **Loose pieces:** "Add to a collection" moves into the ⋯ menu as a dialog; the workload link moves under the table as "Estimate monthly cost" (only when planning is on).
- [x] **Running and failed runs:** shared `.panel`, `.meter` and `.notice--danger` instead of the hand-built card.
- [x] **Styles:** shared classes and role colours across the dashboard and approval panel.
- [x] Runbook 08 updated.
- [x] Checks: vitest, svelte-check (≤56), astro check; browser at 1440px and 375px, light and dark, for this awaiting-approval run (as proposer), a run with no proposal, and the Low scores and Records tabs. Approving as a second user isn't possible here; the approver view is checked by reading its state.

**Review (built):**
- Header: "Run #1 · text gen model", status badge, "Dec 17, 2026 · 2 models · 12 examples · Dataset v1 · Model Drift Detection"; breadcrumb "Run #1" (the dashboard reports the number through `onrunnumber`); an older run links to the latest. The back arrow shows only outside the project layout. ⋯ holds Copy to new benchmark (`CopyBenchmarkButton menuItem`) and Add a model to a collection, now a native `<dialog>` with labelled fields. The stepper is gone; this page was its last user (the wizard has its own steps), so `BenchmarkSteps.svelte` and `benchmark-steps.ts` with its test are deleted.
- Decision panel: eyebrow "Decision" and a title per state (Choose a model to approve / Waiting for approval / Changes requested / The pick was not approved / Approved: model). The proposal card, the picks (collapsed as "Other picks from this run" while a proposal waits or after approval), the watch switch and dataset link (approved only) and the decision record now sit in it. The picks' button says **Submit for approval** in a project.
- Table: "Results by model"; Rank column dropped, **Leading** / **Proposed** / **Approved** / **Self-judged** badges; red/amber/green scores replaced by the best per column in bold (none on a tie); one sample-run note instead of "Mock runner" under each model; "Estimate monthly cost" link under the table when projections are missing.
- Tabs: shared `Tabs` (Overview, Low scores 8, Records 12), one `tabpanel`; `#low-scores` and `#records` in the URL, read on load and on `hashchange`.
- Running and failed: `.panel` with `.meter` progress (with calls done of total) or `.notice--danger` and Run again / Add credits.
- Styles: no `slate`/`gray` left in the dashboard or the approval panel; role colours, `.section-title`, `.panel--muted` help, `.notice--info` for saved examples.
- Kept as is: the decision record keeps its "Decision record" name (it is used on other pages); the Records tab's score colours stay (they mark each record's verdict).
- Checked: vitest, svelte-check (errors per file same as main), astro check; browser at 1440px and 375px, light and dark, as the proposer on the awaiting-approval run: menu, dialog, tabs and hash, no horizontal overflow, the ⋯ menu stays on screen. The approver's buttons come from the unchanged approval panel and weren't tried with a second user.


# Benchmark page: where it stands, then setup and runs (2026-12-18, built)

Scope: one benchmark's page (`/app/projects/<id>/benchmark/<benchmarkId>`, `ProjectBenchmarkDetailPage.svelte`). The project's Benchmarks list was reworked with the other tabs (1d249b37) and holds up. The run results page (`BenchmarkResultsDashboard.svelte`, 1,613 lines) is its own review next.

**Review findings:**
- **It doesn't say where the benchmark stands.** The list says "Awaiting approval" (a pick from run #1 waits for an approver), but this page never mentions it: the watch card still says "Approve a model from the results" and offers a second primary button, "Review results and approve a model". Approved, changes requested and running look the same in the header too: no status badge except Draft.
- **No result on the page.** To see who won you must open the run; the page shows setup and a run list but not the leading model, its score or cost.
- **Too many equal actions.** Header: View latest results (primary), Run again, ⋯ (Copy to new benchmark, Archive, Delete); setup card: Copy and edit (the same copy again); watch card: another primary. Delete uses the browser's `confirm()`.
- **Order.** Setup (what you configured, rarely changed) comes before what happened (runs) and what's next (approval, watch).
- **Styles.** Hand-written `slate`/`gray`/`sky` panels, run list, archived banner, error box and ⋯ menu (22 places); the ⋯ menu is a `<details>` with ghost buttons instead of the shared `.menu-panel`.
- **Dashboard link bounce.** Recent activity lists run records by id, so its links open `/benchmark/<runId>` and redirect to the run; link runs straight to their results.

**Plan:**
- [x] **Status header.** Name, then one status badge from the same rules as the list's next step (Draft, Running, Awaiting approval, Changes requested, Approved, Watching, Run failed), and one line of facts: "2 models · Chat Assistant — Sample v1 · 1 run · updated 19h ago".
- [x] **"Where it stands" panel first** (`.panel--accent` when something waits on the reader, `.panel` otherwise), one state at a time:
  - Awaiting approval: the proposed model and tier, who proposed it and when, **Review** (approvers) or "Waiting for an approver" (proposer), linking to the run's approval.
  - Changes requested: the note and **Open results**.
  - Approved: the model, tier, date, and the watch switch (the current watch card, folded in).
  - Results, nothing proposed: the leading model with its score and cost, **Review results** (primary).
  - Running: progress and Cancel (today's "Current run" card, restyled).
  - Draft: what's missing and **Continue setup**.
- [x] **One primary action** per state (in that panel); the header keeps **Run again** (secondary) and ⋯ (Copy to new benchmark, Archive/Restore, Delete). Drop the setup card's duplicate "Copy and edit". Delete and discard ask in a new shared `ui/ConfirmDialog.svelte` (listed in the coding standards) in place of the browser's `confirm()`.
- [x] **Order:** Where it stands → Run history → Setup (collapsed to a two-line summary with **Show setup** on phones).
- [x] **Shared styles:** `.panel`, `.badge--*`, `.notice--*`, `.menu-panel`/`.menu-item`, role colours; the run list as `divide-line` rows like the project lists.
- [x] **Dashboard activity:** a run record links to `projectBenchmarkRunResults(project, definition, run)` and is titled with its benchmark's name (`notifications.ts`, test).
- [x] Runbook 08 (benchmarks) updated for the page layout.
- [x] Checks: vitest, svelte-check (≤56), astro check; browser at 1440px and 375px, light and dark, for awaiting approval (this project), a draft (Another project), and an archived benchmark.

**Review (built):**
- `benchmark-standing.ts` (`benchmarkStanding`, `STANDING_BADGE`; 6 tests) gives the header badge and the panel. It reads the proposal from the benchmark and its runs with `pendingProposal`, as the list does, so "text gen model" now reads Awaiting approval on both.
- "Where it stands" panel: one state, one main action; `.panel--accent` only when the next step is the reader's (draft, failed, changes requested, results to choose from, never run). Awaiting approval links to the run with **Open the proposal**; the page does not know whether the reader may approve, so it says who reviews instead of offering Approve.
- The watch panel shows once a model is approved, or when a drift alert link (`?driftAlert=`) is followed, since that panel opens the alert.
- Header: Run again (secondary) and ⋯ (`.menu-panel`; items close the menu). Delete/discard use the new `ui/ConfirmDialog.svelte` (native `<dialog>`, listed in the coding standards). Every completed run has **View results**; "Copy and edit" moved into the Setup heading.
- Setup stays a full panel at the bottom on phones too (folding it behind "Show setup" saved little once it moved last).
- Dashboard activity: run records link to `/benchmark/<definition>/runs/<run>` (test added).
- Checked in the browser: awaiting approval and a draft at 1440px; 375px dark with no horizontal scroll; ⋯ menu; delete and discard dialogs opened and cancelled (nothing deleted); dashboard activity links. Not seen live: approved, watching, running, failed and archived states (no such benchmark here); covered by the state tests.


# Dashboard: what needs you first, true numbers, shared look (2026-12-18, built)

**Review findings (`/app`, `src/components/app/DashboardView.svelte`, `GET /api/orgs/<org>/dashboard`):**
- **Nothing tells you what to do.** The page opens with three count cards (Projects, Model Collections, Team Members) that take a whole phone screen, then recent projects, then a notifications list. Approvals waiting, answer changes, failed runs, comparisons without a model choice: none of it shows here, though the Projects page now works it out.
- **Wrong counts.** "Projects 3 · 5 benchmarks" and "Composer check (test) · 4 benchmarks" (its tab says 2): the API counts runs as benchmarks from the team-wide list and leaves out comparisons and watches, the bug fixed on the Projects page and switcher. Recent-project links use `getProjectResumeUrl` ("Another project" opens a benchmark draft wizard).
- **Dead-end links.** A drift notification for a model-choice watch has no benchmark, so it links to the Projects list instead of the project's Watches.
- **Two feeds.** "Notifications" here is a different list from the bell (`/api/orgs/<org>/notifications`): different items, no read state, and the bell's are the ones people act on.
- **Leftovers.** The API returns `monitoringProjects` and `driftAccess` nobody reads, counts datasets it never shows, and logs the whole response at info (plan usage included). `InProgressProjectsStrip.svelte` is no longer used. "Team Members" counts the whole organization's members. "Active Team: General" repeats the team picker beside it. The empty-org "Getting started" card is just a link to Projects.
- **Styles.** Hand-written `slate`/`gray` cards and skeletons, decorative purple/sky/amber icons; the recent-project tiles turn light grey in dark mode.

**Plan:**
- [x] **Needs you first.** Move the Projects page's "Needs you" panel into `src/components/find/NeedsYouPanel.svelte` and put it at the top of the dashboard, fed by `loadProjectSummaries` (same items, same links, five then "Show all" to `/app/projects?filter=attention`). When nothing waits, one quiet line: "Nothing needs you right now."
- [x] **Recent projects.** The five most recently active projects as compact rows with the cards' facts line and status badge, linking to each project's home; "All projects →". Same data, so the numbers match the tabs.
- [x] **Recent activity.** Keep a short list (5) under its honest name, with links that land: drift alerts on the project's Watches (or the benchmark when there is one), completed benchmarks on their results. "See all" opens the bell's list. Shared relative-time helper instead of the two copies.
- [x] **Counts row, smaller.** Replace the three big cards with one `.stat` row: projects, comparisons, watches, organization members (when allowed). Drop Model Collections here (it stays in the sidebar).
- [x] **Empty organization.** A proper first-run panel: "Create your first project" (primary button to New project) and one line on what a project is, instead of the Getting started link.
- [x] **API clean-up.** The dashboard API returns only notifications and plan usage; drop the project stats, `monitoringProjects`, `driftAccess`, the datasets count and the info log of the whole body. Delete `InProgressProjectsStrip.svelte`, and `RecentlyUpdatedProjectsStrip.svelte` once replaced.
- [x] **Styles.** Shared classes only (`.panel`, `.stat`, `.badge--*`, `.link`, role colours); title "Welcome back, <name>" without the team line. Plan usage stays at the bottom for billing viewers.
- [x] Docs: runbook for the dashboard (find it or note it in 06), coding standards entry for `NeedsYouPanel`.
- [x] Checks: vitest, svelte-check (≤56), astro check; browser at 1440px and 375px, light and dark, with attention items and with none, and an empty team.

**Review (built):**
- `NeedsYouPanel.svelte` is shared by the dashboard and the Projects page; both load `loadProjectSummaries`, so the dashboard's project facts and counts match the tabs (Composer check: 4 comparisons · 3 watched · 2 benchmarks, not "4 benchmarks").
- Recent projects link to the project home (not the old "resume" guess). Counts row: projects, comparisons, watched model choices, organization members (with Manage). Model Collections dropped here.
- Recent activity (5): a model choice watch's alert now links to the project's Watches (`notifications.ts`, test added). "All notifications" opens the header bell via a `ws-open-notifications` window event; the button stops the click so the bell's click-outside doesn't close it at once.
- API returns only `members`, `notifications`, `planUsage`; it no longer logs the whole body at info, and errors are logged. Removed `InProgressProjectsStrip`, `RecentlyUpdatedProjectsStrip`, `DashboardNotificationsPanel`, and helpers left without callers (`computeProjectStats`, `toProjectViews`, `formatProjectStatsSubtitle`, `getProjectResumeUrl`, `formatProjectCardSummary`) with their tests. `loadBenchmarksByProject` stays for `BenchmarkProjectPicker`.
- Checked in the browser: 1440px light and dark, 375px with no horizontal scroll, every link's target, the bell opening from "All notifications", and the Projects page's panel unchanged. Not checked: the first-run panel (no empty team to hand).


# Project switcher: same counts, same section, what needs you (2026-12-18, built)

**Review findings (`src/components/find/ProjectSwitcher.svelte`, the project crumb's menu on every project page):**
- **Wrong and thin numbers.** Each row says "N benchmarks" from the team-wide benchmark list, which returns every run as its own item and leaves out approvals without a benchmark (the bug fixed on the Projects page). Comparisons, watches and anything waiting aren't shown, so a comparison-only project reads "No benchmarks".
- **Surprising destination.** A row links to `getProjectResumeUrl`: the latest benchmark's draft wizard or a running benchmark's page (and the "latest" can be a run record), else the project home. Switching from Watches doesn't land on the other project's Watches.
- **Order:** alphabetical only; the current project sits wherever its name falls, and recently used projects aren't nearer the top.
- **Keyboard:** Tab only; no Up/Down between rows. Search starts past 6 projects (8 everywhere else).
- **Styles:** hand-written `slate`/`gray` panel, rows and skeletons; every ⋯ menu in the app hand-writes the same panel.

**Plan:**
- [x] **One loader for project summaries:** `src/lib/find/project-summaries.ts` loads projects, comparison, watch and benchmark summaries once per page (the Projects page's three requests) and builds each `ProjectCardView`. The Projects page and the switcher both use it, so their numbers match the tabs.
- [x] **Rows:** name, then the facts line ("4 comparisons · 3 watched · 2 benchmarks", or "Not started"), and an amber badge with the count of things waiting ("5 need you") when there are any. Current project first, marked; the rest by latest activity; with a search term, matches by name.
- [x] **Same section:** a row opens the other project at the section you are on: Comparisons, Watches, Benchmarks, Datasets, Settings or Prompts; from a comparison or benchmark page, its tab. A pure function `projectSectionHref(pathname, projectId)` with tests replaces `getProjectResumeUrl` here.
- [x] **Keyboard:** Up/Down move between the search box and rows, Home/End jump, Escape closes and returns focus (as now). Search past 8 projects (`SEARCH_THRESHOLD`).
- [x] **Shared menu look:** add `.menu-panel` and `.menu-item` (with `aria-current` state) to `components.css`, list them in the coding standards, and use them here and in the ⋯ menus of `ProjectWorkRow` users (Comparisons, Benchmarks lists).
- [x] Footer unchanged: All projects · New project.
- [x] Update `docs/runbooks/06-projects-and-quick-compare.md` (switcher line).
- [x] Checks: vitest, svelte-check (≤56), astro check, guards; browser at 1440px and 375px, light and dark, from Comparisons, Watches, a comparison page and Settings.

**Review (built):**
- `src/lib/find/project-summaries.ts` (`loadProjectSummaries`, plus `loadProjectSummariesOnce` for the switcher) feeds both the Projects page and the switcher; the switcher no longer uses the team-wide `loadBenchmarksByProject`, `getProjectResumeUrl` or `formatProjectCardSummary` (still used by the dashboard strip and the benchmark project picker).
- Rows show the facts line and the most urgent waiting item as a toned badge (`TONE_BADGE`; hover lists all) rather than a count, which read oddly ("1 needs you" for 5 approvals).
- `projectSectionHref` keeps Watches, Benchmarks, Datasets, Settings and Prompts (`projectSectionFromPath` only knows the four tabs); 3 tests in `routes.test.ts`.
- Opening focuses the search box, else the current project, once the list has loaded. On phones the panel is `fixed` across the screen under the crumb (it ran off the right edge when anchored to the crumb).
- `.menu-panel`, `.menu-item`, `.menu-item--danger`, `.menu-divider` in `components.css`, listed in the coding standards; the Comparisons and Benchmarks ⋯ menus use them.
- Checked in the browser: from Watches (row links to `/watches`), Settings (`/settings`), a comparison page (project home); keyboard Down/End/Home/Escape with focus back on the chevron; 1440px light and dark; 375px with no horizontal scroll; the Comparisons ⋯ menu.


# Projects page: organise the landing page by what needs attention (2026-12-17)

**Review findings (http://localhost:4321/app/projects):**
- **Counts disagree with the project tabs.** Composer check (test) shows Watches 0 (its Watches tab: 3 watching), because the card counts only approved-model watches, not model choice watches. It shows Benchmarks 4 (its Benchmarks tab: 2 open), because archived benchmarks are counted. "Model choices 4" repeats Comparisons when every comparison has a choice.
- **Nothing says where to look first.** Each card has one status badge (Awaiting approval, In progress…); answer changes to review, new models found, failed runs and changes requested don't show anywhere on the page. The card's hint covers only "Compare models" / "Choose a model".
- **Cards are mostly filler:** four equal tiles (often 0), "No description yet." on every card without one, owner initials, a gear icon. The useful facts (approved model, running now) sit below the tiles.
- **Toolbar:** Name/Recent sort; Active/Archived only appears once something is archived; no search; the "2 total · 5 benchmarks" line mixes projects with benchmarks and counts archived ones.
- **Styles:** hand-written card, tile, empty-state and skeleton colours (`slate`/`gray`) instead of `.card`, `.stat`, `text-ink*`, `border-line`.

**Plan:**
- [x] **Counts that match the tabs:** comparisons (non-archived, as now), watches = model choice watches on + approved-model watches on, benchmarks = open (not archived, not a no-benchmark decision). Add a per-project watch summary to the server: `GET /api/orgs/<org>/prompt-watches/summary?projectIds=` → `{ watching, answerChanges, newModels }` per project (drift flag and access as the project Watches tab; empty when off). One request for the page, like the comparisons summary.
- [x] **"Needs you" panel** (accent, top of the page, only when something waits): one row per item across projects, most urgent first, each linking to the right tab: approvals waiting or changes requested (→ Benchmarks), answer changes to review (→ Watches), runs failed (→ Comparisons/Benchmarks), comparisons with no model chosen (→ Comparisons). Shows the first 5 with "Show all N".
- [x] **Toolbar:** segmented filter "All · Needs attention · Archived" with counts (Archived only when there are any); sort Name/Recent; search past 8 projects. The facts line becomes "N projects" only.
- [x] **Cards, rebuilt on `.card`:** name and status badge; description only when there is one; one **next step** line (same wording and tone as the tabs: Choose a model, Awaiting approval, 2 answer changes to review, Running 3 of 21…) linking to the right tab; a single facts line ("4 comparisons · 3 watched · 2 benchmarks", zeros left out); the approved model when there is one; footer with owner and updated time. Settings stays reachable from the card's ⋯ menu instead of a bare gear. Empty projects keep "Compare models" as their next step.
- [x] Shared styles throughout (`.card`, `.badge`, `.panel--accent`, `.segmented`, `text-ink*`, `border-line`); skeleton and empty state too.
- [x] Logic in `src/lib/find/project-card.ts` (next step, attention items, counts) with tests; update its existing tests.
- [x] Update `docs/runbooks/06-projects-and-quick-compare.md` (Projects page) and `13-drift-watch.md` (the new summary route).
- [x] Checks: vitest, svelte-check (≤56), astro check, style and doc guards; browser at 1440/1024/375px, light and dark, with an archived project and a project with nothing in it.

**Review (2026-12-17):**
- **Counts fixed at the source.** The card's benchmark count came from the team-wide list, which returns each run as its own item and leaves out approvals without a benchmark (so Composer check showed 4 benchmarks, 0 watches, and no-benchmark approvals were invisible). The page now loads `benchmarks?projectIds=&includeRuns=true` (the Benchmarks tab's grouping, access-checked per project) and the new `prompt-watches/summary` route (`PromptWatchService.listByProjects` + the Watches tab's `watchSummary`). Composer check now reads 4 comparisons · 3 watched · 2 benchmarks, as its tabs do.
- **Built:** "Needs you" accent panel (most urgent first, 5 then "Show all"), filter All · Needs attention · Archived with counts (`?filter=attention` works on load), sort, search past 8, cards on `.card` with status, next step badge linking to the tab, facts line, approved model, owner · updated, Settings. `TONE_BADGE` shared from `project-tab-views.ts`. Benchmark drafts count as attention, as on the Benchmarks tab.
- **Deviation:** Settings is a small text link in the card footer, not a ⋯ menu, since it is the card's only other action.
- **Checks:** vitest 239 files / 1,705 tests (card tests rewritten, a `listByProjects` test added); svelte-check 56 (none new); astro check 0. Browser: 1440px light and dark, 375px (no sideways scroll), the attention filter and its URL.
- **Not covered:** no archived project in the dev data to see the Archived filter; the Needs you "Show all" needs more than 5 items. `ProjectSwitcher`, `InProgressProjectsStrip` and `BenchmarkProjectPicker` still use the team-wide `loadBenchmarksByProject` (runs counted as benchmarks there too).

# Project Settings tab: organise General and Prompts by purpose (2026-12-17)

**Review findings (http://localhost:4321/app/projects/6b24116c9ecfedd083e096c1/settings, /prompts):**
- General is 7 cards in a two-column grid (page ~1,860px) with no order of purpose: Workload planning (a cost estimate input) leads full width; name/description comes second; Archive sits alone half-width; Delete is a full-width card with its confirm box always open.
- The grid pairs unrelated cards side by side (Details with Compliance, Owner with Team), so the eye zig-zags and a long card leaves a hole beside a short one.
- No way to jump to a section; Owner and Workload already need `#owner` / `#workload-planning` anchors because people are linked into them.
- Save buttons behave differently: Details and Compliance save only when changed (Compliance offers Cancel); Workload planning is always enabled.
- Headings and text are hand-written (`text-base font-semibold text-slate-900`, `text-slate-500`) instead of `.section-title` / `text-ink-muted`; Delete uses its own red border and heading colour.
- Prompts: the intro is 3 lines; "New prompt" shows three times on an empty project; the list is a hand-styled `ul` with slate/gray colours; the default prompt sits in its own card away from its row.

**Plan:**
- [x] **One column of settings sections, grouped by purpose, with an index.** A sticky "On this page" list on the left from 1024px (a chip row that scrolls sideways on narrow screens), highlighting the section in view. Groups, in order:
  1. **General**: name, description, created by.
  2. **Model requirements**: Compliance (certifications, data residency), then Workload planning (expected volume for cost estimates).
  3. **People**: Owner (transfer), Team (link to manage members).
  4. **Danger zone**: Archive/Restore and Delete in one red panel, each a row (what it does on the left, its button on the right). Delete asks for the typed name only after **Delete project…** is pressed.
- [x] **Settings row layout:** each section is a `.panel` with its title and one-line description in a left column (1/3) and the form on the right (2/3) from 1024px, stacked below that. Saves sit at the bottom right of each panel.
- [x] **Same save behaviour everywhere:** Save enabled only when the section changed, with Cancel to undo; "Saved" note after success. Workload planning gets the dirty check it lacks.
- [x] **Shared pieces:** add `ui/SectionNav.svelte` (anchor list, aria-current on the section in view) and `.panel--danger` (red border, red title, dark value); list both in the coding standards' "Shared looks" table. Headings use `.section-title`, text uses `text-ink-muted`.
- [x] **Prompts:** intro to one line plus a "How prompts are used" disclosure; one **New prompt** button (header), the empty state keeps its own only when there is no header button; the default prompt shown at the top of the list as a highlighted row (accent left border, "Default v3" badge) instead of a separate card; list on the shared row look (`.card`, `divide-line`, `text-ink*`); search when more than 8 prompts.
- [x] Keep `#owner` and `#workload-planning` working (they become index anchors).
- [x] Update `docs/runbooks/06-projects-and-quick-compare.md` (settings and prompts lines) and any runbook naming moved controls.
- [x] Checks: vitest, svelte-check (≤56), astro check, style and doc guards; browser at 1440/1024/375px, light and dark, including archive/restore and the delete confirm on a throwaway project.

**Review (2026-12-17):**
- **Built:** `ui/SettingsSection.svelte` (title and description beside the form, `tone="danger"`), `ui/SectionNav.svelte` (marks the section in view, the last one at the page bottom; lands `#id` links once sections have loaded, replacing the scroll code in the Owner and Workload components), `.panel--danger`, `.section-nav`/`.section-nav-link`. All listed in the coding standards.
- **General:** General → Compliance → Workload planning → Owner and team → Danger zone, one column with the index. Every section saves only on change, with Cancel and a saved note beside the buttons; Workload planning gained the change check. Danger zone: archive and delete as rows; the typed-name confirm opens from **Delete project…** and can be cancelled.
- **Prompts:** one-line intro plus "How prompts are used"; one New prompt (header); the default is the first, accent row with its slots, newer-version notice and text behind a disclosure; "Make default" on other rows; search past 8.
- **Checks:** vitest 239 files / 1,704 tests; svelte-check 56 (the one error on the Prompts page, the `actions` snippet type, was there before); astro check 0. Browser: both pages at 1440px and 375px (no sideways scroll), dark mode, `#owner`/`#workload-planning`/`#danger-zone` links, Save/Cancel on workload, the delete confirm opening (not submitted), Make default / clear default.
- **Test data:** two prompts, "Support reply (test)" and "Apology email (test)", were added to the Composer check (test) project to check the list; its default was set and cleared again.
- **Not covered:** archive/restore and an actual delete were not run; the page is ~1,800px at 1440px (one column is longer than the old grid, but each section is now reachable from the index).

# Project tabs: organise Comparisons, Watches and Benchmarks by purpose (2026-12-17)

Same approach as the comparison page: say what needs the reader first, keep each item compact, put decisions in one accent panel, hide detail until asked. Shared classes and `ui/` controls only (AGENTS.md → "UI and styles").

**Found (1440px, project "Composer check (test)"):**
- **Comparisons:** each comparison is a ~140px card with a large green "Model choice" box and two buttons, so 3 fill the screen. Nothing says what each one needs next (choose a model, approval pending, watched). Two comparisons with the same prompt look identical. "All / With a model choice" appears only sometimes and sits apart from Active/Archived.
- **Watches:** 1,940px for 3 watches. Every watch is the full panel, with 5 cheaper models listed plus "Show all 19". A 3-line intro opens the page. Nothing summarises what changed or needs a look.
- **Benchmarks:** 2,090px; approvals take the first ~1,300px (an empty "Approved model per scenario" card, an "In review" list, then two full "Awaiting approval" cards with reason, discussion and Withdraw, then decision history), so the benchmark list starts below the fold. Pending items appear in two lists with two looks.
- **Project tabs** are hand-built links without counts, so the reader can't see where work is waiting.

**Plan:**
- [x] **Project tabs:** `.tab-list`/`.tab` with `aria-current`, plus a `.tab-count` on each tab (comparisons; watches with an alert count when something changed; benchmarks needing attention) from data the project already loads.
- [x] **Shared list row** (`ProjectWorkRow`): title, one-line subtitle (prompt or scenario), status badge, outcome column, "next step" column, updated time, ⋯ menu; the whole row opens the item. Used by Comparisons and Benchmarks; stacks on phones.
- [x] **Comparisons tab:**
  - Filter bar: one segmented control **All · Needs a choice · Awaiting approval · Watched** with counts, Active/Archived beside it, search when there are more than 8.
  - Rows instead of cards: model choice shown as "luna · GPT-5.6 Luna Pro"; next step as a badge or link (Choose a model / Awaiting approval / Approved / Watching / Running 3 of 21); run count and scenario in the subtitle so same-prompt comparisons can be told apart.
  - "View prompt and response" moves into the row's ⋯ menu.
- [x] **Watches tab:**
  - Summary row of `.stat` tiles: Watching, Answer changes to review, New models found, Last check.
  - **Needs a look** first (answer changed, new models found), then **All watches** as compact rows: choice name and model, Answer and New models switches, last result badge, credits per check.
  - A row expands in place to today's full panel (baseline, last check, Check now, settings, cheaper models). Cheaper-model lists show 3 with "Show all N".
  - Intro shortened to one line with a "How watches work" disclosure.
- [x] **Benchmarks tab:**
  - Benchmark list is the main column (Open · Needs attention · Archived, rows as above); Benchmarks/Datasets switch unchanged.
  - Approvals move to an accent **Decision** panel, right rail at 1280px and up, above the list below that, like the comparison page: approved model per scenario (one line each, or "None approved yet"), then **Waiting for approval (N)** as one merged list (benchmark recommendations and no-benchmark choices), each a row with Review.
  - Reason, discussion and Withdraw open from the row (in place); decision history behind "Decision history" link.
- [x] Page logic (filters, counts, next step, needs-attention rules) in `src/lib/find/project-tab-views.ts` with tests.
- [x] Update runbooks 06 and 13 (and the benchmark approval runbook) for moved controls; tick this list and add a review.
- [x] Check at 1440px, 1024px and 375px, light and dark; run vitest, svelte-check (58 baseline), astro check.

**Review (2026-12-17):**
- **Built:** `src/lib/find/project-tab-views.ts` (next step, filters, search, watch attention and summary, tab counts; 10 tests) and `project-tab-counts.ts` (one cached load per project per page). `ProjectTabs` uses `.tab-list`/`.tab` with counts (amber for things that need a look); Benchmarks/Datasets and General/Prompts are a segmented control. `ProjectWorkRow`/`ProjectWorkRows` replace `ProjectWorkCard`/`ProjectWorkOutcome` (deleted).
- **Comparisons:** rows with model choice and next step (linked: choose → the comparison's choice, approval → Benchmarks, watching → Watches); filter with counts; search past 8; chosen answer from the ⋯ menu. Loads watches and approvals beside the list; either failing still shows the list.
- **Watches:** 4 stat tiles, "Needs a look" then the rest; each watch a row with both switches, opening to the full panel (`ChoiceWatchPanel collapsible`, opened by default when the answer changed); 3 cheaper models before "Show all". Page 1,940px → ~900px.
- **Benchmarks:** list first, Decision panel (`ProjectApprovalsSummary`) beside it from 1280px and above it below that; Waiting for approval merges benchmark picks and no-benchmark choices (those expand in place); decision history under the list. Page 2,090px → ~1,010px.
- **Checks:** vitest 239 files / 1,704 tests pass; svelte-check 56 errors (2 fewer than before; none new), astro check 0. Browser: all three tabs at 1440px and 375px (no sideways scroll), dark mode on Benchmarks; filters, watch details, approval expand.
- **Not covered:** tab counts cost one extra small request each for comparisons summary, watches and benchmarks per page view. Approved-model watches keep their full panel (none in the test project to check). Running comparison rows not seen live.

# App-wide styles: one look for every page (2026-12-17)

Goal: every page uses the comparison page's surfaces, colours and controls from shared classes, so a new page cannot drift.

**Found:** `components.css` has `.card`, `.badge--*`, `.btn--*`, `.tab`, `.chip`, `.page-title`, `.form-*`, but adoption is partial (`.tab` used once, 7 hand-built tab lists; `.page-title` used once while h1s come in 8 variants). No shared class for tinted panels, section labels (112 hand-written, 6 variants), segmented toggles (38 sites, two looks), switches, notices (~70 boxes, 12+ variants), progress bars or stat tiles. Status colours mix emerald/green, red/rose, sky/blue; 112 buttons skip `.btn`; `.card-footer` is defined twice.

**Decisions (2026-12-17):**
- The comparison page (`/app/projects/:id/compare/:matchId`) is the visual reference: purpose-tinted surfaces, underline tabs with count pills, white-on-grey toggles, switches for on/off settings, pinned action bars.
- Surfaces by purpose: white card for content, grey (`slate-50`) panel for context such as the prompt, brand-tinted panel with a left accent for the decision or primary next step, amber/red/emerald/sky only for status.
- Status colours: success emerald, warning amber, danger red, info sky. No green, rose or blue for status.
- Page titles: one style, 24px semibold with tight tracking (the comparison header), replacing the 8 current h1 variants.
- Looks live in `components.css` classes; only controls with behaviour (Tabs, Switch, SegmentedControl) become Svelte components in `src/components/ui/`.
- Every UI change reuses these first; a new shared class is added to `components.css` (and listed in coding standards) before a page uses it. Standing rule in `AGENTS.md` → "UI and styles".
- Migration order: comparison page, app pages, project/benchmark/dataset pages, admin pages last.

- [x] Tokens: surface, border and text roles in `theme.css` with dark values set once; status tones fixed to emerald / amber / red / sky
- [x] Classes in `components.css`: `.panel--muted`, `.panel--accent`, `.eyebrow`, `.page-title`/`.page-meta` (one h1 style), `.tab-count`, `.segmented`, `.notice--*`, `.meter`, `.stat`, `.kbd`; remove duplicates
- [x] Shared Svelte controls where behaviour matters: `Tabs` (ARIA keys), `Switch`, `SegmentedControl` in `src/components/ui/`
- [x] Move the comparison page onto them first (it is the reference)
- [x] Migrate app pages: dashboard, registry, collections, spend, members, teams, settings, planning, projects, benchmarks, datasets
- [x] Migrate admin pages
- [x] Guard test: fail on `green-`/`rose-`/`blue-` status colours, `role="tablist"` outside `ui/`, ad hoc h1 classes
- [x] Update `docs/00-llm-context/coding-standards.md` with the class list
- [x] Check every migrated page at 1440px, 375px and dark mode

**Review (2026-12-17):**
- **Built:** surface roles in `theme.css` with dark values set once; shared classes `.page-title`, `.page-meta`, `.section-title`, `.eyebrow`, `.panel--muted`, `.panel--accent`, `.notice--*`, `.text-error`, `.tab-count`, `.segmented`, `.switch`, `.meter`, `.stat`, `.kbd` in `components.css` (in `@layer components`, so utilities still override them); `Tabs`, `Switch`, `SegmentedControl` in `src/components/ui/`. Removed the duplicate `.card-footer` and the unused small `.page-title`.
- **Migrated:** the comparison page and watch panel first, then by script across components, app pages, layouts and feature UI: 47 page titles, 107 section labels, 66 notices, 102 green/rose/blue colours. By hand: 6 tab lists and 13 toggle groups (Spend period, registry layout, project filters and sort, comparisons filter, benchmarks list, model source and sort, feature flags, feature releases, refresh outcomes, admin spend, save to collection).
- **Guard:** `src/test/styles/shared-styles.test.ts` fails on green/rose/blue status colours and on hand-written page titles, tab lists, switches and section labels.
- **Checks:** vitest 238 files / 1,694 tests pass; svelte-check still at the same 58 errors and 45 warnings; astro check 0 errors. Browser: all 14 app pages tested have a 24px semibold title; comparison page unchanged in look; Spend, Registry, project and Watches at 1440px; Watches and comparison in dark mode; Spend at 375px with no sideways scroll.
- **Not covered:** admin pages were migrated but not opened (this account is not a superadmin). Filter chips with counts in the admin model registry keep their own look. Multi-select chips and selectable rows were left as they are.

# Comparison page: structure by purpose (2026-12-17)

`/app/projects/:id/compare/:matchId` mixed five jobs (context, review, results, decision, history) in identical white cards, ~1,430px tall, with the ranking collapsed and ~8 actions always visible. `QuickCompareResults.svelte` is 1,776 lines.

**Plan:**
- [x] **Page logic module** `src/lib/quick-compare-page.ts` with tests: which tabs exist, default tab (Results once all pairs are rated or a model is chosen; `#review|#results|#history` wins), leaderboard rows (ranked then not yet compared, preference rate), status badge, vote shortcut keys.
- [x] **Split the component:** `ComparisonHeader`, `ComparisonPromptPanel`, `ComparisonReview` (panes, gallery, vote bar), `ComparisonLeaderboard`, `ComparisonDecisionPanel`, `ComparisonRunHistory`. `QuickCompareResults` keeps data loading, API calls and the edit-and-rerun flow.
- [x] **Header:** status and "Mock run" badges, one meta line (scenario · models · run · time), "Leading" chip opening Results, "Chosen" chip jumping to the decision panel. Edit and rerun + ⋯ (Archive, Delete) unchanged.
- [x] **Tabs** Review / Results / History (History only with earlier runs), WAI-ARIA tabs with arrow keys, saved in the URL hash.
- [x] **Surfaces by purpose:** prompt on a slate-50 context panel above the tabs; review area white; decision panel tinted with a brand left edge, sticky on the right at ≥1280px, stacked below the tabs otherwise; chosen model in emerald.
- [x] **Controls:** Side by side | All responses segmented toggle; sync scroll and blind review as inline checkboxes; leaderboard with preference bars, Leading/Chosen badges, Compare and Choose per row; watches as switches (also on the Watches tab, same component); approval as a status badge; vote bar pinned at every width with a progress bar and A/B/T/P shortcuts (N for next pair); prompt preview expands in place.
- [x] **Checks:** unit tests, svelte-check/astro check unchanged; browser: completed, blind review, voting with keys, tabs + hash, choice dialog from a leaderboard row, watches on/off, a running comparison, phone width, dark mode.

**Review (2026-12-17):**
- **Built:** `QuickCompareResults.svelte` went from 1,776 to about 1,250 lines; it keeps loading, API calls, the two dialogs and edit-and-rerun. New: `ComparisonHeader`, `ComparisonPromptPanel`, `ComparisonReview`, `ComparisonLeaderboard`, `ComparisonDecisionPanel` (now owns the benchmark-draft and approval lookups), `ComparisonRunHistory`, and `src/lib/quick-compare-page.ts` (14 tests). `ChoiceWatchPanel` uses switches, so the Watches tab changed the same way.
- **Checks:** vitest 237 files / 1,689 tests pass; svelte-check still reports the same 58 errors and 45 warnings, and astro check reports 0 errors. Browser at 1440px: opens on Results when a choice exists, `#review` opens Review, A voted and N moved to the next pair, Choose on a row opens the dialog on that model (Run 1, current), New models switch on ("Watching") and back off, blind review hides Results, Decision and the header chips, prompt expands in place, all-responses grid. Phone: tabs, 2×2 pinned vote bar, ranking table scrolls inside its card. Dark mode checked. Running/queued state not exercised live (it reuses the old status grid unchanged).
- **Test data:** two keyboard test votes ("A is better", GPT-5.6 Luna Pro) were added to the local "tezt chat" comparison.

# Project page: one sidebar, icon rail, breadcrumb switcher (2026-12-17)

Review of `/app/projects/:id` found two sidebars: the app nav and a 300px project list that only picks a project, which the breadcrumb and the Projects page already do.

**Plan:**
- [x] **Remove the project sidebar** (`ProjectSubNav`, its mobile drawer, `PROJECT_NAV_*` storage and boot-script line). `ProjectListPanel` loses its sidebar-only `embedded` prop.
- [x] **Breadcrumb switcher:** "Projects" stays the link back; the project crumb becomes the existing (unused) `ProjectSwitcher` with a `breadcrumb` variant: search, current project marked, New project, All projects. Keyboard: Escape closes and returns focus.
- [x] **Nav icon rail by default (lg+):** 64px of icons; expands over the page (no reflow) on hover after ~150ms, collapses ~300ms after the pointer leaves; expands on keyboard focus. Group headings turn into dividers in the same space so icons don't jump. A "Keep sidebar open" pin at the bottom restores the full-width labelled sidebar, saved per browser (`wisestack-rail-pinned`). Removes "Hide labels", the hint text and the tooltips. Phones keep the drawer.
- [x] **Tab row:** the "Advanced" badge on Benchmarks used `badge--neutral` (slate-100), the same colour as the project canvas, so it read as a stray label; it gets an outline instead. Settings moves to the right end of the row. The row scrolls sideways instead of wrapping.
- [x] **Content width:** project pages cap at `max-w-6xl`, centred.
- [x] **Rename:** title pencil gets a visible colour and a "Rename project" tooltip.
- [x] **Active/Archived** becomes a segmented control like the "All / With a model choice" filter below it.
- [x] **Checks:** tests, tsc, svelte-check; browser at 1440 and phone width, rail hover/focus/pin, switcher.

**Review (2026-12-17):**
- **Built:** `ProjectSubNav` is deleted; the shell (`FindModelsShell`) puts the project in a `max-w-6xl` column. The breadcrumb's project crumb is `ProjectSwitcher` (rewritten; it was unused): the name opens the list on the project page, and on nested pages the name links back while a chevron opens the list. Search appears above 6 projects; archived projects are left out except the current one. The app nav (`AppLayout.astro`, `base.css`) is a 64px rail on desktop that opens to 224px over the page (150ms in, 300ms out, at once on keyboard focus, Escape closes); "Keep sidebar open" pins it (`RAIL_PINNED_KEY`, restored before first paint by the boot script). The old "Hide labels" button, hint, tooltips and their storage keys are gone. Tabs sit on one scrolling line with Settings at the right end. Active/Archived is a segmented control; the rename pencil is darker with a tooltip.
- **Checks:** vitest 236 files / 1,675 tests pass. svelte-check still reports 58 errors, the same as before the change. Browser (1440px): rail expands on hover and collapses on leave, expands on keyboard focus and Escape closes it, pin persists across page loads and unpin restores the rail; switcher opens, Escape closes it and returns focus; nested breadcrumb (Watches, Settings) shows the link and chevron; dark mode panel and dividers. Phone (375px): drawer with labels and no pin, tabs scroll sideways, breadcrumb switcher fits.
- **Follow-up (same day):** the new-project page no longer shows the project list beside the form (`ProjectFlowFrame` deleted). That left the Projects page grid as the only list, so `ProjectListPanel` lost its sidebar "rows" layout and `ProjectListRows` is deleted. Tests and svelte-check unchanged (1,675 pass; 58 errors as before).
- **Follow-up (same day, user report):** going from "New project" to the new project's page moved the content, because project pages had their own grey, centred `max-w-6xl` canvas with `<main>`'s padding turned off. Removed `projectShell` (11 pages), the canvas wrapper and `.project-canvas`, so every app page uses `<main>`'s padding, width and background. Measured at 1440px: the first heading starts at x=96, y=89 and content ends at 1408px on the Projects page, New project, Registry and 12 project pages (overview, watches, settings, prompts, datasets, benchmarks, new benchmark, benchmark, run results, compare new, comparison). Tests 1,675 pass; svelte-check 58 and astro check 0 errors, unchanged.
- **Note:** people who had pressed "Hide labels" before lose that setting, which no longer matters because icons are now the default. People who relied on labels always showing must pin once.

# API rate limit (2026-12-17)

`apiRateLimitPerMinute` (per org: superadmin override, else plan, else platform default 60) is shown and editable in Admin → Tenants, but nothing enforces it. The old per-process limiter was deleted because it couldn't work across web replicas.

**Plan:**
- [x] **What counts:** requests authenticated with an organization's API keys (bearer `wsk_…`), all keys of an org together, including `/api/mcp` and `/api/a2a`. Browser sessions (cookies) are not counted: one page makes many calls, and the setting is about programmatic access. Sign-in attempts already have their own limit (better-auth, `rateLimits`).
- [x] **Counter shared by every web replica:** collection `apiRateLimits`, one document per org per minute (`_id: "<orgId>:<minute>"`), `$inc` with upsert, removed by a TTL index on `expiresAt` (migration 047). Fixed one-minute windows: simple, atomic, and a burst can at most reach twice the limit across a window edge.
- [x] **Once per request:** `requireAuth` runs up to three times per request (suspension guard, benchmarks guard, route). The decision is stored in the request context, so a request counts once.
- [x] **Over the limit:** `429` `{error, code: "RATE_LIMITED"}` with `Retry-After` (seconds to the next minute). Every API-key response carries `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` (set by `src/middleware.ts`).
- [x] **The limit itself** is read through `SystemConfigService.getConfigForOrg` and cached per process for 30 s, so a change in Admin applies within 30 s. If the counter can't be reached, the request goes through and the error is logged (fail open), so a database hiccup doesn't block every integration.
- [x] **Tests:** the counter (limit, reset next minute, separate orgs, concurrent requests), once per request, the 429 and headers through `requireAuth`, cookie sessions untouched.
- [x] **Docs:** new runbook 20 (API keys and the API rate limit), the API key and system config module docs, external agent access, the review here.

**Review (2026-12-17):**
- **Decision (user):** only API-key requests count, all keys of an org together. People using the web app are not limited.
- **Built:** `src/lib/modules/api-key/api-rate-limit.ts`. `requireAuth` counts each API-key request once (the decision is kept in the request context, because a request authenticates up to three times). The count is one `$inc` per org per minute in `apiRateLimits`, which every web replica shares; migration 047 adds the TTL index. Over the limit the answer is `429 RATE_LIMITED` with `Retry-After`. Every API-key response carries `X-RateLimit-Limit/Remaining/Reset`, added in `src/middleware.ts`. The limit is read through `getConfigForOrg` and cached for 30 s. If the counter fails, requests go through and an error is logged.
- **Checks:** 8 new tests (window and reset, separate orgs, 25 requests at once, TTL index, limit and cache, once per request with 429 and headers, browser sessions not counted, fail open). Full suite: 236 files, 1,674 tests pass. tsc is clean; svelte-check holds at 58.
- **Live (dev, Org 1, default 60/min):** migration 047 applied. With a temporary key, requests 1–60 answered 200 with `X-RateLimit-Remaining` counting down 59…0, and requests 61–62 answered 429 with `Retry-After: 55`. A browser-session call got 200 and no rate-limit headers. The temporary key was deleted; its count expires by itself.
- **Known limits:** fixed windows allow up to twice the limit across the turn of a minute. A limit change takes up to 30 s per web process.

# Projects, simple first: Compare Models → Watch → Benchmark (plan, 2026-12-17)

**Goal:** a new user can do the simple thing first (compare models on one prompt) and grow into the
advanced things (watching a choice over time, then benchmarking on a dataset) without the page making
everything look mandatory. Three layers, each built on the one before ("onion"):

| Layer | What the user does | Effort | Exists today |
| --- | --- | --- | --- |
| 1. **Compare Models** | One prompt (+ optional attachments) → several models, filtered by capability → read results → **pick a model and name the choice** | One screen | Yes, as "Quick Compare" under the Shortlist stage |
| 2. **Watch** (on a named choice) | a) **Drift check**: re-run the prompt on the chosen model on a schedule and flag changes. b) **New model watch**: flag newly released models with similar capabilities | One toggle each | Only for approved *benchmark* models; registry + `new_model` alerts exist in `drift-scanner.ts`, no prompt re-run |
| 3. **Benchmark** (advanced) | Dataset of prompts + expected answers → run against models → review → approve | Guided workflow | Yes (Benchmark, Decide, Monitor, Datasets) |

## What the review found (live page + code)

1. **The simple action is buried.** Overview opens with a 7-step "Next steps" checklist (create → default
   prompt → shortlist → dataset → benchmark → recommendation → approve + drift). The Quick Compare a user
   actually ran sits at the bottom under "All work"; starting a new one is behind a "New…" menu.
2. **Everything reads as one mandatory journey.** The stage bar is Overview · 1 Prompt · 2 Shortlist ·
   3 Benchmark · 4 Decide · 5 Monitor · Datasets. A user who only wants to compare models is told they
   are "2 of 7 done", and the project cards on `/app/projects` say the same.
3. **The first step is gated.** Shortlist is locked until a default prompt is set
   (`project-stages.ts`), and the primary button says "Next step: Set a default prompt", yet Quick
   Compare already lets you type or pick any prompt.
4. **Too many words for one idea.** Quick Compare / Shortlist / "Preferred" / winner / recommendation /
   approved model all describe "the model I picked".
5. **Watching is only at the end.** Drift watch hangs off an *approved benchmark* (`BenchmarkDriftWatchConfig`,
   `driftWatchSnapshots.benchmarkId`), so it needs a dataset and an approval first.
6. **Bug:** the URL under review (`/app/projects/6b23ddf89ecfedd083e096ad`) shows "Project not found" with
   Retry, but still renders the header as "Project" and the full stage bar with links. A missing project
   should show a not-found state with a link back to Projects and no stage nav. (Not in this org/team, or
   deleted; check which before fixing.)

## Target experience

**Project page (was Overview)** = the project's model comparisons.

- Header: project name, then one primary button **Compare models**. Secondary: **Benchmark** (labelled
  Advanced). No checklist, no "x of 7".
- Empty project: the Compare Models composer inline, not a link to it. Short line underneath:
  "Choose a model, then watch it for changes or benchmark it on a dataset."
- With comparisons: a list of comparison cards — name, prompt excerpt, models run, the named choice
  (if any), watch status (Drift check on · last checked · alerts), updated. Filter: All / With a choice / Watched.
- Hints appear only when they are the next layer for *that* item, never as a global to-do:
  a comparison with no model choice → "Choose a model"; with a choice and no watch → "Watch for changes";
  a team with 3+ watched choices and no benchmark → one dismissible "Test on a dataset" hint.

**Tabs** (replace the numbered stage bar): **Comparisons** · **Watches** · **Benchmarks** (Advanced) · Settings.
Prompt library and Datasets move inside the flows that use them: pick or save prompts in the composer
(managed under Settings → Prompts); datasets inside Benchmarks. Decide and Monitor fold into the benchmark detail page and the Watches tab.

**Compare Models composer** (one screen, replaces the two-step wizard):
prompt (type, or pick from the project's prompts; template slots when picked) · optional context ·
attachments · models. The model list is pre-filtered by the system (attachment type → vision/PDF,
output type, context length) and by user capability chips; 3–4 recommended models pre-selected; cost
estimate beside Run. Optional comparison name (defaults to a prompt excerpt).

**Results → named choice:** the results page keeps side-by-side outputs, votes and cost. "Choose this
model" asks for a **choice name** (required, e.g. "Support apology email") and an optional note. A
comparison can have one current choice; changing it keeps history. After choosing, the result page shows
the Watch panel (below) right there.

**Watch panel** (on a comparison with a choice, and on an approved benchmark):
- **Drift check** — toggle + schedule (daily/weekly) + sensitivity (similarity threshold) + an optional
  "Also judge with an LLM" switch that shows its extra credits. Re-runs the same prompt and attachments on
  the chosen model only, compares with the baseline output, and also reports registry changes
  (price, deprecation, capability) that the scanner already detects. Shows est. credits per check.
- **New model watch** — toggle. Flags models added to the registry that pass the same capability
  filters and are within a price/quality band. Alert only: the user starts a comparison from the alert
  (prefilled with the new model and the choice). Shown as "Coming soon" until phase 4 ships.

**Watches tab:** every watch in the project (from comparisons and benchmarks): name, source, kind,
schedule, last check, open alerts, on/off. Alerts open a diff view: baseline vs latest output.

**Benchmarks (advanced):** unchanged engine. Entry points: the Benchmarks tab, and "Benchmark this choice"
on a named choice (pre-fills prompt and models, asks for a dataset). Keep its own guided steps
(dataset → models → run → review → approve) on the benchmark pages, where the checklist belongs.

## Data and backend changes

1. **Named choice on a comparison** (`quickCompares`): reuse `winnerInferenceId` / `winnerRunId` /
   `winnerModelId`; add `choice: { name, note?, chosenBy, chosenAt }` and `choiceHistory[]`. Setting a choice
   without a name is a 400. Migration: existing winners get `name = comparison name ?? prompt excerpt`.
2. **Watches generalized off benchmarks.** Add `source: { kind: "benchmark", benchmarkId } | { kind: "comparison", comparisonId, runId }`
   to `driftWatchSnapshots` and `driftAlerts` (migration fills `kind: "benchmark"` from `benchmarkId`), plus
   a small `watches` record per source holding `driftCheck: { enabled, schedule, sensitivity }` and
   `newModels: { enabled, filters }`. Benchmark `driftWatch` config is read through the same shape so the
   Watches tab lists both.
3. **Prompt drift check job** (`drift_prompt_check`, queued like `quick_compare`): runs the stored prompt,
   context and attachments on the chosen model only, once (reuses `model-run.ts`), stores the output as a
   run on the comparison (marked `trigger: "drift_check"`), compares it with the baseline run. Comparison
   method: exact/normalized match → embedding similarity under the watch's threshold (default) → LLM judge
   ("same meaning and quality?") only when the user turned it on, charged as extra credits. Alert type `output_changed`; registry diffs reuse existing alert types.
   Charges credits like a one-model Quick Compare, honours `maxCreditsPerRun`, refunds on failure.
4. **Scheduler:** `runDueDriftScans` also picks comparison watches (same lease, same daily/weekly rule).
5. **New model watch:** reuse the scanner's `new_model` detection with the comparison's capability filters
   (`categoryId`, capability chips, attachment type) as the requirements instead of benchmark requirements.
6. **Flags and roles:** comparison watches sit behind `enableDriftMonitoring` like benchmark watches; same
   `drift.view` / `drift.configure` permissions. Comparisons stay team-scoped as today, so teams can keep
   many comparisons per project.

## Phases (each one shippable on its own)

### Phase 1 — Simplify the project page (UI only; one summary count added)
- [x] Not-found project: server check on every tab page (`project-page-guard.ts`), 404 with "Project not found", no tabs
- [x] Rename in UI: "Quick Compare" → "Compare models" / "comparison"; "Preferred/winner/preference" → "Model choice"
- [x] Overview becomes the Comparisons list with a **Compare models** primary button; empty state explains the three layers
- [x] Tabs: Comparisons · Watches · Benchmarks (Advanced: Benchmarks, Approvals, Datasets) · Settings (General, Prompts); no numbered stages, no locks
- [x] Default prompt no longer gates anything; prompt library at `/prompts` under Settings
- [x] Retired the 7-step checklist, the stage bar, and the old overview's activity helpers (dead code)
- [x] Project cards: Comparisons, Model choices, Watches, Benchmarks counts and one hint; summary API counts comparisons with a choice
- [x] Routes: `/shortlist/*` → `/compare/*` or the home, `/prompt` → `/prompts`, `/monitor` → `/watches` (301). `/decide` and `/datasets` keep their URLs (emails link to `/decide`)
- [x] Runbooks 06 and 13; route, tab and card tests; browser check

**Changed from the plan above:** the inline composer on an empty project moves to Phase 2 with the one-screen composer
(the current wizard is a full page); the header has no secondary Benchmark button, because the Benchmarks tab already
carries the Advanced label.

**Review (2026-12-17):** done, not committed. 203 tests pass in `src/lib/find` and docs; 68 in Quick Compare, projects and
`components/find`. svelte-check total 64 errors (was 65); the ones in changed files are the older kinds (Snippet type
mismatch, `archivedAt`, `TrialUpdate`). In the browser (dark, desktop and 375 px): the reviewed URL returns 404 with
"Project not found"; Comparisons home, Watches empty state, Benchmarks → Approvals, Settings → Prompts; `/monitor`,
`/prompt`, `/shortlist/new` redirect; cards show live counts ("Model choices 1" from the new aggregate) and "Choose a
model". Not seen live: the empty-project state (no empty project here), and light mode (the app's saved theme is dark).
No repository test covers the new `withChoice` count. Admin, billing and marketing pages still say "Quick Compare"
(spend category names); left for a separate pass.

### Phase 2 — One-screen Compare Models and named choices
- [x] Merge the wizard's prompt and models steps into one screen; system capability pre-filter from attachments and output type
- [x] Multiple attachments: up to `maxQuickCompareAttachments` files (default 10) and `maxQuickCompareAttachmentsTotalMb` in all (default 100), set in system configuration (product answer, 2026-12-17)
- [x] "Choose a model" with a required choice name; `choice` + `choiceHistory` on `quickCompares`; migration 045 for existing winners and attachments
- [x] Comparison cards show the choice; filter "With a model choice"
- [x] Inline composer on an empty project (moved from Phase 1)
- [x] Unit tests for the choice rules (blocker text per lessons 2026-12-09); runbook 06

**Review (2026-12-17):**
- **Rules:** shared in `src/lib/quick-compare-rules.ts` (attachment limits, choice name and note), used by both the UI and the service.
- **Limits:** `resolveAttachmentLimits` reads them org → tier → global, falling back to `PLATFORM_DEFAULTS` (also seeded in 003). The service checks the count before looking up any file, then the total size, all before charging. Repeated file ids count once.
- **Model choice:** `setWinner` needs a name; the winner API answers 400 without one. Choosing again pushes the earlier choice to `choiceHistory`.
- **Compatibility:** the single `attachment` field and the job payload's `attachmentFileId` are gone, not kept as fallbacks (nothing is deployed; see lessons 2026-12-11). Migration 045 converts stored documents.
- **One screen:** `BenchmarkModelShortlistEditor` in `quickCompareCreation` mode renders the prompt and the model picker together. "Run comparison" names what blocks it in a sentence beside it, and pressing it focuses the field to fix. The empty project home renders the same composer (`embedded`).
- **Checks run:**
  - vitest `src/lib`, `src/components`, `src/test/docs` and `src/test/modules/quick-compare`: all pass. New tests cover the limits, choice names and history, and migration 045.
  - svelte-check: 64 errors, the same as after Phase 1.
- **Browser (dark, 800×600):**
  - The one-screen composer shows the prompt, Attachments ("Up to 10 files, 100 MB in all"), then Choose models.
  - Two PNGs uploaded and listed as "2 of 10 files", and stayed after a reload (draft).
  - The choice dialog refused an empty name with the reason shown. Saving "Outage apology emails" showed it on the results page and on the project home.
  - A new empty project ("Composer check (test)") opens on the composer.
- **Not checked:**
  - A live run with attachments (the service tests cover create, rerun and the limits).
  - Light mode and 375 px for the new pieces.
  - The local dev database has not been migrated, so older winners show the model name until migration 045 runs.

### Phase 3 — Drift check on a named choice
- [x] `source` on alerts + migration 046; `driftPromptWatches` record; Watches tab listing model choice and approved model watches
- [x] `drift_prompt_check` job, baseline compare, `output_changed` alert with a baseline-vs-latest diff view
- [x] Scheduler picks comparison watches; credit charge, cap and refund
- [x] Watch panel on the comparison results page (the approved model panel stays as it is: see Deferred)
- [x] Tests: job, scheduler, alert dedupe, refunds; runbook 13 (drift watch) and 06

**Build notes (2026-12-17):**
- **Watch record:** `driftPromptWatches`, one per comparison. It holds the chosen model, the prompt, context and files, the baseline answer (the chosen output) with its cached embedding, a similarity threshold (default 0.85) and the last check.
- **Similarity model:** new platform model use case `driftSimilarity` ("Similarity", embedding models only). It resolves org → superadmin → automatic default like the others.
- **A check:**
  - charges `estimateQuickCompareCredits(1)` (reason `drift_monitor`, referenced by check id), then queues `drift_prompt_check`;
  - the worker runs the chosen model once, embeds the baseline and the new answer, and takes their cosine;
  - below the threshold, it raises an `output_changed` alert, deduplicated per watch and baseline;
  - a failure refunds the charge.
- **Alerts:** gain `source` (`benchmark` | `comparison`), `quickCompareId`, `promptWatchId` and `outputComparison`; `benchmarkId` becomes optional. Migration 046 stamps `source: "benchmark"` on existing alerts and adds indexes. Snapshots get no `source`: a comparison's baseline lives on its watch.
- **Scheduling:** each org's due drift scan also queues checks for its enabled comparison watches. It skips a watch whose last check is still running, or whose cost is above `maxCreditsPerRun`.
- **UI:**
  - a watch panel under Model choice on the results page: turn on/off, threshold, Check now, last result, accept the new answer as the baseline;
  - the Watches tab lists model choice watches above approved benchmark watches, with a side-by-side word diff for a changed answer.
- **Deferred:** the opt-in LLM judge (decision 3); one shared watch component for benchmarks (the benchmark panel stays as it is).

**Review (2026-12-17):**
- **Built:**
  - Backend: `src/lib/features/drift/workflows/prompt-check/` (schema, service, job, scheduler, HTTP helper) and four routes (comparison `watch`, `watch/check`, `watch/accept`, project `prompt-watches`).
  - Data and settings: the `driftSimilarity` platform model, the `changed-output` mock scenario, and migration 046.
  - UI: `ChoiceWatchPanel` and `OutputDiff` in `src/components/drift/`, the `word-diff` util, and a "Model choices" section on the Watches tab.
  - Turning a watch on creates the org's drift config, so scheduled scans include it.
- **Also fixed (a Phase 2 miss):** the MCP tool `set_quick_compare_winner` and its catalog entry require the choice `name`.
- **Access:**
  - Reading a watch needs `drift.view`; changing one needs `drift.configure` and `quickCompare.run`, checked with `requirePermission`, so API keys stay limited to their grants.
  - A member without `drift.view` sees no panel. With drift monitoring off, the panel says so.
- **Checks run:**
  - vitest: 176 files and 1,150 tests pass. That covers `src/lib`, `src/components`, docs, and the quick-compare, drift, platform-models, job-queue, ai-defaults, model-run, audit, system-config, projects, rbac and billing modules.
  - New: `prompt-watch.flow.test.ts` (12), `word-diff.test.ts` (4), the migration 046 test, and a Similarity model test.
  - tsc clean. svelte-check 63 errors (baseline 64), none in new files.
- **Browser (local, mock inference):**
  - Signed in as an org member: the panel shows under Model choice with "Ask someone who can configure drift monitoring".
  - A changed-answer check was queued as the org admin by script. The Watches tab then showed "Answer changed", similarity 0.33, and the word diff, and the member got an in-app notification linking to `/watches?driftAlert=…`.
  - The member gets 403 from check, accept and turn off.
- **Browser, signed in as the org admin:**
  - Accept as new baseline resolved the alert and hid the diff.
  - Check now showed "Checking…", then the panel updated itself to "Answer changed" with the diff. It charged 1 credit.
  - The threshold refuses 0.3 with its reason and saves 0.9.
  - Turning the watch off and back on keeps the baseline and the threshold.
- **Fixed during that check:** accepting used to rewrite the check's status to "same" but keep its similarity (0.33, measured against the old baseline). Now the check stays as it ran, with a new `acceptedAt` field, and the panel says "New baseline accepted".
- **Local data:** migrations 045 and 046 ran on `wisestackai_dev`, and `enableDriftMonitoring` was turned on for Org 1.

### Phase 4 — New model watch
- [x] Match rule from the comparison; `new_model` alerts from model choice watches; toggle in the watch panel
- [x] Alert only, no automatic spend; "Compare" opens a new comparison prefilled with the choice and the new model
- [x] Tests, runbook 13 and 06, browser check

**Build notes (2026-12-17):**
- **Decisions (with the user):** a new model must cost no more per token than the chosen model (decision 10), and one scan sends at most one alert per model choice, listing every new match (decision 11).
- **Where it lives:** on the same `driftPromptWatches` record, as `newModels: { enabled, since, lastScanAt?, alertedIds, found[] }`. It can be on while the answer check is off: it is free. The panel gets two parts, "Answer changes" and "New models".
- **What counts as new and matching** (`new-model-match.ts`, a pure function with tests):
  - added to `inferenceModels` after the watch was turned on (`createdAt > since`), and not already alerted for this watch;
  - active, with one of the comparison category's capabilities (`SCORING_CATEGORIES`);
  - reads images when the comparison had image files;
  - allowed by the org's model access lists;
  - blended price (input + output per 1K tokens) at or below the chosen model's. With no price on either side it doesn't match, unless the chosen model has no price.
  - The scanner's existing `new_model` logic reads the older `stagedModels` registry with project requirements, so it isn't reused; the alert type and notifications are.
- **When:** each due drift scan for the org (daily or weekly), next to the answer checks. It never spends credits.
- **Alert:** `new_model`, source `comparison`, the list in `newModels`, deduplicated by the set of models found. Each found model stays on the watch (newest 20) until it is dismissed.
- **Compare:** `/app/projects/<id>/compare/new?from=<comparisonId>&models=<chosen>,<new>` opens the composer with the comparison's prompt, context, files and category, and both models selected. Nothing runs until the member presses Run.

**Review (2026-12-17):**
- **Built:**
  - Rule: `new-model-match.ts` (pure, 5 tests). Scan: `prompt-watch-new-models.ts`, run from each org's due drift scan next to the answer checks.
  - Watch: `newModels` on `driftPromptWatches` (`since`, `reportedIds`, newest 20 `found`); `watchNewModels` and `dismissNewModel` in the service; PUT `watch` takes `{ newModels }`; new route `watch/dismiss-model.ts`; audit action `drift.prompt_watch.dismiss_model`.
  - Alert: `new_model`, source `comparison`, the matches in `newModels`; the notification is titled "New model found".
  - UI: the watch panel has two parts, "Answer changes" and "New models". Found models show 5 at a time with Compare and Dismiss. The composer takes a `prefill` (`/compare/new?from=…&models=…`) and copies the prompt, context, files and scenario.
- **Checks run:** vitest 179 files and 1,174 tests pass (4 new flow tests: no charge, once per model, dismissal resolves the alert, image reading, off and on, scheduled scan). tsc clean; svelte-check 63 errors (baseline), none new.
- **Browser (local, as the org admin):** turned the watch on; a scan (start date moved back to before the registry import) found 279 matches, sent one alert and kept 20; Compare opened the composer with the prompt and 2 models selected; Dismiss took the list from 20 to 19; Stop turned the part off.
- **Choices made while building:**
  - Found models stay listed after the watch is turned off, so they can still be compared or dismissed.
  - A found model leaves the list only when dismissed, not when compared: comparing doesn't tell the watch which model it was for.
  - The panel's Stop button can sit under the app's floating toolbar at the very bottom of a short page; it works by keyboard. Worth a look in the layout, not changed here.

### Phase 5 — Benchmarks as the advanced layer
- [x] "Benchmark this choice" and "Approve this choice" under a comparison's model choice
- [x] Approvals page folds in: its summary moves to the Benchmarks page, `/decide` redirects there
- [x] Benchmark results page owns its steps (Dataset → Models → Run → Review → Approve) and shows its decision record
- [x] Approved benchmark model's watch panel gets the model choice panel's look; its logic stays
- [x] Tests; runbooks 06, 08, 13 and the E2E scenarios (07 needed no change); browser check

**Build notes (2026-12-17):**
- **Decisions (with the user):** fold the Approvals page in (decision 12); restyle the benchmark watch panel to match, keeping its logic (decision 13).
- **Already true:** "Create benchmark" on a comparison already copies its prompt and models into a draft (`sourceMatchId`), and the benchmark results page already shows the approval panel and the drift watch panel. The Monitor URL already redirects to Watches (Phase 1).
- **Under Model choice** (results page):
  - "Benchmark this choice" replaces "Create benchmark" in "Use these results" when the comparison has a choice; it makes the same draft ("Continue benchmark setup" when one exists).
  - "Approve this choice" is the old approve-without-a-benchmark form, limited to the chosen model of this comparison. Once submitted, the section shows its review status (in review, changes requested, approved) with a link to Benchmarks.
- **Approvals page:** its summary (approved model per scenario, in review, ready to decide) becomes `ProjectApprovalsSummary.svelte` at the top of the Benchmarks page. The project's decision history sits collapsed under it. `/decide` redirects (301) to the Benchmarks page; the "Approvals" sub-tab goes. Notification links that pointed at `/decide` point at the benchmark's results page.
- **Benchmark steps:** `benchmark-steps.ts` (pure, tested) works out Dataset → Models → Run → Review → Approve from the benchmark (done, current or to do, each with a link). It replaces the generic project journey stepper on the results page. The results page also gets the benchmark's own decision record (`DecisionDetailView`).
- **Watch panel:** `DriftWatchPanel.svelte` gets the same frame as `ChoiceWatchPanel`: a "Watch for changes" title, a status chip, the same button styles and wording. Settings, checks and API calls don't change.

**Phase 5 review (2026-12-17):**
- **Built:**
  - Under Model choice: "Benchmark this choice" (same draft as "Create benchmark", which now shows only without a choice) and "Approve this choice" (`ApproveChoice.svelte`, the old approve-without-a-benchmark form limited to the chosen model). After submitting, the section shows "waiting for approval", "changes requested" or "approved", with a link to approvals.
  - Approvals: `ProjectApprovalsSummary.svelte` heads the Benchmarks page (approved per scenario, in review, ready to decide, collapsed decision history). `ProjectDecidePage.svelte` and the "Approvals" sub-tab are gone; `/decide` redirects (301) through `legacyProjectStageHref`, and decision notifications for approvals without a benchmark link to the Benchmarks page.
  - Run results: `BenchmarkSteps.svelte` (from `benchmark-steps.ts`, 6 tests) replaces the project-wide `JourneyStepper` (removed). `BenchmarkDecisionRecord.svelte` adds a collapsed timeline and comments; the timeline moved into `DecisionTimeline.svelte`, which the decision detail view now uses too.
  - `DriftWatchPanel.svelte`: the model choice panel's frame and wording ("Watch for changes", "Model changes" with a Watching/Off chip, "Watch this model", "Model watch settings", "Turn off model watch"). It also now receives `projectId`: before, "Re-evaluate" on a drift alert did nothing because the prop was never read (4 svelte-check errors).
- **Checks:**
  - vitest: 174 files and 1,142 tests across `src/lib`, `src/components`, the docs test and the quick-compare, drift, projects, rbac and invites modules, plus 129 in the benchmark, registry, audit and billing modules. All pass.
  - tsc is clean. svelte-check: 58 errors, down from 63; none new.
- **Browser (admin, "Composer check (test)"):**
  - `/decide` lands on Benchmarks with Approvals on top.
  - "Approve this choice" on "Outage apology emails" submitted. The section then read "waiting for approval", and the Benchmarks page listed it under In review with the reason; self-approval is refused, as it should be.
  - The benchmark page's watch panel showed "Off" with the new wording. With the decision marked approved for a moment in the dev database, "Watch this model" turned it on (Watching chip, baseline list, settings), and "Turn off model watch" turned it off. The record is back to proposed, so it still waits for a second approver.
- **Not seen in the browser:** the steps strip and decision record on a run's results page. Org 1 has no benchmark runs (and no datasets), so this rests on the unit tests and type check.
- **Left as it was:** a decision's own page (`/benchmark/<id>` for an approval without a benchmark) still shows the generic setup ("Add a dataset…", "Run this benchmark first"). Nothing links there now; approvals link to the comparison instead.

### Phase 5 loose ends (2026-12-17)
- [x] An approval made without a benchmark gets its own page at `/benchmark/<id>`: model, comparison, reason, status, the review panel while it waits, its decision record, and the watch panel once approved. No setup or run history.
- [x] Decision notifications and the approvals list link to that page instead of the Benchmarks list.
- [x] Run a mock benchmark in Org 1 through the UI (small dataset, two models) and check the run results page: steps, recommendations, submit for approval, decision record, approvals on the Benchmarks page.
- [x] Fix what the run turns up; tests; runbook 08; review here.

**Review (2026-12-17):**
- **Built:** `DecisionWithoutBenchmarkView.svelte` replaces the setup and run history on a decision's page. While the decision waits it shows only the review panel; after it, a summary (model, comparison, reason, status, review note). The watch panel and decision record sit below. Decision notifications now always link to the benchmark's page, and the approvals list adds "View approval".
- **Found by the run and fixed:**
  - A proposal made from run results never reached the approvals list. It stays on the run, while the list, project progress, project cards and "Needs attention" read the benchmark. This bug predates Phase 5: the old Approvals page had the same logic. The client run mapping now carries `recommendation`. New `pendingProposal` (4 tests) reads the benchmark and its runs, and drives all four places. "In review" links to the run's results, and the list says "Awaiting approval" (1 new test).
  - The benchmark wizard refused to leave the Scenario step ("Load the model catalog before continuing") when its models came from a comparison. A resumed draft with no scenario never loaded the catalog. `persistDraftAndModels` now loads it when needed.
  - A draft from a comparison was named after the prompt; it now takes the choice's name. The "Benchmark this choice" hint says when a scenario comes first (a comparison on General).
  - Two comment boxes appeared while a proposal waited (review panel and decision record). The record now points to the panel instead.
- **Checks:** vitest: 956 tests in `src/lib`, `src/components`, the docs test, and the drift and quick-compare modules all pass. tsc is clean. svelte-check holds at 58 errors (none new).
- **Browser (admin):**
  - Added the Chat Assistant sample dataset (task "Answer questions"; its sample email kept with a reason). "Benchmark this choice", then the Chat Assistant scenario, ran a 12-case mock benchmark on 2 models.
  - Results page: the steps went from Review to "Approve · Waiting for an approver" on submit, and the decision record listed every event through the submission.
  - Benchmarks page: the proposal is under In review with a working Review link; the list says "Awaiting approval".
  - Repeating "Benchmark this choice" went straight to Dataset after the scenario, named "Outage apology emails". I deleted that second test draft; the pane can't answer the discard confirmation.
- **Left in the dev data:** the Chat Assistant sample dataset, the benchmark "Write a short apology email for a two-hour outage." with run #1 waiting for approval, and the earlier approval without a benchmark, also waiting. Approving either needs a second approver.
- **Not checked live:** approving, and the decision page after approval. Both need a second approver account.

## Decisions (2026-12-17, with the user)
1. **Name:** the named pick is a **model choice** ("Choose this model", "Model choices").
2. **One model choice per comparison**; changing it keeps the earlier ones in `choiceHistory`.
3. **Drift alerts:** embedding similarity by default; an LLM judge is opt-in per watch and costs extra credits.
4. **Drift re-runs only the chosen model**, one call per check.
5. **New model watch alerts only**; it never spends credits on its own.
6. **Prompt library lives in the composer**, with management under Settings → Prompts; no Prompts tab.

7. **Attachments:** several per comparison, limited by count and total size in system configuration (defaults 10 files, 100 MB).
8. **Drift similarity model:** a "Similarity" platform model use case (superadmin default, org admin override, picked automatically on a fresh install).
9. **Who pays for a drift check:** the org pays the re-run of the chosen model (what a one-model comparison costs), refunded on failure; the platform absorbs the embedding call. The drift config's credit cap applies.
10. **New model match:** same capabilities (image reading when the comparison had images), active, allowed by the org's access lists, and no pricier per token than the chosen model.
11. **New model alerts:** one alert per model choice per scan, listing every new match; each model is alerted once per watch.
12. **Approvals page:** folded into the Benchmarks page; "Approve without a benchmark" becomes "Approve this choice" under a comparison's model choice.
13. **Benchmark watch panel:** same look as the model choice panel, its own checks and settings.

## Verification for every phase
Unit tests for view models and services, route redirect tests, `doc-paths` test, svelte-check with no new
errors in changed files, and a browser pass (new project → compare → choose → watch) on desktop and phone,
light and dark.


# Richer project cards on the Projects page (2026-12-17)

**Goal:** `/app/projects` shows each project as a card with enough to decide where to go next, without
opening it: workflow progress, what is running, what was approved, and who owns it.

- [x] Quick Compare summary per project in one request: repository aggregate, service (feature check),
      `GET /api/orgs/:orgId/quick-compare/summary?projectIds=…` (`quickCompare.read`), client helper
- [x] `lib/find/project-card.ts`: pure view model (checklist progress and next step, counts, running work,
      approved model, status), unit tested; reuses `buildProjectChecklist` so cards match the project page
- [x] `ProjectCard.svelte` and a responsive card grid on the landing; the project sidebar keeps its compact rows
- [x] Runbook, tests; check light and dark, desktop and phone
- [x] Project list API returns owner names (one user lookup) so cards can show who owns each project

**Review (2026-12-17):** done, not committed. 8 new view-model tests; 246 tests pass across find, Quick Compare and docs;
svelte-check still 65 errors, none in changed files. In the browser: two projects show 2 of 7 with "Next: Set a default
prompt" (matches the project page), 1 Quick Compare each, owner, and a working Next link; checked dark and light at
1440 px and dark at 375 px. Not seen live: Running, Approved, Monitoring and Awaiting approval states (no such data here,
covered by unit tests). No repository test for the new aggregate; it was exercised through the live endpoint only.


# One project URL and one project list (2026-12-17)

**Goal:** a project had two pages: a preview panel at `/app/projects?project=<id>` and the workspace at
`/app/projects/<id>`. Keep the workspace (it has the full stage workflow) as the only project URL. The
landing page becomes a plain project list with no preview, so it no longer looks like a project page.
Every project page uses the landing's card-style project list as its sidebar.

Decided with the user: keep the workspace content and full checklist; card list on every project page.

- [x] `/app/projects?project=<id>` redirects (301) to `/app/projects/<id>`, keeping `tab` as the stage page
- [x] `/app/projects` renders the full-width list (`FindModelsHub`); New project is primary again
- [x] Delete the preview (`ProjectsHubPage`, `ProjectDetailPanel`) and `FIND_ROUTES.hubProject`
- [x] Breadcrumbs and the create-project page link to `/app/projects/<id>`
- [x] `ProjectListPanel`: `activeProjectId` highlight replaces preview selection; keeps the open project listed when archived
- [x] `ProjectSubNav`: card container around `ProjectListPanel` (rich rows, no nested work items); drawer on phones unchanged
- [x] `ProjectAccordionList`: drop the compact variant and preview props, now unused
- [x] Runbook, tests; check landing, overview, a stage page, phone drawer, old URL redirect
- [x] Project sidebar collapses to a rail on desktop, like the app nav; the choice is saved and restored before first paint

**Review (2026-12-17):** done, not committed. Route tests cover the old-URL redirect (stage tab, settings, unknown
tab, encoded id). 221 tests pass; svelte-check total fell from 66 to 65 errors, none in changed files. In the
browser: `?project=` lands on `/app/projects/<id>`; the landing is a full-width list with one Projects heading;
overview and Shortlist share the card sidebar; the phone drawer opens; collapse persists across pages and expands back.
Not checked: an archived project's own page (it should stay listed in the sidebar).


# Projects page: clearer start actions and lighter layout (2026-12-16)

**Goal:** the New Quick Compare / New benchmark tiles look like list items (white on white, chevron) but act
as buttons. Make start actions real buttons and cut the page's competing blocks. Visual only; no data changes.

- [x] Detail panel: Quick Compare (secondary) and New benchmark (primary) buttons beside the project title; drop the tiles
- [x] Detail panel: no filler description; "Updated" joins the description line; "View all" in the Recent header replaces the two footer links
- [x] Activity rows: kind icon, whole row clickable, a separate action button only when it goes somewhere other than the row
- [x] Hub header: subtitle no longer says "select a project" once one is selected; New project becomes secondary (one primary per view)
- [x] Hub: project list open by default on desktop
- [x] Project list: no "No benchmarks yet" (the list does not know about Quick Compares); hide the lone Active chip and the total line
- [x] Tests pass; check desktop, narrow, and dark mode in the browser

**Review (2026-12-16):** done, not committed. svelte-check shows no errors in the changed files; `src/lib/find`,
`src/components/find`, and `src/test/docs` tests pass (217). Checked in the browser at 1440 px and 375 px in dark mode:
header buttons wrap on phones, the whole row opens the Quick Compare, the list shows "Updated 3h ago" with no
benchmark claim. Not done: project search in the list, short titles for Quick Compares (rows still show the
prompt's first line), and the "next step" suggestion. Empty-project state and the benchmark row's separate action button
were not seen live (this project has neither).


# MongoDB as a single-node replica set everywhere (2026-12-16)

Status: done 2026-12-16, in two commits (the switch, then step 7's signup regression tests).
Verified: full suite 1609/1609 on one shared in-memory replica set (about 37 s, against 26 s on standalone
servers; four sets were no faster). The laptop's Homebrew mongod was converted in place (data kept, config
backed up as mongod.conf.bak-20261216). `pnpm db:migrate` refuses a standalone server; `deploy/ops check`
flags a host URL without directConnection=true; the compose mongo comes up as rs0; invite signup on the test
stack returns 200 with transactions on. The CI MongoDB step was run locally (primary, transaction commits).
Not verified: the dev and staging stacks. Both stop at older settings checks (dev's database is
wisestack_local; staging has INFERENCE_MODE=mock), and staging points at a standalone mongod on port 27118
that another session started. Three job-queue tests had a race (reading `onEnd` / `activeCount` before the
worker set them) that the slower replica set exposed; they now wait for it.

**Goal:** every MongoDB the app talks to is a replica set (Atlas already is), so transactions always work
and signup has one code path to test. Use plain `mongo:7` with `--replSet rs0`, not the Atlas Local image.
A standalone server becomes a clear error with the fix, not a silent switch.

**Why:** on 2026-12-16 invite signup failed on the test stack (standalone laptop `mongod`, `NODE_ENV=production`).
Commit 86f12eab made transactions follow the server; this removes the standalone case instead.

## Key facts that shape the plan

- **Converting keeps data.** A standalone `mongod` restarted with a replica set name and `rs.initiate()`
  becomes a one-node replica set over the same data files. No fresh volume and no reseed.
- **Connection strings need `directConnection=true` for host mode.** The laptop's replica set advertises
  its member as `localhost:27017`. A container that connects through `host.docker.internal` would otherwise
  follow that name and reach itself. With `directConnection=true` the driver stays on the address it was
  given, and transactions still work. Container mode doesn't strictly need it (the member is
  `mongo:27017`), but we use one URL shape for both. Atlas `mongodb+srv://` URLs must not carry it.
- **GitHub Actions `services:` can't pass `--replSet`** (no `command:` for service containers). CI starts
  MongoDB with `docker run` in a step instead.

## Steps

### 1. Compose (`deploy/compose.yaml`, `DB_MODE=container`)
- [x] `mongo` service: `command: ["--replSet", "rs0", "--bind_ip_all"]`.
- [x] Healthcheck initiates once and is then a no-op:
      `try { rs.status().ok } catch (e) { rs.initiate({_id: "rs0", members: [{_id: 0, host: "mongo:27017"}]}).ok }`.
      App services already wait for `service_healthy`, so nothing connects before the set has a primary.
- [x] Existing `mongo-data` volumes (dev, local production) convert in place on the next `deploy/ops up`.

### 2. Laptop and server `mongod` (`DB_MODE=host`, `pnpm dev`)
- [x] `scripts/mongostart`: after starting Homebrew `mongod`, if `hello` has no `setName`, print the
      one-time steps (add `replication.replSetName: rs0` to `mongod.conf`, restart, `rs.initiate()`). It
      doesn't edit the config by itself.
- [x] Runbook 00 §2 (MongoDB outside Docker): the same steps for macOS (Homebrew) and Linux (`/etc/mongod.conf`).

### 3. Connection strings
- [x] `deploy/ops init`: write `...?directConnection=true` for `--db host` and `--db container`.
- [x] `deploy/vps/check-env.sh`: for `DB_MODE=host|container`, fail when `DATABASE_URL` lacks
      `directConnection=true`, and print the corrected line. This catches the existing `test` and `staging`
      laptop settings.
- [x] Settings templates (`control.env.example`, `.env*.example`): update the example URLs.

### 4. App: require a replica set
- [x] `db-config.ts`: keep the `hello` check, but treat a standalone server as an error, not a switch.
      `[mongodb] standalone server: WiseStackAI needs a replica set (see docs/runbooks/00-new-database.md)`.
      Stop retrying on this error: it's a configuration problem, so retrying every 60 s for an hour doesn't help.
- [x] `migrate` (run by `deploy/ops up`, `db init` and `release`) and `pnpm db:migrate` (laptop `db init`): the same check first, so a bad server
      stops the deploy before any container starts.
- [x] `auth.ts`: always pass the client (transactions always on). Remove `mongoSupportsTransactions`.
- [x] Tests for the check: replica set → passes, mongos → passes, standalone → refuses with the runbook link.

### 5. Tests on a replica set
- [x] `src/test/helpers/mongodb.ts`: `MongoMemoryReplSet.create({ replSet: { count: 1 } })`.
- [x] Move the 17 files that create their own `MongoMemoryServer` onto the helper.
- [x] Measure the full `pnpm test:run` time before and after. If replica sets slow it down noticeably,
      start one set in a Vitest `globalSetup` and give each file its own database name.
- [x] CI unit-test job: nothing to change (it uses the memory server).

### 6. CI (`.github/workflows/web.yml`)
- [x] Playwright smoke job: replace the `mongo:7.0` service with a step that runs
      `docker run -d -p 27017:27017 mongo:7.0 --replSet rs0`, initiates, and waits for a primary.
      `DATABASE_URL` gains `?directConnection=true`.
- [x] Docker stack smoke job: nothing to change (it uses compose, step 1).

### 7. Signup regression tests (the reason for this work)
- [x] Vitest: one test of the whole invite workflow. Create an invite, sign up with `x-invite-token`,
      accept, then check the user, account, membership and accepted invite. Negative cases: no token for a
      pending invite's email → refused; expired invite → refused.
- [x] `deploy/ops smoke`: add an invite signup through the gateway. CI's stack job then exercises the real
      image and the real replica set on every push.

### 8. Docs (same commit as the code)
- [x] Runbook 00: "A single server is enough" becomes "a single-node replica set". Add the conversion steps
      and a failure-mode row for the new error.
- [x] Runbook 01 (local setup), 14 (set up an environment): the replica set step.
- [x] Runbook 04: update the "Transaction numbers..." row to point at the new error and fix.
- [x] `deploy/compose.yaml` header comment, `deploy/vps/README.md` DB_MODE section.

### 9. Verify
- [x] `pnpm test:run` green, and the time compared with today's.
- [x] Laptop `mongod` converted (data kept); `test` stack up, invite signup works. `dev` and `staging` stop
      at older settings checks (see Status); the compose `mongo` service was checked on its own.
- [x] A standalone server is refused: a temporary standalone `mongod` on another port fails `migrate`
      with the runbook message.
- [x] `deploy/ops smoke test` passes with the new signup step and leaves no invitee behind.

## Decisions (defaults chosen; say if you want otherwise)
- Replica set name `rs0`; MongoDB stays on 7.0.
- `mongostart` prints the conversion steps but doesn't edit `mongod.conf` by itself.
- One commit for steps 1-6 and 8. Step 7 (new tests) in a second commit, so the switch and the new coverage
  can be reviewed apart.

# One operations folder: playbooks folded into runbooks (2026-12-15)

Status: done 2026-12-15, not committed. `docs/playbooks/` is gone. Tenant deletion is in runbook 12, invoicing is
a section of runbook 09, and the other six are runbooks 14-19. The runbooks index has "Run the platform" and
"Workflows" tables; `_task-template.md` is the shape for operator tasks; `AGENTS.md` says runbooks is the one
operations folder. Doc-path test, link and anchor checks pass.

# Superadmin playbooks (2026-12-15)

Status: done 2026-12-15, not committed. Commands in 02, 03, 04, 06 and 07 were run against the laptop
dev/test/staging stacks: settings listing with secrets hidden, `check-env`, request id and job id log search,
`ops backup` and `ops restore` (a change made after the backup was gone after restore), and `ops tenant`
(count, refused while active, deleted once suspended, bad id refused). Doc-path test and link and anchor checks
pass. Not run: Cloud Run / Fargate steps, Splunk, Stripe Dashboard steps (no accounts here).

`docs/playbooks/`: task-by-task instructions for the people who install and run WiseStackAI. They link to
runbooks and deploy docs for detail instead of repeating them, and say plainly where something is not built.

- [x] README index, linked from the root README, docs/README.md and the runbooks index
- [x] 01 Set up an environment: laptop, shared dev server, prod-like staging/test, production (VPS or Cloud Run/Fargate)
- [x] 02 Read a running environment's settings
- [x] 03 Trace a user request (x-request-id, logs, job queue, audit log)
- [x] 04 Logs: stdout, rotating files, Splunk HEC, shippers
- [x] 05 Mock or live: inference, payments, email, storage
- [x] 06 Backups and restore
- [x] 07 Suspend a tenant; delete its data: new `deploy/ops tenant <env> <org-id> [--delete]` running
      `scripts/tenant-data.js` (database only; uploads and Stripe by hand). Runbook 12 and deploy/README updated.
- [x] 08 Invoices (Stripe Dashboard; the app makes none)

Gaps found (not fixed here):
- No org deletion in the app: `ops tenant` covers the database; uploads, Stripe customer and an audit entry
  that outlives the org are manual.
- No invoice generation in the app. Dashboard invoices don't add credits: the `invoice.paid` credit path
  only fires for `billing_reason: "one_time"`, which Stripe doesn't send for Dashboard invoices.
- No access log: a request that logs nothing leaves no line with its request id. Jobs don't store the
  request id that queued them. Some API routes use console.error without the request id.
- OpenTelemetry starts in production with a console exporter only; spans go nowhere useful.
- LOG_SINK=file fails in the image (/app not writable by node), and Platform Ops > Logs sees one replica's file.
- No redacted "show settings" command (playbook 02 gives a sed filter instead).

# Environments: one naming scheme, laptop stacks for any env, guarded database setup (2026-12-15)

Status: done 2026-12-15, not committed. dev, test and staging ran side by side and passed `ops smoke`; staging used a mongod outside Docker, set up by `ops db init` (scripts/initdb, no Docker). The guard refused a production config aimed at wisestack_staging, via ops and via `pnpm db:migrate`. Unit tests, astro check, link check pass. Not run: shellcheck (not installed here; CI runs it). Old `wisestack-local_*` volumes left in place.

- [x] Names: dev, test, staging, production (aliases local→dev, e2e→test, stage→staging, prod→production).
      Database `wisestack_<env>`. Config: `deploy/.local/<env>/` on a laptop, `~/wisestack/<env>/config/` on a server.
- [x] `deploy/ops init <env> [--db container|host|atlas] [--live]`, `up <env> [--ref <git-ref>]`, `down <env>`
      for any env on a laptop; per-env host and port (dev localhost:8080, test.localhost:8081,
      staging.localhost:8082, production.localhost:8083). Old `deploy/.local/*.env` moves to `deploy/.local/dev/`.
- [x] `deploy/ops db init <env>`: container DB → migrate in the stack; host/Atlas → `scripts/initdb <env>` on this
      machine (no Docker). `pnpm db:migrate` runs the same wisestack_<env> guard as the image's `migrate`.
      `scripts/initdb` reads the env's config folder, falling back to the root `.env*` files.
- [x] Docs: new `docs/runbooks/00-new-database.md`; SETUP.md becomes laptop setup; DeploymentGuide.md merged into
      deploy/README.md; README-AUTH.md → docs/auth-setup.md; README env table; VPS playbook points at the DB guide.
- [x] Wording: drop control/execution-plane mentions; log service `control-plane` → `wisestack`.
- [x] Verify: dev, test, staging side by side; `db init` against a mongod outside Docker; unit tests, astro check,
      doc paths, link check.

Kept as is: `pnpm dev` still reads the root `.env` (a container env's DATABASE_URL names `mongo` or
`host.docker.internal`, which the host can't use), and the code's fallback database name `wisestackai`
(changing it would hide existing dev data).

# Flatten the repo: one app at the root, one package.json (2026-12-14)

Status: done 2026-12-14. Unit 1589/1589, astro check 0 errors, build, Docker image (1.03 GB → 839 MB, prod packages only) + local stack smoke PASS, e2e 37 passed, 2 skipped via `pnpm exec playwright` after aligning @playwright/test to ^1.66.0.

Why: apps/control-plane is the only app. Two package.json files repeat six packages, every root
script points into the subfolder, and the Docker runtime stage ships dev tools (no prod-only install).

- [x] Move `apps/control-plane/{src,public,config,astro.config.mjs,svelte.config.js,vite.runtime.config.ts}`
      to the root; `Dockerfile` to the root; drop the app README (the root README covers it).
      Local, git-ignored `.env` files move with `mv` (not read).
- [x] One `package.json`: runtime packages in `dependencies`, build and test tools in
      `devDependencies`; delete `pnpm-workspace.yaml`; one `tsconfig.json`.
- [x] Rewrite `apps/control-plane/` paths in scripts, deploy, CI, configs, tests and living docs.
- [x] Dockerfile runtime stage installs `--prod` only.
- [x] Delete the empty tracked files `tsx` and `vigorous-visual@0.0.1`.
- [x] Verify: unit tests, `astro check`, build, Docker build + boot with prod-only packages,
      e2e suite, doc-path test.

# Signed-in navigation (2026-12-14)

- [x] Inspect the dashboard header and account dropdown in the signed-in browser, and trace each control's behavior and access rules.
- [x] Put Account in the top-right header across the app. Move Billing & credits and the superadmin's inactive organization switcher into it. Keep the active team, Notifications, and any active “Viewing as” status and Clear action visible.
- [x] Make the header fit narrow screens and use ordinary disclosure, link, and button behavior in Account. Update the relevant runbooks.
- [x] Verify the rendered header at desktop and mobile widths, keyboard dismissal, billing navigation, and both superadmin states. Run relevant repo checks and record the results.
- [x] Label the superadmin sidebar section and check that it follows the existing sidebar group pattern in both rail modes.

## Review

- Verified the signed-in dashboard in Chrome at desktop width and 320px. Account supports Tab and Escape, restores focus on Escape, and closes when Notifications opens. Both panels fit on mobile.
- Verified Billing navigation and the current balance. The dashboard uses the selected organization's name when an organization is active, including the superadmin's default organization.
- The new header regression and the two tenant-page and tenant-list switching tests passed in installed Chrome. The targeted Vitest run passed 89 checks, and Astro reported zero errors and warnings.
- Verified that **Platform administration** fits on one line in the expanded sidebar and retains its accessible name and divider in the collapsed rail.

# Docs review: match the code, cut duplication (2026-12-13)

Status: built 2026-12-13, not committed. Review at the end of this section.

## What the review found

Four read-only reviews compared every living doc with the code. I re-checked the strongest claims myself.

**Size.** About 21,500 lines of living Markdown in 260 files (not counting `archive/`, `plans/`, `chat-history/`, `research/` or `scratch/`).

**Recurring errors:**
- **Presets.** "Presets" and "workspaces" are still described as live; both are now projects.
- **Plans and flags.**
  - Plans are `free | starter | growth | business | enterprise` (`organization.schema.ts`), not Free/Team/Platform.
  - Every feature flag is on for every plan except the release flag `enableDriftMonitoring`, so no feature is "Tier 2/3".
- **Built work still listed as gaps:** org audit list/export, invite email and resend, the drift scanner, email notifications, webhooks, compliance policies, decision approval and comments, PII scan, limit enforcement, the system-config DELETE, and account restore.
- **Routes that don't exist:**
  - `/api/admin/impersonate`, `/api/models` writes, `/api/providers/:id`, `/api/config/flags`, `billing/usage` and `billing/plan`
  - the old `/app/admin/*` and `/app/org/*` pages used in `e2e-test-scenarios.md`
- **Paths from before the `lib/modules` → `lib/features` move.**
- **LLM-facing errors that will produce wrong code:**
  - `coding-standards.md` shows a `getSession` route template; real routes use `requireAuth`, `resolveTenantContext` and `requirePermission`.
  - `system-context.md` and `system-summary.md` say registry refresh runs in the web process.
- **Runbooks are mostly right, with these exceptions:**
  - 13 says drift scans cost credits; `chargeDriftMonitorCredits` has no callers.
  - 11 says deleted accounts can't be restored; `POST /api/account/restore` exists.
  - 03 says every new org gets 1,000 credits; only free orgs do.
  - 09 describes an `adjustment` grant; the admin grant is positive-only, with reason `admin_grant`.
  - 02 cites a page that only redirects.

**Duplication:**
- **Ten features are documented two or three times.** `features/<f>/` (5–6 small files each) and `03-modules/<f>/` and sometimes `00-product/` cover the same features, and they contradict each other.
- **Repeated product material:**
  - Personas, release tiers and process roles are each written 4–5 times, and the problem statement 3 times.
  - PRD 2.x and `requirement-summary.md` are superseded by the PRD v3 draft, yet three docs still point to 2.x.
- **`file-index.md` is hand-kept and stale.** It misses all the runbooks; 70% of its links go to archive, research or chat files.

**Not current docs at all:**
- `04-marketing-website/` (3,047 lines): codegen prompt packs whose plans no longer match the built site.
- `research/`: raw AI chat output.
- `chat-history/`: Cursor transcripts from June.
- `scratch/`: Feb brainstorms and an empty file.
- Design brainstorms inside `03-modules/` (the Python runner design, scenario and UI-flow brainstorms, dataset examples).
- `02-architecture/01-system-context.md` and `03-components.md`: pre-build designs. They describe a middleware chain, cache, PDF reports, Jira and SSO, none of which exist.

## Target shape

| Area | After |
| --- | --- |
| `docs/README.md` | ~40 lines: start here, docs map, where code lives. Replaces `file-index.md`. |
| `00-llm-context/` | `system-summary.md` (fixed; absorbs `project-brief.md` and the useful 60 lines of `02-architecture/system-context.md`), `coding-standards.md` (real route template), `working-with-llms.md` (merges `prompt-templates.md` and `regeneration-guide.md`), `main-modules-summary.md` cut to an index table with no status column. |
| `00-product/` | Product intent only: problem, personas, user stories (v3 stories merged in, status checked against the code), system use cases (plan and flag tables replaced by links to the code), e2e scenarios (real routes), PRD v3, golden synthesis, Platform Ops. Routes, permissions and env vars move out to the feature docs. |
| `02-architecture/` | `02-containers`, `04-infrastructure`, `05-eval-pipeline`, `06-external-agent-access` (absorbs the ANS checklist), `07-benchmark-scoring`, `08-datasets-and-criteria`, `arch-diagram`, `code-navigation`. All fixed. |
| `features/` | **One file per feature** (`features/<feature>.md`, 13 features plus a new `marketing-site.md`). Sections: purpose, workflows, access, data, config, ops, code map. Each absorbs its `03-modules` twin. Full per-route API tables are replaced by the route folder and the routes that matter. |
| `03-modules/` | Platform modules only, **one file each**: admin, analysis, api-key, audit, auth, compliance, invite, membership, notification, organization, project, prompts, rbac (plus the generated permission inventory), recommendation-engine, report (from `reports-enterprise`), system-config, team, webhook, and the provider-connections design. `unimplemented-modules.md` is folded into these files and deleted. |
| `runbooks/` | Same 13 pages, with the wrong claims fixed. |
| `archive/` | Gains `00_-requirements/`, `04-marketing-website/`, `research/`, the design brainstorms and `00-prompts/structure-requirements.md`. |
| Deleted | `chat-history/`, `scratch/`, `file-index.md`, `02-architecture/01-system-context.md`, `03-components.md`, the unreferenced `wisestack-arch.png` (1.5 MB), `00-prompts/Improve-doc.md`, `00-product/archive/purchase.md` (empty stub). |

**Estimated result:** living docs go from ~21,500 lines in ~260 files to roughly **10–11,000 lines in ~75 files**. No current fact is lost: content moves to one home, and only wrong or duplicate text goes.

## Build steps

- [x] 1. Move and delete: archive and delete the items above with `git mv` / `git rm`, and fix every link they break.
- [x] 2. Features: merge each `features/<f>/` folder and its `03-modules/<f>/` twin into `features/<f>.md`, fixing the wrong claims the reviews listed. Add `marketing-site.md`. Make the template one file and update `00-prompts/build-feature.md` to match.
- [x] 3. Platform modules: one file per module. Rewrite admin, audit, compliance, invite, notification, rbac and recommendation-engine from the code; fix the rest.
- [x] 4. Architecture and orientation:
  - fix `05`–`08`
  - rebuild `system-summary.md` and the route template in `coding-standards.md`
  - merge the LLM prompt docs
  - cut `main-modules-summary.md` and the README
- [x] 5. Product docs:
  - fix presets, workspaces and plan names
  - merge the v3 stories into user stories with code-checked status
  - fix the e2e scenario routes
  - add a superseded note to the PRD v3 gap review
- [x] 6. Runbooks: fix 02, 03, 09, 11 and 13, and the README "Known gaps".
- [x] 7. Guardrail: extend `runbook-paths.test.ts` to check repository paths in all living docs (`features/`, `03-modules/`, `02-architecture/`, `00-llm-context/`), so moved code fails a test instead of drifting.
- [x] 8. Verify:
  - link check over `docs/`
  - the full vitest run
  - grep living docs for `preset`, `workspace`, `Team plan`, `Platform plan`, `execution plane`, `impersonate`
  - spot-check 20 claims against the code
  - write the review here

## Decisions (defaults chosen; say if you want otherwise)

1. **Delete `chat-history/` and `scratch/`**, don't archive them. They are transcripts and brainstorms, and git keeps them. `research/` is archived, since it may still hold ideas worth reading.
2. **One file per feature, and features own their code facts.** A feature's routes, permissions, data and config live only in `features/<f>.md`. `03-modules/` keeps platform modules, and `00-product/` keeps intent and stories.
3. **No full per-route API tables.** They were the most often wrong part. Each doc names its route folder and the routes that matter, and the extended path test catches moved files.
4. **Code issues found are reported, not fixed here.** This is a docs change. These are listed for a separate decision:
   - `chargeDriftMonitorCredits` is dead code.
   - `benchmark.export` and `model.manage` permissions are defined but never enforced.
   - `CompareView.svelte` is mounted by no page.
   - `criteriaList` is implemented twice.
   - `PLAN_PROJECT_LIMITS` has no `business` row.
   - `FEATURE_OPENROUTER_QUICK_COMPARE` is in the env example but no code reads it.
   - The `executionJobId` field name is a leftover.
5. **Commit in about four commits** (move/delete, features + modules, orientation + product, runbooks + guardrail) so the review stays readable. Commit only when you say so.

## Review (2026-12-13)

**Result.** Living docs went from 21,474 lines in 209 Markdown files to 6,589 lines in 76. Every feature and platform module now has one file, written from the code.

**Checks:**
- Link check: 0 broken relative links in living docs.
- `apps/control-plane/src/test/docs/doc-paths.test.ts` (renamed from `runbook-paths.test.ts`): passes for all 76 docs. It now checks every living doc, not just runbooks, and also resolves app paths (`lib/`, `pages/`, …) from `apps/control-plane/src`.
- Full vitest run: 1,572 passed, 4 skipped. One suite failed once on an in-memory MongoDB port clash; on rerun it passed.
- Stale-term grep: the hits that remain are the dated gap review (now bannered), real code names (provider-source presets, the pnpm workspace) and explicit "not built" notes.
- About 25 claims spot-checked against the code, for example drift charges and channels, plan aliases, cancel refunds, webhook retries, A2A, MCP files, prompt versions and the registry-refresh POST.

**Corrections made during the build:**
- `business` is in the plan type but is an old id read as `growth`, so there are four live plans. I fixed the docs that said five.
- Drift alerts are not emailed: email covers only the five decision events.
- The registry-refresh POST is live, not retired.
- Email verification is a no-op; only password reset sends email.

**Code problems found (docs only here; none fixed):**
- **Security and money:**
  1. **Fixed 2026-12-14** (`BILLING_MOCK_PAYMENTS`, off in production): `pages/api/orgs/[orgId]/billing/mock-purchase.ts`, `mock-change-plan.ts` and auto top-off give credits or change the plan with no payment. They check only for an org admin and do not look at the environment or the Stripe config.
  2. **Fixed 2026-12-14** (key checks read `SystemConfigService`; tenant PUT refuses `featureFlags`): an org admin could turn `enableApiAccess` on for their own org. API-key checks read `org.featureFlags`, and anyone with `org.manage` can write that through `PUT /api/orgs/[orgId]`.
  3. **Fixed 2026-12-14** (`INVITE_EMAIL_MISMATCH`): accepting an invite did not check that the signed-in user's email matches the invite.
  4. `requireAnyPermission`, `requireOrgAdmin` and routes that only call `resolveTenantContext` skip the API key's own permission checks.
  5. `resolveTenantContext` lets deactivated members through. Permission checks still stop them.
  6. **Fixed 2026-12-14** (`case-file-access.ts`: uploader, or access to a project using the file): `pages/api/orgs/[orgId]/datasets/files/[fileId].ts` checked only `dataset.read`, with no project or dataset access check.
  7. `POST model-collections/[collectionId]/share` writes a share token but only checks read permission.
- **Correctness:**
  8. `cancelBenchmark` sets the run to cancelled before refunding. If the refund throws, the request returns 500 and no audit entry is written.
  9. `GoldenSynthesisService.cancelJob` ignores the job's status.
  10. The two seat checks disagree (`checkSeatLimit` vs `effectiveLimitsForOrg`).
  11. The `invites.expiresAt` TTL index deletes accepted invites too.
  12. Removing a member deletes all of that user's sessions, signing them out of every org.
  13. `business` is normalized to `growth` everywhere except audit retention.
  14. Drift add-on enable refuses Free plans, but `getDriftAccess` does not.
  15. Project recommendations GET regenerates the set and writes audit rows.
  16. The audit list reports `total` as `offset + page size`.
  17. Assume-org writes no audit entry.
- **Dead or misleading code:**
  18. `chargeDriftMonitorCredits`, `resetMonthlyUsage`, the drift credit prices, and the `PLATFORM_DEFAULTS` settings that nothing reads (including `apiRateLimitPerMinute`).
  19. `benchmark.export` gates only the decision brief, and `model.manage` / `model.browse` are never enforced.
  20. Orphaned code: `CompareView.svelte` and the rest of `components/analysis/`, and `_tenant-detail-template.svelte`. `pages/api/admin/billing/spend.ts` duplicates another route.
  21. Duplicates: two `criteriaList` implementations, and two effective-limits helpers.
  22. `FEATURE_OPENROUTER_QUICK_COMPARE` now gates only live examples. Stale comments on `assignModelRanks` and on `draft_cases` ("costs no credits").
  23. The login page has no "forgot password" link, though reset works.
  24. Several e2e specs pass without asserting anything, and two e2e ids are duplicated.
  25. `scripts/_tmp-invite-check.mts` is a leftover scratch file.

# Full Playwright e2e suite green on `main` (2026-12-13)

Status: done. Committed on `claude/beautiful-murdock-59edbe`, branched from `main` (9868c777). Not pushed.

**Symptom:** the full suite (`test/e2e/*.spec.ts`) on `main` gave 23 passed, 13 failed, 2 skipped. Most failures were locators the UI had outgrown (broad `getByText` regexes hitting the sidebar, duplicate "Invite"/"Model Registry"/"Edit" matches, removed elements). Three needed more than a locator:

- **App bug (fixed):** the invite dialog's "Role" `<label for="invite-role">` named nothing, because `RoleSelector` rendered its `<select>` without an id. `RoleSelector` now takes an `id`, and `InviteModal` passes `invite-role`.
- **Fixture (fixed):** org1 from `scripts/seed-data/test-users.json` was on Free (3 seats) with 3 members, so no invite could ever be sent ("Organization has reached its seat limit of 3"). The seed now reads an optional per-org `plan` (default `free`), and org1 is on `starter`.
- **Test (fixed):** E2E-EDGE-002 asked for `/api/orgs/other-tenant-id-000000000000/projects`. That id is not an ObjectId, so the API answers 400 before checking membership, which is correct. The test now asks for every real tenant: the org admin's own answers 200 and every other answers 403.

- [x] Run the suite the CI way (mongo:7.0, CI env from `web.yml`, built server, mock execution plane) and reproduce the failures.
- [x] Fix each locator: role plus exact name, or scoped to a region. Assertions stay as strict or stricter.
- [x] Fix the app or fixture where the locator was not the problem (above).
- [x] Full suite green from a freshly seeded database, and again on rerun.

## Review

- Fresh seed: 36 passed, 0 failed, 2 skipped. The rerun on the same database gave the same counts. The 2 skips are the data-dependent `test.skip()` paths in edge E2E-F2-003/F2-004, which also skip on `main`.
- `pnpm astro check`: 0 errors.
- Changed assertions where the UI's behavior changed: E2E-F6-002 now expects a disabled Send Invite on an empty form and a failed `validity` check on a malformed email (the dialog no longer prints a "required" message). E2E-F10-002 checks the new project form, since scenario search moved to the benchmark wizard. E2E-F5-001 picks `starter`, because `team` is a legacy id.

# Fold the execution plane into one TypeScript app (2026-12-11)

Status: plan, waiting for sign-off. Nothing is implemented yet.

**Goal:** One codebase, one Docker image, one deploy. The image runs as two process roles: `web` and `worker`. It runs on any container host (a VPS with Docker Compose, AWS Fargate, Google Cloud Run) and scales there. One person runs it as both developer and sysadmin, through one ops script.

**Why it's safe:** Nothing in `apps/execution-plane` needs Python. It uses FastAPI, pydantic, httpx, structlog, pymongo, Fernet, pypdf and the standard library. Its work is I/O-bound: provider HTTP calls, then string and JSON scoring. The app is not in production, so there is no data, deployment or API client to keep compatible. That allows the following:

- **Cut over in one go on one branch.** No strangler pattern, no running Python and TypeScript side by side, no feature flags.
- **Change data shapes freely.** Drop the separate `execution_plane` job database. Don't port the legacy env var fallbacks (`FEATURE_OPENROUTER_TRIALS`, the unprefixed names) or the mock scenarios nobody uses.
- **Skip the secret migration.** Sealed keys can't move from Fernet to the new format, and none need to: there is nothing to drain.
- **Prove correctness with tests only.** Port the Python tests to vitest along with the code. No output-parity harness between the two versions.

## Target shape

```
one image ──► web     (Astro SSR + API routes)        autoscale on concurrent requests
          └─► worker  (claims jobs, calls providers)  autoscale on queue depth; starts at 1
          (ROLE=all runs both in one process for local dev and e2e)
MongoDB: product DB + a `jobs` collection (lease-based claim)
S3-compatible storage: uploads (no local volume)
```

- Services enqueue a job. They no longer POST over HTTP to another service.
- The worker writes status, traces and results straight into the existing run, synthesis and Quick Compare documents. This removes callbacks, polling and the copy of state held in a second database.
- Cancel sets `cancelRequested` on the job document. Runners check it between work units and abort the in-flight `fetch` with an `AbortController`. No process holds state, so any worker can run any job.

## Phase 1: Job runner foundation (done 2026-12-11, not committed)

- [x] `apps/control-plane/src/lib/modules/job-queue/` (named to sit beside `platform-jobs`, which are recurring schedules):
  - `jobQueue` collection: `type`, `payload`, `status`, `activeKey`, `attempts`/`maxAttempts`, `runAfter`, `leaseOwner`/`leaseExpiresAt`, `cancelRequested`, `sealedSecrets`, timestamps. Migration 042 adds the claim, expired-lease, unique `activeKey` and TTL indexes. Finished jobs delete themselves after 7 days.
  - Atomic claim with `findOneAndUpdate` on queued-and-due or expired-lease jobs. Every write to a running job is fenced on `leaseOwner`.
  - Lease renewal every `lease/3`, and a cancel check every 2 s that aborts the handler's `AbortSignal`.
  - Graceful shutdown: stop claiming, give running jobs 8 s (under Cloud Run's 10 s), then hand the rest back to the queue without spending an attempt.
  - Jobs whose worker died on their last attempt, or that were flagged for cancel, are closed by whichever worker polls next. The handler's `onEnd` hook hears about every non-success ending in one place.
  - Errors are not retried unless the handler throws `RetryableJobError`, so a failed paid run is never repeated by accident. Crash recovery is what `attempts` counts.
- [x] `src/runtime/main.ts` with `ROLE=web|worker|all`. `pnpm build` now runs `astro build`, then esbuild bundles the entry to `dist/runtime/main.mjs` (`esbuild` added as a dev dependency). The Dockerfile's `CMD` and CI's app start use it. `pnpm dev:worker` runs the worker next to `pnpm dev`.
- [x] Provider keys sealed with AES-256-GCM (`JOB_SEAL_KEY`), handed to the handler unsealed, and removed when the job ends.
- [x] Moved to Phase 2: the inference client interface. Nothing calls it until Quick Compare moves, and defining it next to its first caller keeps the interface honest.
- [x] Settings: `ROLE`, `JOB_SEAL_KEY`, `WORKER_CONCURRENCY` (default 4) in `lib/config.ts` and `DeploymentGuide.md`. Lease, poll and drain times are constants.
- [x] `shared/logger.ts` no longer crashes outside Vite: `import.meta.env?.PROD ?? isProduction`.

### Review

- `src/test/modules/job-queue/job-queue.test.ts`: 15/15 pass. It covers:
  - a 10-way claim race
  - two workers running 8 jobs exactly once each
  - expired lease reclaim with fencing of the old owner
  - abandoned-job close
  - cancel while queued and while running
  - handler failure, retryable error and backoff
  - secrets sealed at rest
  - drain on stop, and hand-back on stop with pickup by a second worker
- Mutation check: removing the `leaseOwner` fence fails the reclaim test, and dropping the cancel abort fails the cancel test. Both pass again once restored.
- Full vitest suite: 221 files, 1,443 tests pass.
- `tsc` reports no errors in the new or changed files. `pnpm build` passes.
- Smoke run of the built `dist/runtime/main.mjs` with `ROLE=all` against local MongoDB: `/api/readyz` returns 200, the worker starts, SIGTERM stops both and exits 0. `ROLE=bogus` exits 1 with a clear message.
- Not yet run: the e2e suite through the new entry point (CI does this on push).

## Phase 2: Quick Compare (smallest; the OpenRouter client already exists in TS)

Status: built 2026-12-11. Not committed.

- [x] Inference client interface (moved from Phase 1), with `mock` and `live` implementations chosen by one env var. Only port the mock scenarios that e2e and dev use.
- [x] Register the `quick_compare` handler in `lib/modules/job-queue/job-handlers.ts`.
- [x] Port `quick_compare_live_runner.py`, `quick_compare_runner.py` and `mock_media.py`. Keep the rules: 4 models at a time, 60 s timeout, partial failure counts as `completed` with "N of M models failed".
- [x] `QuickCompareService` enqueues the job and reads results from its own document.
- [x] Port the pytest cases. The existing `quick-compare.flow.test.ts` passes against the in-process worker.
- [x] Runbook 06 updated in the same commit.

### Review (2026-12-11)

**Changed from the plan**
- **Quick Prompt moved too.** It used the same execution-plane endpoint, so it is now a `quick_prompt` job on the same runner (`lib/modules/model-run/`).
- **No secret sealing.** The worker resolves provider keys itself (`resolveInferenceCredentials`), so jobs carry no secrets. `job-secrets.ts` and `JOB_SEAL_KEY` are gone.
- **Routing and chat completion were ported now**, not in Phase 4: `lib/modules/inference/llm-routing.ts` and `chat-completion.ts` (OpenRouter, Anthropic, OpenAI-compatible, and `LLM_OVERRIDE_URL` for a local server). Phase 4 reuses them.
- New settings: `INFERENCE_MODE` (live in production or with `LLM_OVERRIDE_URL`, mock otherwise), `OPENROUTER_CHAT_URL`, `OPENROUTER_TIMEOUT_MS`, `LLM_OVERRIDE_URL`, `LLM_OVERRIDE_TIMEOUT_MS`.

**Removed**: `lib/modules/quick-compare-backend-client/` and `pages/api/internal/quick-compare/[jobId]/status.ts`. `syncFromBackend` and `applyStatusCallback` became `reconcileWithJob` and `recordRunUpdate`. Admin → Ops reads and cancels the queued job.

**Design notes**
- The job payload is a snapshot taken when the run is queued. A rerun saves the match before queueing, so the worker never reports a run the match doesn't know.
- A worker that dies mid-run reruns every model when another worker takes the job (no per-model checkpoints). Acceptable for a few models.
- A match that goes quiet and has no active job is failed and refunded on the next read, and by the maintenance job.

**Verified**
- `tsc`: no new errors (the 5 left are on main already: `auth-state.svelte.ts` and `test/support/execution-plane`).
- Full vitest: 223 files, 1,461 tests passed. New: chat completion (10), routing (5), model runner (7). Quick Compare flow (30) and Quick Prompt (12) now run through the real worker.
- `pnpm build` passed.
- Two-process smoke: the built bundle ran as `ROLE=worker`, a separate script queued a Quick Compare and a Quick Prompt, both completed with mock output, and credits went 20 → 17.
- Not checked: a live call to OpenRouter (needs a key), and the Admin → Ops panel in a browser.

**Left for Phase 5**: the `quick-compare-status-callback` contract and its Zod mirror (the Python app still sends it), `EXEC_FEATURE_OPENROUTER_QUICK_COMPARE` in `example-live.ts` (examples still decide live or mock from it), and the Python Quick Compare code.

## Phase 3: Golden synthesis

- [x] Port the synthesis mock and live runners and `qa_cases.py`.
- [x] Document text extraction: `unpdf` for PDF and `mammoth` for DOCX. (Runs in the worker process, not a `worker_thread`; see review.)
- [x] Read uploads from storage directly. The worker doesn't need a download URL.
- [x] Port the pytest cases. Runbook 07 updated.

### Phase 3 review (2026-12-11)

What changed:
- `golden_synthesis` jobs run in the worker: `synthesis-job.ts` → `synthesis-runner.ts` (all five modes, mock and live), with prompts and parsers in `synthesis-prompts.ts`, document Q&A planning in `qa-cases.ts` and PDF/DOCX text in `document-text.ts`. The queued job holds only ids.
- `GoldenSynthesisService` queues the job (`maxAttempts` 2), records progress, results, failures and cancels, and fails a job whose worker job is gone (`reconcileWithJob`, also used by the stale-job sweep). `SynthesisBackendClient` is deleted.
- Admin ops reads and cancels the queued job; the Platform models page reports the synthesis mode from `INFERENCE_MODE`.
- The process entry is now built by Vite (`vite.runtime.config.ts`), not esbuild, and `pnpm dev:worker` runs under `vite-node`. Reason: worker code now reaches `sample-catalog`, which uses `import.meta.glob`; the esbuild bundle crashed on start. Vite treats a build as production, like the Astro server build, so the e2e workflow sets `INFERENCE_MODE=mock`.

Deviations from the plan:
- No `worker_thread` for text extraction. `web` and `worker` are separate processes in production, so a slow PDF only holds up the worker's other jobs. Revisit if large uploads become common.
- `INFERENCE_MODE` replaces `EXEC_SYNTHESIS_MODE`; there is one mode switch for all worker jobs.
- No per-context checkpoints. A crashed worker reruns the whole job (same choice as Phase 2).
- `ChatRequest.temperature` was added (criteria 0, cases 0.7, images 0), and `resolveModelRoute` was split out of `createLiveCaller` so synthesis shares Quick Compare's routing.
- The random draws use a seeded FNV-1a + mulberry32 generator, so drafts differ from Python's for the same seed. Nothing depended on that.

Verified:
- 1,504 vitest tests pass, including 42 new tests in `test/modules/golden-synthesis` plus a worker test in `case-draft.test.ts` (document text, chunking, prompts and parsers, runner, end-to-end flow with cancel, lost job and a late result after a cancel). Two mutations to the runner were caught.
- `tsc`: no new errors. `pnpm build` succeeds.
- Smoke: a separate worker process (vite-node) with a fake OpenAI-compatible server drafted 2 goldens from an uploaded PDF; the model prompt contained the PDF text and commit charged 5 credits. The production-built `main.mjs` ran a mock job as `ROLE=worker`, served `/api/readyz` as `ROLE=web`, and both exited 0 on SIGTERM.

Not verified: a live run against a real provider, and the synthesis pages in a browser.

Left for Phase 5: the `SynthesisStatus` import from cross-service-contracts in `golden-synthesis.schema.ts`, `pages/api/admin/ops/execution-plane/synthesis/[jobId].ts`, the `EXEC_SYNTHESIS_MODE` line in `deploy/vps/env/execution.env.example`, and the Python synthesis code.

## Phase 4: Benchmarks and drift

- [x] Port `benchmark_runtime`, `benchmark_engine`, `dataset_normalizer`, `field_scoring`, `retrieval_scoring`, `judge_metrics`, `metrics`, `model_ranking`, `result_aggregator`, `trace_recorder` and `prompt_render`. Reuse `prompt-template-render.ts` if it already covers the same thing.
- [x] Port `inference_client.py`, `llm_routing.py` and `openrouter_chat.py` as one provider module shared by all three job types.
- [x] Benchmark and drift services enqueue jobs. Remove the callback status, trace and result routes under `pages/api/internal/benchmarks/[runId]/`.
- [x] Port the pytest cases for scoring and the runtime. Runbooks 08 and 13 updated.

### Phase 4 build plan (2026-12-11)

**Facts checked**
- Benchmarks reach Python in one place: `runBenchmark` builds `EvalSubmitPayload` (provider keys included) and calls `BenchmarkBackendClient.submitRun`. Results come back two ways: the status, trace and result callbacks, and `syncFromBackend` polling (page loads, cancel, ops, the stale-job sweep, examples, drift).
- Drift doesn't call Python itself. The scanner and the functional re-check call `runBenchmark` and then `syncFromBackend`, so they move with benchmarks.
- Already in TypeScript from Phases 2–3: `chatCompletion` (OpenRouter, OpenAI-compatible and Anthropic, with usage and cost), `llmRouter` with `LLM_OVERRIDE_URL`, and `resolveModelRoute`, which resolves credentials the same way `credentialsByCatalogProviderId` does (by provider slug). Not there yet: tool calls, multi-turn messages, embeddings, and checking structured output against a schema.
- Python to port: about 3,500 lines. `benchmark_runtime` 960, `judge_metrics` 448, `dataset_normalizer` 435, `benchmark_engine` 404, `field_scoring` 265, `result_aggregator` 149, `prompt_render` 141, `case_files` 99, `trace_recorder` 68, `retrieval_scoring` 67, `citations` 44, and the benchmark half of `inference_client` (about 400, including the mock model). `metrics.py` is the Prometheus endpoint and isn't needed. `model_ranking` is already in `model-ranking.ts`.
- Mock today: the Node mock execution plane (dev and e2e) returns made-up results from `MOCK_DEFAULT_SCENARIO`. Python's mock model returns the expected answer, so every model scores 100%.

**Decisions (approved 2026-12-11)**
1. **The queued job holds only ids** (`{organizationId, benchmarkId, mock}`), as in Phases 2–3. The request keeps everything that should fail fast: state, the personal-data check, prompt slots, the judge, credits and snapshots. The worker rebuilds the run input from the benchmark: dataset version, case files read from storage (no download links), prompt, field schema, criteria, models with pricing and host lists, and credentials through `resolveModelRoute`. No key is stored with the job.
2. **Benchmarks keep per-unit checkpoints**, unlike Quick Compare and synthesis. A run can be hundreds of paid model calls, and a lost lease would otherwise repeat all of them. Each finished case × model × run is saved to `benchmarkUnitCheckpoints` (deleted with the queued job), and a retried job skips those units.
3. **Mock mode runs the real runtime and scoring** with a deterministic mock model. Its answers vary (Python's `infer` logic: part of the expected text, sometimes a dropped tool call), so models score differently. `MOCK_DEFAULT_SCENARIO` and the scenario runners go away; examples check `INFERENCE_MODE` instead.
4. **Results go straight to `persistBackendResults` (renamed `persistRunResults`).** The runtime returns the shape that function reads today, so persistence, refunds, recommendations and cost records stay as they are. Trace events are written directly. `syncFromBackend` becomes `reconcileWithJob`, as for synthesis.

**Build steps**
- [x] 4a Pure modules, each with its pytest cases ported: dataset normalizer, citations, prompt render (reuse `prompt-template-render.ts` where it matches), field scoring, retrieval scoring, benchmark engine (scores and aggregation), result aggregator.
- [x] 4b Judge metrics and rubric score, called through the chat module.
- [x] 4c Provider module: tools and tool calls, multi-turn messages, embeddings and structured-output checks in `chatCompletion`/`llmRouter`. A benchmark model client (live and mock) on top, shared with Quick Compare and synthesis.
- [x] 4d Runtime: units with concurrency, retries, agent steps with tool fixtures, budgets, retrieval, case files, checkpoints, trace, cancel. Then the `benchmark` job handler.
- [x] 4e `BenchmarkService`: `runBenchmark` queues the job; add `buildRunInput`, `recordResults`, `recordFailure`, `recordCancelled` and `reconcileWithJob`. Cancel goes through the queue. Update ops, the stale-job sweep, examples and drift callers. Delete `BenchmarkBackendClient`, `build-submit-payload` and the three callback routes under `pages/api/internal/benchmarks/[runId]/`.
- [x] 4f Checks: full vitest, tsc, build. Smoke: a two-process mock run and a live run against a local fake model, including a judge metric and an agent case. Update runbooks 08 and 13 and the docs.

**Left for Phase 5:** the Node mock execution plane, `contracts/`, the admin execution-plane console, and the Python code.

### Phase 4 review (2026-12-11)

**Built**
- Runtime under `lib/features/benchmarks/workflows/runtime/`: dataset normalizer, citations, prompt render, field and retrieval scoring, metric ids, engine (scores and aggregation), judge metrics, structured-output check, case files, unit checkpoints, trace recorder, model client (live and mock) and `benchmark-runtime.ts`.
- Provider module: `chatCompletion` gained multi-turn messages, tools and tool calls, `maxTokens`; `embedTexts` and an `embeddings` route kind in `llmRouter` (the local override picks a model with "embed" in its id). `seededRng` moved to `lib/shared/seeded-rng.ts`.
- Job: `benchmark_run` (`runs/benchmark-job.ts`), payload `{organizationId, benchmarkId, mock}`. The worker rebuilds the input with `benchmarkRunInput` and resolves credentials per call. Migration 043 adds the checkpoint collection (unique `{jobId, unitKey}`, 14-day TTL) and a `jobQueue` index for the latest run of a benchmark.
- `BenchmarkService`: `runBenchmark` queues; `reconcileWithJob`, `buildRunInput`, `recordRunProgress`, `recordRunResults`, `recordRunFailure`, `recordRunCancelled`. Cancel stops the job and refunds at once. Ops, the stale-job sweep, examples and drift use `reconcileWithJob`.

**Removed**: `lib/modules/benchmark-backend-client/`, `pages/api/internal/benchmarks/` (status, trace, result), `benchmark-callbacks.ts`, `benchmark-callback-decision.ts`, `syncFromBackend` and the `applyStatus/Trace/ResultCallback` methods. `MOCK_DEFAULT_SCENARIO` is no longer read; examples check `INFERENCE_MODE`.

**Design notes and changes in behaviour**
- Checkpoints are new compared with Phases 2–3: a job retried after a lost worker skips finished units. They are deleted when the job ends.
- Mock mode now runs the real scoring against a deterministic mock model (seeded by run, case, model and run index), so mock models score differently and judge metrics work without a provider. RAG cases answer from their reference text.
- Trace events: model calls are stored as `state_update` (`model_request`/`model_response`) and retries as `error`. Python sent types the trace store rejected (the old 422 on the trace callback).
- `rankingQuality` matches Python: `field_accuracy` after `rubric_score`, `field:` keys excluded.
- Result rows stay snake_case (`BenchmarkResultRow`), so `persistRunResults`, recommendations and cost records are unchanged.
- Concurrency is clamped to 1–8 (default 8); attempts per unit are `maxRetries + 1` (default 3).
- A second run while one is queued gets 409 `INVALID_STATE` ("This benchmark is already running.") from the job's `activeKey`.
- A failure while storing results keeps `failureSource: "result_persist"` and refunds; other worker failures use source `worker` (`execution_failed`).
- Test fixtures that used the legacy `{input, expectedOutput}` sample shape were moved to typed cases. Python rejected that shape too; only the Node mock accepted it.

**Verified**
- `tsc`: no new errors (the known ones in `auth-state.svelte.ts` and `test/support/execution-plane` remain).
- Full vitest: 1584 tests pass. New: `test/modules/benchmark-runtime/` (dataset normalizer 8, prompt render 5, scoring 33, judge metrics 17, model client 16, runtime 16, run input 4). Flow and credit tests now run the job through `runQueuedJobs`.
- `pnpm build` passes.
- Smoke, mock: built `main.mjs` as `ROLE=worker INFERENCE_MODE=mock`, a second process queued a RAG/text benchmark with a judge (accuracy, faithfulness, answer relevancy) and an agent benchmark (task success, tool accuracy). Both completed with scores that differ by model, traces saved, checkpoints deleted, credits charged once; the worker exited cleanly on SIGTERM.
- Smoke, live: the same two benchmarks through `LLM_OVERRIDE_URL` to a fake OpenAI-compatible server. The model saw numbered chunks for RAG, the agent made two tool calls with fixture results before answering, judge calls ran at temperature 0, and no provider key was in the job.

**Left for Phase 5:** the Node mock execution plane (still used by e2e), `contracts/`, the admin execution-plane console and `ExecutionPlaneAdminClient`, the `benchmarkBackend` config, the Python code, and `cross-service-contracts`.


## Phase 5: Delete the two-service plumbing (done 2026-12-11, not committed)

- [x] `apps/execution-plane/` (Python, Dockerfile, uv lock, docs).
- [x] `contracts/` and its Zod mirrors. Types now come from the TypeScript code.
- [x] `src/lib/modules/execution-plane-client/`, `pages/api/internal/quick-compare/`, `INTERNAL_SERVICE_TOKEN`, `EXECUTION_PLANE_URL`.
- [x] `test/support/execution-plane/` (the Node mock), `scripts/check-mock-isolation.ts`, and the `execution-plane-*` entries in `.claude/launch.json`.
- [x] `.github/workflows/python-api.yml`. Remove the "Start mock execution plane" step from `web.yml`; e2e runs the app with `ROLE=all`.
- [x] The execution service, its env template and its `_exec` database in `deploy/vps/` (see Phase 6).

### Phase 5 build plan (2026-12-11)

**Facts checked**
- About 27,000 tracked lines go: `apps/execution-plane/` (119 files), `contracts/` (16 JSON schemas and checksums), `test/support/execution-plane/` (the Node mock, 43 files), `lib/modules/cross-service-contracts/` and `lib/modules/execution-plane-client/`.
- No product job calls Python any more. What still does:
  - **Admin console:** the Ops "Execution plane" tab, the `/app/admin/execution-plane` page with its API console, four `pages/api/admin/ops/execution-plane/*` routes, the Python health block on the Ops overview, the "Execution plane" table on run details, and `ExecutionPlaneAdminClient`.
  - **Platform models page:** `readExecutionModes` still asks Python for the benchmark mode.
  - **Logs page:** reads an `execution-plane.log` file next to the web log.
  - **Config:** `benchmarkBackend` in `config.ts` (`EXECUTION_PLANE_URL`, `BENCHMARK_BACKEND_URL`, `INTERNAL_SERVICE_TOKEN`), and the `EXEC_*` renames in `legacy-env.ts`.
- `cross-service-contracts` is imported only for two status types (`ExecutionStatus`, `SynthesisStatus`), by the Quick Compare, Quick Prompt and synthesis schemas. The `@contracts` alias is in `tsconfig.json` and `vitest.config.ts`.
- **Dev and CI:** `dev:full*`, `dev:exec:*`, `mock:bg`, `bg:py*`, `test:bg:py`, `test:contracts` and `check:isolation` in `package.json`; `scripts/dev-full-bg`, `scripts/contracts-check.ts`, `scripts/check-mock-isolation.ts`; two `execution-plane-*` entries in `.claude/launch.json`; `web.yml` runs the contracts check and the isolation check, and starts the mock before e2e (the app already runs with `ROLE=all INFERENCE_MODE=mock`); `python-api.yml`.
- **VPS deploy:** `compose.yaml` still has the `execution` service, and `control` waits for it. **No compose service runs a worker**, so on the VPS today queued jobs never run. `release.sh` builds the Python image; `backup.sh` dumps the `_exec` database; `check-env.sh` compares service tokens; `execution.env.example`.
- About 40 docs mention the execution plane. Most are product notes (PRDs, user stories) or archive.

**Decisions (confirmed 2026-12-11)**
1. **Replace the "Execution plane" admin views with a "Job queue" view.** The Ops tab lists `jobQueue` jobs (type, status, attempts, last error, lease, age) with the existing cancel actions. The overview's Python health block becomes worker health from the queue: queued count, oldest queued age, running count, and stuck leases. The `/app/admin/execution-plane` page, its API console and the four routes are deleted, not ported: the console only called Python endpoints. Run details show the queued job instead of an "Execution plane" table.
2. **Fix the VPS stack now, minimally:** drop the `execution` service, its image, env template, backup and token check, and add a `worker` service (same image, `ROLE=worker`). Phase 6 still owns the provider-neutral compose file and the ops script; its "remove the execution service" item is done here.
3. **Docs:** rewrite the ones people use to run or read the system (README, SETUP, runbooks 01 and README, `docs/02-architecture/` 02, 04, 05 and code-navigation, `docs/00-llm-context/`, `DeploymentGuide.md`, `deploy/` READMEs). Product notes, PRDs, scratch and archive stay as written: they record what was planned at the time.
4. **Dev scripts:** `pnpm dev:full` becomes web plus worker (`concurrently` with `pnpm dev` and `pnpm dev:worker`); the `:real` and `:local-llm` variants become `INFERENCE_MODE=live` and `LLM_OVERRIDE_URL` on the same pair. The launch.json mock entries are replaced by one `worker` entry.

**Build steps**
- [x] 5a Move `ExecutionStatus` and `SynthesisStatus` into their schemas. Delete `cross-service-contracts/`, `contracts/`, `scripts/contracts-check.ts`, `test:contracts` and the `@contracts` aliases.
- [x] 5b Admin: the Job queue tab and overview worker health; drop the execution-plane page, routes, console, client and log source; the platform models page reports `INFERENCE_MODE` for every job type. Delete `execution-plane-client/`, `benchmarkBackend` config and the `EXEC_*` legacy renames.
- [x] 5c Delete `test/support/execution-plane/`, `scripts/check-mock-isolation.ts`, the mock's vitest include, and `apps/execution-plane/`. Update `package.json` scripts, `scripts/dev-full-bg`, `.claude/launch.json`, `web.yml` (no contracts, isolation or mock steps) and delete `python-api.yml`.
- [x] 5d VPS: `worker` service, no `execution` service, `release.sh`, `backup.sh`, `check-env.sh`, env templates.
- [x] 5e Docs from decision 3, and runbooks that cite removed files (the runbook-paths test).
- [x] 5f Checks: `rg` finds no live reference to the removed pieces; full vitest; tsc; `pnpm build`; `docker compose config` on the VPS file; `pnpm dev:full` runs a mock Quick Compare end to end; the admin Ops page loads with the Job queue tab (checked in the browser).

### Phase 5 review (2026-12-11)

**What changed**
- About 31,000 lines deleted across 314 files: the Python service, `contracts/`, the Node mock, the cross-service validators, the Python HTTP client and admin client, and the Python CI workflow. The two status types live in `lib/shared/run-status.ts` and `golden-synthesis.schema.ts`.
- **Admin:** the Ops "Execution plane" tab is now **Job queue** (`GET /api/admin/ops/queue-jobs`, filters by type and status, links to the run). The overview's Python block is now **Workers**: queued, running, oldest queued, expired leases, failures in the last 24 h, per type. Run details show the queued job (`QueuedJobTable.svelte`) instead of the Python record. The API console stays, minus its Python tab, at `/app/admin/api-console`. The platform models page reports one `INFERENCE_MODE`.
- **Logs page** reads one source, `control-plane.log`, which web and worker both write.
- **Signed file links removed.** Nothing downloads files over HTTP any more: the worker reads case files and documents from storage. Gone: `/api/files/[token]`, `getSignedUrl`, `FILE_STORAGE_PUBLIC_URL`, `FILE_STORAGE_SIGNING_SECRET`, `DatasetCaseFile.url`, and the `@aws-sdk/s3-request-presigner` dependency. With local storage, web and worker must share the uploads directory (one Docker volume on the VPS).
- **Config:** `EXECUTION_PLANE_URL`, `BENCHMARK_BACKEND_URL`, `INTERNAL_SERVICE_TOKEN`, `MOCK_DEFAULT_SCENARIO` and the `EXEC_*` legacy renames are gone. Only the `FEATURE_OPENROUTER_*` rename guard remains.
- **Dev:** `pnpm dev:full` = web + worker (mock), `pnpm dev:full:live`, `./run {web|worker|both} [-live]`, launch.json entry `web-and-worker`. `scripts/dev-e2e` and `dev-test` run web + worker. CI starts the app once with `ROLE=all`.
- **VPS:** the stack had **no worker service**, so queued jobs would never have run there. Fixed: `worker` service (same image, `ROLE=worker`, shared uploads volume, 90 s stop grace); `execution` service, image build, `_exec` backup, `execution.env` template and token checks removed. `check-env.sh` warns about a leftover `execution.env` or a `ROLE` set in `control.env`. `docker compose config` resolves to gateway, control, worker and maintenance.
- **Docs:** README, SETUP, DeploymentGuide, `deploy/` READMEs, runbooks 01, 02, README and template, `docs/02-architecture/` (02, 03, 04 with a new queue-based stuck-job chart, 05 rewritten as the job lifecycle, 06, 07 code map now TypeScript, 08, arch-diagram, code-navigation, system-context), `docs/00-llm-context/`, `docs/README.md`, `file-index.md`, `production-readiness.md`, `release/staging-acceptance.md`.

**Verification**
- `tsc`: clean apart from the known `auth-state` error. `pnpm build`: passes (Svelte compiles the new admin views).
- Full vitest: 1,496 tests pass. The new queue test first failed on order: two jobs queued in the same millisecond tie on `createdAt`. Fixed in the code, not the test: the list sorts by `createdAt, _id` so pages never shift.
- `runbook-paths.test.ts` passes, and every relative link in the edited docs resolves.
- `pnpm dev:full` started: web and worker both connect to the database; `/api/readyz` 200; `/api/admin/ops/queue-jobs` 401 without a session; the removed routes (`/app/admin/execution-plane`, `/api/admin/ops/execution-plane/*`, `/api/files/*`) return 404.
- **Not done:** the signed-in browser check (Ops → Job queue, Workers overview, API console) and a mock Quick Compare through the UI. The local superadmin password couldn't be read here; sign in to check them. The queue → worker → handler path for every job type is covered by the Phase 1–4 tests.

**Notes**
- `LLM_OVERRIDE`: the Python service allowed its override on staging through `EXEC_ENVIRONMENT`. The TypeScript `LLM_OVERRIDE_URL` is refused in every production build, which includes staging. Use mock mode or real providers there.
- `apps/execution-plane/` still exists locally as **untracked** files (`.env`, `.env.local-llm`, `.venv`, `data/jobs.db`, caches; about 101 MB). Nothing reads them. Delete the folder once anything needed is copied out.
- Product notes, PRDs, `docs/03-modules/`, `docs/features/` and scratch docs still mention the execution plane. Phase 7 owns that sweep.

## Phase 6: Provider-neutral Docker deployment and one ops script

No hosting provider is chosen. The image must run unchanged on a VPS with Docker Compose (what `deploy/vps/` does today), AWS Fargate, Google Cloud Run, or any other container host. Provider-specific config waits until a provider is picked, and then it stays a thin layer over the contract below.

**Container contract** (what any platform needs from the image):

- [x] One image, built from one Dockerfile, with one entry point: (Already built; checked 2026-12-19.)
  - `ROLE=web`, `ROLE=worker` or `ROLE=all` starts the long-running process.
  - `migrate` and `maintenance` run once and exit. `migrate` replaces the `bootstrap` target.
- [x] Settings come only from environment variables. A `check-env` command validates them at startup and fails fast with the missing names. (Already built; checked 2026-12-19.)
- [x] `web` listens on `$PORT`. Liveness and readiness endpoints are documented and used by both the compose healthcheck and platform health checks. (Already built; checked 2026-12-19.)
- [x] Logs are JSON to stdout only, with no log files or `logs/` directory in the image. (Already built; checked 2026-12-19.)
- [x] On SIGTERM, stop taking work, finish or release leases, and exit within 10 s. That is Cloud Run's limit; Fargate's default is 30 s. (Already built; checked 2026-12-19.)
- [x] No state on local disk. Uploads use S3-compatible storage: AWS S3, GCS through its S3-compatible API, Cloudflare R2, or a MinIO container for local and LAN setups. Drop the local uploads volume and `FILE_STORAGE_LOCAL_PATH`. (Already built; checked 2026-12-19.)
- [x] `maintenance` runs once per call and holds a Mongo lease, so overlapping runs are harmless. Each platform schedules it with its own tool: host cron or a compose loop, EventBridge Scheduler on AWS, Cloud Scheduler with a Cloud Run job on Google. (Already built; checked 2026-12-19.)
- [x] Platform notes in `deploy/README.md`: (Already built; checked 2026-12-19.)
  - The worker needs CPU when no request is in flight. A Fargate service gives that by default. On Cloud Run it needs instance-based billing ("CPU always allocated") or a worker pool.
  - Atlas needs static egress IPs on every platform.

**Compose stack** (`deploy/compose.yaml`, used for local dev, the LAN server and a VPS):

- [x] Services: (Already built; checked 2026-12-19.)
  - `gateway` (Caddy)
  - `web`, with `--scale`, and Caddy load-balancing across its replicas
  - `worker`, with `--scale`
  - `migrate` and `maintenance`, both one-off
  - `mongo` and `minio` under a `localdb` profile
- [x] Remove the `execution` service and the `_exec` database everywhere: compose, env templates, `check-env.sh`, `backup.sh`, and restore. (Done in Phase 5.)

**One ops script** (`deploy/ops`, one tool for both the developer and the sysadmin). It wraps the existing `deploy/vps/*.sh` rather than replacing them. Every command takes `local` or an environment name (`staging`, `production`):

| Command | Does |
|---|---|
| `ops up local` / `ops down local` | Run the full stack on a laptop (ROLE=all, Mongo, MinIO) |
| `ops check <env>` | Read-only preflight (current `check-env.sh`) |
| `ops provision <env>` | One-time host setup on a VPS (current `provision.sh`) |
| `ops release <env> [git-ref]` | Build, back up, migrate, start, verify, auto-roll back (current `release.sh`) |
| `ops rollback <env>` / `ops status <env>` | Roll back to the previous image / show what's running and its health |
| `ops logs <env> [web\|worker]` | Tail logs for a role |
| `ops scale <env> web=N worker=N` | Change replica counts on compose |
| `ops migrate <env>` / `ops maintenance <env>` | Run a one-off command |
| `ops backup <env>` / `ops restore <env> <archive>` | Mongo dump and object storage copy, then restore |
| `ops shell <env> [mongo]` | A shell in a running container, or `mongosh` against the env's database |
| `ops image build <tag>` / `ops image push <tag>` | Build and push the image to a registry. This is the hand-off point to any managed platform |

- [x] `ops help` lists the commands. Each command prints what it will do before changing anything, and destructive ones (`restore`, `rollback`) ask for confirmation. (Already built; checked 2026-12-19.)
- [x] A shellcheck CI step on `deploy/`. (Already built; checked 2026-12-19.)
- [ ] A smoke test in CI: `ops up local`, wait for readiness, run one mock Quick Compare through the worker, then `ops down local`.

**Scale and resilience check** (on the compose stack, so it doesn't depend on a provider):

- [x] Audit the control plane for per-process state (caches, rate limiters, timers) and move anything that must be shared into Mongo. (Already built; checked 2026-12-19.)
- [x] `ops scale staging web=2 worker=2`: (Already built; checked 2026-12-19.)
  - Run a benchmark, kill one worker mid-run, and confirm another resumes it.
  - Cancel through one web replica while the job runs on the other side, and confirm it stops.
- [x] Autoscaling itself is a managed-platform feature (Fargate service auto scaling, Cloud Run instance limits). Record which signal each role scales on (web: concurrent requests; worker: queued jobs) for when a provider is chosen. Don't build autoscaling for the VPS. (Already built; checked 2026-12-19.)

### Phase 6 build plan (2026-12-11)

**Facts checked**
- **Image:** `apps/control-plane/Dockerfile` already has one `runtime` target with `ROLE=web|worker|all` (`src/runtime/main.ts`). There is a second `bootstrap` target, built from the full build stage, that runs `deploy/vps/bootstrap.sh`: an inline Mongo target check, then `pnpm db:migrate` and `pnpm db:seed` through tsx.
- **Shutdown:** web has no SIGTERM handling of its own. `main.ts` stops the worker (8 s drain) and exits.
- **Logs:** `LOG_SINK` defaults to `stdout`. JSON in production; `pino-pretty` only outside it. The `file` sink (`RotatingLogFile`, `./logs`) exists only for the superadmin logs page (`lib/modules/admin/log-file.ts`), which reads that file. With stdout logs, the page has nothing to show.
- **Storage:** `local` (default `./data/uploads`) or `s3`. The S3 client has no endpoint or path-style setting and always sends `ServerSideEncryption: AES256`, so MinIO, R2 and GCS's S3 interop can't be used. `gcs` is a type value with no implementation.
- **Maintenance:** `maintenance.mjs` POSTs to `/api/internal/maintenance` on web with a shared secret, every 5 min in a loop container. The endpoint runs drift scans, webhook retries, platform jobs, stale-job reconcile, retention and example auto-fill in parallel, **with no lock**. Two overlapping calls run everything twice.
- **Per-process state that breaks at more than one replica:**
  1. **Live updates:** `job-update-bus.ts` is an in-process `EventEmitter`. The worker publishes Quick Compare updates in *its* process; the SSE stream listens in the *web* process. So with web and worker split (the VPS today), the stream never fires and pages fall back to the 30 s poll.
  2. **Registry refresh** runs fire-and-forget inside the web process that got the request (`void executeRegistryRefreshJob(...)`). Cancel only works if it reaches that same replica (`activeAbortControllers` map). A web restart or redeploy kills the run and leaves it `running`.
  3. `lib/middleware/rate-limiter.ts` is per-process, but nothing calls it: dead code. (`apiRateLimitPerMinute` is a stored setting that nothing enforces.)
  4. No other module-level caches. `db-config` caches parsed env only; `lib/find/*` caches run in the browser.
- **Caddy** proxies to `control:4321`, so a second web replica isn't load-balanced reliably.
- CI has one workflow (`web.yml`) and no shellcheck.

**Build steps**

6a. Shared state (code)
- [x] Live updates work across processes: the SSE stream also re-reads the match every 2 s and sends it if it changed. The in-process bus stays as the fast path when web and worker share a process. Mongo change streams would need a replica set, and the local `mongo` container isn't one.
- [x] Registry refresh becomes queue job type `registry_refresh`. The web enqueues; the worker runs it; cancel sets `cancelRequested` like every other job. Remove `activeAbortControllers` and the fire-and-forget call.
- [x] Delete the unused rate limiter, with a note in the review that `apiRateLimitPerMinute` is not enforced.
- [x] Tests: SSE sends a change written by another "process" (direct DB write, no bus); registry refresh enqueue, run and cancel through the queue.

6b. Container contract (code and image)
- [x] `main.ts` takes the commands `migrate` (target check, migrations, seeds; replaces `bootstrap.sh` and the `bootstrap` image), `maintenance` (one run, then exit) and `check-env`, next to `ROLE=web|worker|all`. One image, one entry point. The runtime image gets the compiled migration and seed runners, so it no longer needs tsx.
- [x] Maintenance runs in-process under a Mongo lease (`maintenanceLease` document with an expiry), so overlapping runs skip instead of doubling up. Remove `/api/internal/maintenance`, `maintenance.mjs`, `MAINTENANCE_WORKER_SECRET` and the Caddy `/api/internal` block.
- [x] `check-env` validates the settings each role needs and prints every missing name, then exits 1. Every role runs it at startup, so a bad deploy fails fast.
- [x] SIGTERM in web: stop accepting connections, wait up to 8 s for in-flight requests, exit. Same 8 s budget as the worker.
- [x] Storage: add `FILE_STORAGE_S3_ENDPOINT` and `FILE_STORAGE_S3_FORCE_PATH_STYLE`; send the SSE header only to AWS (no custom endpoint). Drop the `gcs` type: GCS works through its S3 API. `local` stays for bare `pnpm dev` only; the image and every compose stack use S3 (SeaweedFS locally).
- [x] Logs: stdout JSON is the only sink in the image. The superadmin logs page reads the file sink only when `LOG_SINK=file` (local dev); otherwise it says where logs go (`ops logs`, or the platform's log viewer). **Decision 1.**
- [x] Liveness `/api/healthz` (process up) and readiness `/api/readyz` (Mongo reachable) documented in `deploy/README.md` and used by compose.

6c. Compose stack and ops script
- [x] Move `deploy/vps/compose.yaml` to `deploy/compose.yaml`. Services: `gateway`, `web` (scalable), `worker` (scalable), `migrate` and `maintenance` (one-off, `tools` profile), `mongo` (`localdb`) and object storage (`localstorage`; SeaweedFS, since MinIO images can no longer be pulled). No uploads volume. Caddy load-balances with `dynamic a web 4321`, so new replicas are picked up.
- [x] Maintenance on compose: a small `scheduler` service runs `maintenance` every 5 min (a shell loop around the same image's command). On a managed platform, use its scheduler instead.
- [x] `deploy/ops`: one bash script with the commands in the table above. `local` uses a local env file and builds from the working tree; `staging`/`production` wrap the existing `release.sh`, `check-env.sh`, `provision.sh` and `backup.sh`. It prints its plan before changing anything; `restore` and `rollback` ask for confirmation. `backup` copies the Mongo dump and the bucket (`aws s3 sync` in a one-off AWS CLI container).
- [x] `ops image build|push <tag>` for managed platforms.
- [x] CI: shellcheck on `deploy/`; smoke job runs `ops up local`, waits for readiness, runs one mock Quick Compare through the worker by API, then `ops down local`.

6d. Scale check, docs and verify
- [x] On the local compose stack (no staging host exists yet): `ops scale local web=2 worker=2`. Kill a worker mid-benchmark and confirm another resumes it. Cancel through one web replica and confirm the job stops. Watch a Quick Compare update live through either replica.
- [x] `deploy/README.md`: container contract, health endpoints, per-platform notes (Cloud Run worker CPU, Atlas static egress), scaling signals (web: concurrent requests; worker: queued jobs).
- [x] Update the runbooks, `deploy/vps/README.md`, `DeploymentGuide.md`, `SETUP.md` and the env templates in the same commit (AGENTS.md rule).
- [x] `tsc`, `pnpm build`, the full vitest run, `runbook-paths`, shellcheck, `docker build` and the local smoke test.

**Decisions (defaults chosen; say if you want otherwise)**
1. **Superadmin logs page:** it works only with `LOG_SINK=file` (local dev). Deployed environments read logs with `ops logs` or the platform's viewer. The alternative is to also write recent log lines to a capped Mongo collection, so the page works everywhere. That costs a write per log line.
2. **Maintenance becomes a command in the image**, not an HTTP call into web. The endpoint and its shared secret go.
3. **Registry refresh moves into the job queue** (it is the last background work that runs outside the queue).
4. **Bare `pnpm dev` keeps local-disk uploads**, so it needs no Docker; everything built from the image uses S3/MinIO.
5. **The scale check runs on the local compose stack**, since there is no staging host yet. It is repeated on staging once one exists.

### Phase 6 review (2026-12-11)

**Checked**
- `tsc`: only the existing `auth-state.svelte.ts` `$state` error. `pnpm build` passes. Full vitest: 220 files, 1514 tests pass, including `runbook-paths`.
- shellcheck (`-S warning`) on `deploy/ops` and `deploy/vps/*.sh`, and `docker compose config` with every profile, both in the CI job's form, pass.
- `deploy/ops up local` builds the image, runs `migrate` on an empty `wisestack_local` (44 migrations and the seeds) and starts gateway, web, worker, scheduler, MongoDB and SeaweedFS. Readiness is ok through the gateway.
- At `web=2 worker=2`:
  - `ops smoke local` passes: sign-in through the gateway, a mock Quick Compare, completed by a worker.
  - A 4000-case mock benchmark was SIGKILLed with its worker mid-run (908/4000). The other worker claimed it when the 60 s lease ran out and completed it on attempt 2. The checkpoints were then deleted.
  - A cancel sent through the gateway (either web replica) stopped a running benchmark on a worker in another container within about 2 s; the benchmark was marked cancelled.
  - Stopping one web replica took under a second, and the gateway kept answering 200.
- `ops maintenance local` and the scheduler both log `maintenance done`.
- Backup and restore: a test object and a marker collection were backed up, deleted, then restored; both came back. `ops restore` now stops web, worker and scheduler around the restore and starts them again.
- `ops reset-password local` changed the superadmin password (new image command `reset-password`).

**Found and fixed along the way**
- The Docker image never built: `build:runtime` called `vite` without declaring it (a Phase 1 bug). Root devDependency `vite@6.4.1` added. The Svelte and Tailwind Vite plugins now resolve to it too.
- MinIO images can no longer be pulled (Docker Hub, quay.io and bitnami all failed), so local and LAN storage is SeaweedFS 4.57. Its S3 API takes the same AWS keys and refuses a wrong secret.
- better-auth kept sign-in rate-limit counts in memory, so each web replica had its own limit. They are now in MongoDB (`rateLimits`, migration 044 adds the key index).
- A compose `${bucket}` inside the bucket-creation script was being interpolated by Compose. Now plain string concatenation.
- The smoke test needs a team: it creates a "Smoke" team in the superadmin's org and selects it by cookie.

**Not done, or still open**
- `apiRateLimitPerMinute` is a stored setting that nothing enforces. The dead per-process rate limiter was deleted, not replaced.
- Not run on a real host or a managed platform. The managed-platform notes in `deploy/README.md` are untested.
- The live-update fallback (re-read every 2 s) is unit-tested, not watched in a browser across replicas. The smoke test polls the API.
- Restore on staging (acceptance row 15) is still to be rehearsed on a real host.

## Phase 7: Docs

- [ ] Rewrite `docs/02-architecture/02-containers.md`, `04-infrastructure.md` and `05-eval-pipeline.md`, plus `deploy/README.md`, `deploy/vps/README.md`, `DeploymentGuide.md`, `SETUP.md`, the README, and runbooks 01 and 10, for one app with two roles.
- [ ] Grep for `execution plane`, `EXECUTION_PLANE_URL` and `contracts/` across `docs/` and fix or archive every hit. `runbook-paths.test.ts` passes.


### Phase 7 build plan (2026-12-11)

**Facts checked**
- Already done in Phase 6: `02-containers.md`, `04-infrastructure.md`, `arch-diagram.md`, `deploy/README.md`, `deploy/vps/README.md`, `DeploymentGuide.md`, the README, runbooks 10 and 13. `05-eval-pipeline.md`, `SETUP.md` and runbook 01 have no stale references; `SETUP.md`'s note about an old `apps/execution-plane/` folder is deliberate.
- 40 files outside `docs/archive`, `docs/plans` and `docs/chat-history` still mention the execution plane, `contracts/`, `EXECUTION_PLANE_URL`, `INTERNAL_SERVICE_TOKEN` or FastAPI. They fall into three groups:
  1. **Living docs that describe how things work today (fix), 26 files:**
     - `docs/03-modules/`: admin (module-context, implementation-status), benchmark (both), golden-synthesis (both), quick-compare, drift, finops, model-scoring, billing `TODOS.md`, and provider-connections `security-design.md`. The security design describes job credential grants redeemed by the execution plane; the code resolves provider keys in the worker per call, with no key in the queued job.
     - `docs/features/`: benchmarks README, config, ops and `workflows/runs/spec.md`; quick-compare ops.
     - `docs/application-features.md`.
     - `docs/00-product/`: platform-ops, golden-synthesis, e2e-test-scenarios, personas, system-use-cases, user-stories-by-module, the PRD v3 draft, and `docs/00_-requirements/product-requirements-document.md` ("living document").
     - Two code-adjacent design notes, `features/benchmarks/ui/metrics/design.md` and `ui/trace/design.md`, which list the removed `cross-service-contracts` module as a dependency.
  2. **Designs for modules that were never built (archive), 5 files:** `lib/modules/{eval-orchestrator,trace-metadata,realtime,metrics-aggregation}/` each hold only a `design.md`, written around HTTP calls to the execution plane. `docs/scratch/eval-requirements.md` is a scratch draft of the same era.
  3. **Dated records (leave as history):** the 2026-10-21 pricing review, the 2026-11-28 PRD v3 gap review, the project-brief changelog, `production-readiness.md`'s "Removed" list, and the `execution.env` warning in `check-env.sh`. They say what was true on their date.
- Removed things the living docs still name: the `/api/admin/ops/execution-plane/*` routes, `pages/api/internal/`, `contracts/`, `cross-service-contracts`, `benchmark-backend-client` and `test/support/execution-plane`.
- Runbooks: every deploy operation is an `ops` command now. The raw commands left are local-dev `curl` checks and `db.` queries, which on a deployed stack run in `deploy/ops shell <env> mongo`. Only Atlas and DNS setup need a provider console, and the VPS playbook covers both.

**Build steps**
- [x] Fix group 1: describe the worker, the MongoDB job queue and the queue-based cancel, using the real routes and modules. Remove the removed routes and modules from API and file tables. Rewrite the provider-connections security design to match the code (keys decrypted in the worker per call; nothing secret in `jobQueue`), and keep the grant design as a "not built" alternative.
- [x] Archive group 2 with `git mv` into `docs/archive/unbuilt-modules/` and `docs/archive/scratch/`, and delete the empty module folders. Add a one-line archive note at the top of each.
- [x] Group 3: leave the text. Add one dated note to the top of the pricing review and the PRD v3 gap review: "Written when jobs ran in the Python execution plane; it was removed on 2026-12-11."
- [x] Runbooks README: one line saying the `db.` queries run in `deploy/ops shell <env> mongo` on a deployed stack.
- [x] Fix every link the moves break (`docs/file-index.md` and others).
- [x] Verify: the grep above returns only archive, plans, chat-history and group 3; `runbook-paths` and the full vitest run pass; `git grep -i execution-plane` returns only archived docs, history and the deliberate SETUP/check-env lines.

**Decisions (defaults chosen; say if you want otherwise)**
1. **Archive, don't delete,** the four never-built module designs and the scratch draft. Deleting them is cleaner; archiving keeps the reasoning, as `docs/archive/` already does for v1 requirements.
2. **Dated reviews and changelogs keep their original wording,** with one dated note. Rewriting them would misstate what was decided at the time.
3. **The provider-key security design is rewritten to match the code.** The single-use grant design moves to a short "considered, not built" section, not deleted.
4. **Product docs are fixed in place,** not archived: the PRD v3 draft and the requirements doc are still current, and only their architecture sentences change.

### Phase 7 review (2026-12-12)

**Changed**
- Module docs (`docs/03-modules/`): admin ×2, benchmark ×2, golden-synthesis ×2, quick-compare, drift, finops, model-scoring, billing `TODOS.md`. They now describe the `jobQueue` job types, the worker, queue-based cancel and the real Platform Ops routes (`quick-compare-jobs`, `queue-jobs`). The removed `/api/admin/ops/execution-plane/*` and `/api/internal/benchmarks/*` routes, `contracts/`, `cross-service-contracts` and `benchmark-backend-client` are gone from them.
- Provider-connections `security-design.md`: "Today" and "Use in jobs" match the code (queued payloads carry ids; the worker decrypts per call in `resolve-credentials.ts`). The single-use grant design is kept as "Considered, not built", and the threat table and open questions drop the grant rows.
- Feature docs: benchmarks README, config, ops, `workflows/runs/spec.md`; quick-compare ops; `application-features.md`; `release/staging-acceptance.md` (no Python workflow in the release gate).
- Product docs, fixed in place: `platform-ops.md` (tabs are now Overview, Eval runs, Synthesis, Quick Compare, Job queue; a Workers block replaces execution-plane health; the "two lists" section is gone), golden-synthesis, e2e-test-scenarios, personas, system-use-cases (`jobQueue` and `benchmarkUnitCheckpoints` replace the planned trace and metrics collections), user stories, the PRD v3 draft and the 2.x PRD.
- `00-llm-context/main-modules-summary.md`: rows 24–27 point at the archive; registry refresh runs as a `registry_refresh` queue job.
- Runbooks: the README has a "Commands in these pages" note (`db.` queries run in `deploy/ops shell <env> mongo` on a deployed stack), and row 13 says "scheduler". Runbooks 08 and 13 say "maintenance command", not "endpoint".
- Archived with `git mv`, each with a dated note: the four unbuilt module designs, plus the scratch draft, into `docs/archive/unbuilt-modules/` and `docs/archive/scratch/`. Their empty folders are removed. `docs/file-index.md` is updated.
- Dated notes at the top of the 2026-10-21 pricing review and the PRD v3 gap review.

**Changed from the plan**
- The benchmark UI designs `ui/trace/design.md` and `ui/metrics/design.md` were archived (as `benchmark-trace-ui.md` and `benchmark-metrics-ui.md`) instead of edited. Each folder held only that file. Both designs are built on the unbuilt realtime, trace-metadata and metrics-aggregation modules, so they belong with them. The benchmark module doc gains a short "Not built" section pointing at the archive.

**Checked**
- `pnpm test:run`: 220 files, 1514 tests passed, including `runbook-paths` (16).
- A script resolved every relative link in the changed and moved docs. The one broken link (an archived design linking to the removed `benchmark-backend-client`) is now plain text.
- `git grep -i execution-plane` (excluding the user's untracked `apps/execution-plane/`) returns only the archive, `docs/plans`, the pricing review (dated record) and the deliberate `SETUP.md` line. The wider grep adds only `check-env.sh`'s `execution.env` warning, the project-brief changelog, the PRD v3 gap review and production-readiness's "Removed" list. All are dated records or deliberate.

**Not done**
- The e2e suite and CI have not run on this branch. Nothing is pushed.
- `goldenSynthesisJobs.executionJobId` is still the field name for the queue job id. Renaming it is a code and migration change, not a docs one, so it is left as is.

## Done when

- [ ] `pnpm test`, the e2e suite and CI pass with no Python and no mock server.
  - 2026-12-13, run locally like the CI smoke job (throwaway MongoDB, `ROLE=all`, `INFERENCE_MODE=mock`, no Python):
    - Unit tests: 1514 passed.
    - `astro check`: 0 errors.
    - shellcheck and `compose config`: pass.
    - The Docker stack job passed in Phase 6.
    - Full e2e suite: 23 passed, 13 failed, 2 skipped. **`main` (9868c777) fails the same 13 tests**, so this branch adds no failures.
    - Every failure is an outdated selector on a page this branch didn't change: a locator matching two elements, or text the page no longer shows. The pages are registry, projects hub, decision history, members/invites, billing, tenants, admin registry, org switcher, and one API 403 check.
    - The CI smoke specs and every job flow pass: Quick Compare, datasets, benchmark run, share/export, and the tenant and assume-org flows.
    - Still open: fix the 13 outdated specs (separate work), and see CI run once the branch is pushed.
  - 2026-12-13, after merging into `main` (cd98b575):
    - Unit tests: 1514 passed. `astro check`: 0 errors.
    - Full e2e suite: 35 passed, 1 failed, 2 skipped.
    - The failure is E2E-F6-001: the Invite Member dialog never opened. That spec passes 15 of 15 when run alone (`--repeat-each=5`), so it's a flaky click before the page is ready under full-suite load, not a regression.
    - Fixed: `MemberManager.svelte` keeps Invite Member disabled until the component hydrates (the same `hydrated` flag `LoginForm.svelte` uses), so a click can't land before the handler exists, and Playwright's `click()` waits for it. Two full runs afterwards: 36 passed, 0 failed, 2 skipped each. Still open: GitHub CI on `main` once it is pushed.
- [x] `git grep -i execution-plane` returns only archived docs (plus dated records and the deliberate `SETUP.md` line; Phase 7).
- [x] The scale and resilience check in Phase 6 passes (on the local compose stack; repeat on staging once a host exists).
- [x] Every operation in the runbooks is an `ops` command. Nothing needs a provider console (Atlas and DNS setup are in the VPS playbook; Phase 7).

## Open decisions (defaults chosen; say if you want otherwise)

1. **Queue:** MongoDB `jobs` collection, not Redis or BullMQ. That's one less service to run.
2. **Worker:** a separate process role from the same image, not jobs inside the web process. This keeps provider fan-out and PDF parsing from slowing page renders, and lets each role scale on its own signal.

# Superadmin can't assume an org from the tenant page (2026-12-10)

Status: done. Committed on `fix/assume-org`, branched from `main`.

**Symptom:** On `/app/admin/tenants/<orgId>`, **Assume organization** shows "Could not assume this organization. Try again."

**Root cause:** `TenantDetail.svelte` posts `{ organizationId }` to `POST /api/superadmin/assume-org`. The route reads only `orgId`, so it answers 400 `VALIDATION_ERROR`. `git log` shows the button sent `organizationId` from the day it was added (f4c9768, 2026-02-27). The route read `orgId` from the day it was created (0ddd001, 2026-02-23). No later commit changed either side, so the tenant-page button never worked. The header switcher (`AssumeOrgSwitcher.svelte`) sends `orgId` and still works. That is probably why this looked like a recent regression.

- [x] Reproduce: read both callers and the route; tested the route with each body shape (vitest).
- [x] Find the change: f4c9768 added the button with the wrong key.
- [x] Fix: one client helper (`apps/control-plane/src/lib/assume-org-api.ts`) builds the request for both callers. The route takes its body type from that helper, so the two sides can't drift apart again.
- [x] Vitest: `apps/control-plane/src/test/modules/superadmin/assume-org.test.ts` sends the helper's request through the real route and expects 200 with the cookie set. It also shows the old `organizationId` body gets 400.
- [x] E2E: `test/e2e/superadmin.spec.ts` clicks **Assume organization** on a tenant page and expects "Viewing as: <org>".
- [x] Runbook 05 gets an "Assume an organization" section.
- [x] Run the tests. Show the new test fails with the old body and passes with the fix.

## Review

- Vitest `assume-org.test.ts`: 5/5 pass. With the helper sending the old `{ organizationId }` body, 2 fail with "expected 400 to be 200", the same 400 the tenant page got.
- Related suites (runbook paths, app-user-context, superadmin, organization): 60/60 pass.
- The dev server compiles both components with the helper import. svelte-check reports no new errors in the touched files. The `org.operational` errors in `TenantDetail.svelte` were already there.
- E2E F2-003 passes with installed Chrome once `.env.e2e` had working logins. With the old `{ organizationId }` request put back in `TenantDetail.svelte`, it fails: the page stays on the tenant URL.
- Found by F2-003: after assuming, the dashboard header said "Viewing as: All organizations". `apps/control-plane/src/pages/app/index.astro` passed that label for every superadmin, since 2e17b0a. It now passes the org's name while one is assumed.
- Test flake: the header's Clear button is server-rendered, so a click before hydration did nothing under parallel load. The spec's `clearAssumedOrg` helper retries the click until the banner is gone.

## Follow-up: "Assume" on each row of the tenants list (2026-12-10)

Requested: superadmins can assume an org straight from `/app/admin/tenants`, without opening it first. This is its own commit on `fix/assume-org`, after the bug fix.

- [x] `assumeOrgAndOpenApp` in `apps/control-plane/src/lib/assume-org-api.ts` assumes the org, then opens `/app`. The tenant page and the list rows both use it, so there is one path.
- [x] `TenantList.svelte` has an **Assume** button per row (`aria-label="Assume <org>"`), shown only when `canAssume` is set. `tenants.astro` passes `ctx.isSuperadmin`. Other users are already redirected off the page.
- [x] Vitest: 3 more cases in `assume-org.test.ts` (opens the app on success; opens nothing on 403, 404 or a network error). 8/8 pass.
- [x] E2E: F2-003, F2-004 (superadmin assumes from a row) and F2-005 (org admin gets no list and no Assume) pass, 3/3 on three parallel runs in a row.
- [x] Checked by hand in the browser pane, signed in as an org member: `/app/admin/tenants` redirects to `/app` with no Assume buttons. The dev server compiles `TenantList.svelte` with the helper import.
- [x] Runbook 05 lists the third entry point.

# Green CI on main (2026-12-10)

All three CI jobs failed on main (f43c3c2 and the two commits before it).

- [x] **python**: `pip install` takes the newest Ruff and Black. Ruff 0.17's default rules flagged 21 errors (import sorting, an unused import, `asyncio.TimeoutError`). Fixed with `ruff --fix`. Of the 4 left by hand: one implicit string concatenation in a list is now parenthesized, and three `TRY004` (raise `TypeError` for a wrong type) are kept as `ValueError` with `# noqa`, because they report bad model output and their callers catch `ValueError`. Black, hidden behind Ruff until now, wanted 53 files reformatted; applied.
- [x] **Browser smoke**: `ubuntu-latest` moved to 26.04, where Playwright 1.58 cannot install Chromium. The smoke job is pinned to `ubuntu-24.04`.
- [x] **Unit tests**: `registry-refresh-credentials.test.ts` connected to a real MongoDB through `.env.e2e`. It now uses the in-memory helper like the other DB tests, and the helper it used (`test/helpers/test-config.ts`, no other callers) is deleted.
- [x] **Unit tests**: `runbook-paths.test.ts` failed on `apps/control-plane/.env` and `apps/execution-plane/.env`, which are git-ignored. The test now skips paths `git check-ignore` reports; the runbook README says so.

Review: locally, Ruff and Black pass, pytest 233 passed; `astro check`, build, 1420 unit tests, contract checksums and mock isolation pass. The smoke job's runner change can only be proven in GitHub Actions.

# New org and new user readiness: drafting, dataset limits, credits (2026-12-09)

Status: A–C implemented and checked in the browser, not committed. See the review at the end of this section.

## What a new org hits today

1. **No drafting model, so drafting fails for everyone.** `resolvePlatformModel("goldenSynthesis")` checks the global system config, then `SYNTHESIS_INFERENCE_ID`, and has no default after that. A fresh install with provider keys still has no model, so case drafting, criteria drafting and dataset generation all fail with "No model is set up…". Only a superadmin can fix it (Admin → Platform models). Org admins cannot.
2. **A hidden 1-dataset cap on the free plan contradicts billing.** `plan-config.ts` says the project cap is the only plan restriction, and billing's `limitsForPlan` sets `maxGoldenDatasets` to unlimited. But `GoldenDatasetService.checkDatasetLimitForCreate` reads a separate table, `TIER_DATASET_LIMITS` (`free: 1`). It also ignores the per-org overrides stored on the billing account. A new free org with 1,000 seed credits can make one dataset, then gets "reached the dataset limit (1)", while Settings → Billing shows datasets as unlimited. The same split exists for projects: `TIER_PROJECT_LIMITS` ignores stored overrides.
3. **Credits are checked only at the end.** Generation charges 2 credits per case and 1 per document, at commit. The job starts without checking the balance. A user can wait through a whole generation, review the cases, and then fail at Save with "insufficient credits".
4. **Members can't see the balance.** `GET /billing/credits` needs `billing.view`, so an org member gets a 403 (seen in the browser check). The cost shown before generating means nothing if they can't see what they have.
5. **Onboarding sets nothing up for AI work.** `OnboardingWizard` has three steps: Organization, Invite, Get started. `createOrganization` creates the billing account, default team and owner membership, but no defaults for models or spend.

## Proposed changes (revised 2026-12-09: defaults come from superadmin settings and onboarding, not hard-coded fallbacks)

The model fix moves into settings. Superadmin defaults per modality are the source a new org starts from, and onboarding shows them to the org admin, already filled in. The limit and credit fixes are bugs and are needed either way.

### A. Superadmin default models per modality (replaces the hard-coded fallback)
- [x] Admin → Platform models becomes **Default models**, one row per modality:
  - **Text**: drafting cases and criteria, and generating from contexts or documents.
  - **Image**: pre-filling field extraction cases from images (`from_images`). Only models whose registry `inputModalities` include `image` can be picked.
  - **Audio / video**: shown as "Not used by any feature yet". The picker lists only models with audio or video input, so the default is ready when a feature arrives. No runtime change now.
- [x] Each row shows the model in effect and where it comes from (*Set here*, *Environment*, *Seeded default*). It also has a model picker filtered to eligible models of that modality, and **Reset to seeded default**.
- [x] A first-boot **seed** writes sensible defaults (a small, cheap text model and a vision model reachable through the configured provider), so a fresh install works with no admin action. A seed is better than a code constant: it is visible and editable in the same screen. The existing `platformModels.goldenSynthesis` key becomes the Text row (renamed in the UI only), and `SYNTHESIS_INFERENCE_ID` still works as the env source.
- [x] Synthesis jobs pick the model by modality: `from_images` uses Image, everything else uses Text.

### B. Org AI defaults, set at org creation (your P1, giving the P0 experience)
- [x] An onboarding step **AI defaults** between Organization and Invite. It is filled in from section A ("Text: GPT-x mini (platform default)", "Image: …"), along with a per-generation credit cap (200) and the starting balance ("1,000 credits"). One click on **Use these defaults** keeps the platform defaults, so the org follows later superadmin changes. Picking a model stores an org override.
- [x] The same controls live under Settings → AI defaults (org admin). They are stored at org scope in `SystemConfigService`.
- [x] Resolution: org override → superadmin default for that modality → env. When nothing resolves, the message names who can fix it: an org admin (Settings → AI defaults) if they can choose models, otherwise a platform admin.
- [x] Existing orgs have no override, so they follow the platform defaults. No migration is needed.

### C. Bugs to fix regardless
- [x] **One source of truth for plan limits**: delete `TIER_DATASET_LIMITS` and `TIER_PROJECT_LIMITS`, and check through `BillingService.checkLimit`. Datasets become unlimited, as billing already says, still bounded by storage and credits.
- [x] **Credits checked up front**: refuse a generation job whose estimate is above the balance or the org's per-generation cap, before any work. Drafting costs 2 credits a case.
- [x] **Balance visible** to anyone who can create datasets (`{ balance, enough }`). The dataset picker warns about limits and balance before anyone writes cases.

## Verification
- Unit: model resolution order (org → platform → env → default → none), limit checks through billing (with overrides), credit pre-check and draft charging.
- Browser, with a new free org: sign up → onboarding keeps defaults → Quick Compare → Create cases from this prompt drafts 3 cases → save a second dataset → run the benchmark.

## Open questions
- Which models to seed for Text and Image (proposed: the cheapest capable model from the configured provider).
- Should drafting cost credits (proposed: 2 credits a case), or stay free with a per-org daily cap?
- Default per-generation cap (proposed 200 credits) and whether the monthly budget starts off (proposed).

## Review (2026-12-09)

What changed from the proposal:
- **No seed for defaults.** Provider connections don't exist when seeds run, so a seed can't know which model is reachable. Instead the default is picked automatically the first time it's needed (a preferred cheap model the provider connections can call, else the cheapest paid one that suits the input) and stored as `platformModels.defaults.<useCase>`. It's visible and editable on Admin → Default models, with "Pick the default again" and "Reset to default".
- **Resolution order:** org choice → superadmin choice → `SYNTHESIS_INFERENCE_ID` (text only) → stored default → unset.
- **Drafting costs credits:** 2 a case, charged once when the draft is ready (an atomic status transition guards against double charges). Criteria drafts stay free.
- **Limits:** per-generation cap (default 200) and an optional monthly budget, under `aiDefaults.*` at org scope. Org admins get an in-app notification once a month at 80% (event `credits.generation_budget_warning`).
- **Dataset and project caps** now read `effectiveOrgLimits` (plan defaults plus billing-account overrides). `TIER_DATASET_LIMITS`, `TIER_SAMPLE_DATASET_CARVEOUT` and `TIER_PROJECT_LIMITS` are gone; the example-slice allowance is kept.
- **Balance for dataset creators:** `GET /datasets/generation-credits` returns `{ balance, available }`. The prompt panel shows "6 credits · N left", won't start a draft it can't pay for, and explains why. Not done: a separate warning in the dataset picker. It seemed redundant once the panel shows the cost.

Verified:
- Tests: vitest 1383 passed, including new `ai-defaults`, platform-models (default pick, org override, image modality) and case-draft (charge once, balance and cap refusals). pytest 233 passed. Contracts OK. svelte-check is clean for the touched files.
- Browser (Organization 1, team member): drafting picked `openai/gpt-4o-mini` automatically, drafted 3 cases and charged 6 credits once. The AI defaults tab is hidden from members and the page redirects them.
- Browser (superadmin): Default models lists Text and Image with the automatic default. Image search lists only image-reading models. Choosing one shows "Chosen here", and "Reset to default" restores the default (left reset). Settings → AI defaults shows the balance and the models, rejects a non-numeric limit, saves 300 / 5,000, and was put back to 200 with no budget.
- Browser (superadmin), Audio / video: the search lists only chat models that take audio or video (Nova 2 Lite yes; deepgram/nova-3 and gpt-4o-mini no). The server rejects both of those with matching reasons. Choosing a model shows "Not used yet" plus "Chosen here", and "Clear" removes it. Unit test added.
- Browser, a throwaway new user ("Onboarding Check", org "Test org onboarding check", free plan) went through every step: sign-up, then onboarding (4 steps; AI defaults showed 1,000 credits and the default models; the org chose Gemini 3.1 Flash Lite for Text; "Use these defaults" stored the 200 cap), then a project, a 1-credit Quick Compare and a benchmark. "Create cases from this prompt" drafted 3 cases with the org's own model (charged 6 credits). Two datasets saved, with no limit error. Ledger: 1000 − 1 − 6 − 6 = 987.
- Seen but not changed: Gemini Flash Lite drafts drift off-topic and can be wrong (one expected answer was incorrect). The "Drafted, check it" badge covers this. The header credit badge doesn't refresh until the page reloads (predates this work).
- Fixed during the checks: unused rows read "None chosen yet" and show their source; a clear message for models that don't write text; onboarding text after an org changes a model. Also not checked: actually saving a second dataset. The free org's effective dataset limit is unlimited, which a test covers.

# Benchmark wizard: "Build dataset from prompt" redesign (2026-12-09)

Status: implemented and checked in the browser, not committed.

## What is wrong today

**Why Save stays disabled with every starred field filled.** The panel stars only *Dataset Name* and *What are you testing?*. `canSubmitImport` in `DatasetIntakeShell.svelte:131` has a third, hidden rule: when the panel opened from a prompt, every case needs a non-empty *Expected value*. The starter case opens with an empty one, and so does every case added with *Add typed sample*. Nothing is starred and nothing says why the button is off. The rule also applies to rubric task types (Research, Something else), where an expected answer is optional.

**Why the flow is hard to use.**
- The button opens the generic *Upload a file* panel. It shows the golden-dataset help, a 9-option task picker, name and description, a file drop zone and *Browse Files*, "JSON and JSONL must contain typed samples…", and an *Add typed sample* button. The prompt case sits at the bottom.
- Cases show developer terms: a raw `text_generation` kind select, *Tags, comma separated*, *Expected value*. A preview table below repeats the same cases.
- The prompt appears twice: in the wizard's *Prompt from the Quick Compare* box and as the case input.
- The user must type every case and expected answer by hand. Nothing uses the prompt to get them started.
- The header has two creation buttons (*Build dataset from prompt*, *Add dataset* menu).

## Target flow

The user clicks **Create cases from this prompt**. A focused panel opens:

1. **Cases first.** The panel immediately drafts 3 cases with an LLM, using the Quick Compare prompt and context (and scenario, when there is one). The Quick Compare prompt is case 1, so the user's real input is always included. Each case is a card: *Input*, *Expected answer*, remove. Buttons: *Draft 3 more*, *Add a case*.
2. **Smart defaults.** Name prefilled (`<benchmark name> cases`). Task type prefilled from the scenario family (`taskTypeForFamily`), else *Answer questions*. Both editable in a small *Dataset settings* row. Description is under *More options*.
3. **Clear rules.** A required expected answer is starred, and an empty one shows "Add the expected answer" on its card. Rubric task types mark it optional. Under the Save button, one line says what is missing ("2 cases need an expected answer").
4. **One action.** *Save 3 cases and use them* saves the dataset, selects it in the wizard, and enables *Continue to run*.

If drafting fails or times out, the panel keeps case 1 and says "Could not draft cases. Write them yourself or try again." Saving never depends on the LLM.

## Plan

**Execution plane (Python)**
- [x] Add `draft_cases` mode next to `draft_criteria`: `schemas.py` mode literal plus options (`case_prompt`, `case_context`, `task_label`, `case_count` ≤ 5).
- [x] New `jobs/synthesis/case_draft.py`: prompt builder, JSON parser (`{"cases":[{"input","expected"}]}`), mock drafts for the mock runner. Follow `criteria_draft.py`.
- [x] Wire it into `synthesis_live_runner.py` and `synthesis_runner.py` (same retry loop as criteria). Return results as `draft_samples` so the existing job read path carries them.
- [x] Tests: parser (fenced JSON, too few cases, bad shape), mock runner, live runner with a fake client.

**Control plane: API and service**
- [x] `golden-synthesis.schema.ts` / `.service.ts`: accept `draft_cases`, need a prompt, create no dataset, keep it out of the drafts list (like `draft_criteria`), map results to typed `text_generation` samples.
- [x] `synthesis-jobs/index.ts`: read `casePrompt`, `caseContext`, `caseCount`; no name needed for this mode.
- [x] Service tests for the new mode.

**Control plane: UI**
- [x] New `components/datasets/intake/PromptCaseBuilder.svelte`: the panel above (draft on open, case cards, settings row, Save with reason). Reuse the job start/poll helper pulled out of `CriteriaEditor.svelte` into one shared function.
- [x] `DatasetImportSlideOver.svelte`: a `prompt` intent renders `PromptCaseBuilder` instead of the generic uploader. Title "Create cases from your prompt".
- [x] `BenchmarkDatasetPicker.svelte`: rename the button; when there are no datasets yet, make it the primary action in the empty state.
- [x] `BenchmarkCreationWizard.svelte`: collapse the *Prompt from the Quick Compare* box by default once a dataset is selected.
- [x] Generic upload panel (all entry points): under *Save Dataset*, say why it is disabled. Expected-answer rule: required unless the task type uses criteria.
- [x] Hand-authored cases in `GoldenImportPanel.svelte`: label *Expected answer*, hide the raw kind select and tags behind *More*, drop the duplicate preview table when cases are authored in place.
- [x] Tests: `canSubmit` rules as a pure function with unit tests; component test for the builder (draft success, draft failure, save).

**Verification**
- [x] `pnpm` typecheck, unit tests, execution-plane `pytest`.
- [ ] In the browser, from the given benchmark draft: open the builder, get 3 drafted cases, edit one, save, confirm the dataset is selected and *Submit benchmark* is reachable. Repeat with the mock runner and with drafting failing.

## Review (2026-12-09)

- **Drafting.** `draft_cases` is a draft-only job mode like `draft_criteria`: prompt, optional context, task label, 1–5 cases. It is never committed, so it costs no credits. Python: `jobs/synthesis/case_draft.py`, wired into the mock and live runners. Control plane: schema, service (`caseDraftOf`, sync maps drafts to typed `text_generation` samples), request contract (zod and JSON, checksums regenerated), and API route. The prompt and context get the same PII scan as pasted contexts.
- **Panel.** `PromptCaseBuilder.svelte` opens from *Create cases from this prompt*, and also from the empty dataset list when there is a Quick Compare prompt. Case 1 is the prompt. 3 cases are drafted on open. The name is prefilled from the benchmark, and the task type comes from the scenario (`scenarioTaskType`). Criteria task types show the criteria editor and make expected answers optional. Save posts the dataset, and the wizard selects it.
- **Upload panel.** The old `initialSample` path is gone. Save shows why it is off (`authoredDatasetBlocker`). Typed cases have labelled Input / Expected answer fields, a Remove button, and *More* holding answer type and tags. The preview table shows only for files. The expected-answer rule applies only to typed cases, so file uploads behave as before.
- **Shared.** `lib/datasets/case-authoring.ts` holds the save rules and `runDraftJob`, which `CriteriaEditor` now uses as well.
- **Tests.** New: `test_case_draft.py` (8), `case-draft.test.ts` (3), `case-authoring.test.ts` (8). Full suites: pytest 233 passed, vitest 1373 passed, contracts OK. svelte-check has no new errors in the touched files. The one left in `DatasetIntakeShell` (line 85) was already there.
- **Browser check (local, Organization 1).** The panel opens with case 1 badged "Your prompt". The name is prefilled ("Receipt Image Data Extractor cases"). Save names what is missing, and inline errors appear on empty cases. The upload panel shows "Name the dataset." and labelled case fields, with no preview table for typed cases. Two fixes came out of the check. Drafting showed the raw code `model_required`, because no Golden synthesis platform model is set here; it now gets a plain message (`MODEL_REQUIRED_MESSAGE`, with a test). The badge key did not match, and the button said "Save 1 case and use them". Not checked: successful drafting (no synthesis model set), and Save through to Run. Saving was refused with "Organization has reached the dataset limit (1) for its current plan". That limit, shown at the bottom of the old panel, is probably what blocked the original run. Nothing was saved.
- **Decisions.** Cases are drafted on open (free). *Generate dataset* (documents / contexts) is unchanged.

# First cloud deployment (2026-12-07)

Neither staging nor production exists. Build one deployment path that can bring up both from scratch.

**Initial target:** a rented Linux VPS with a stable public IP, both services in containers, and MongoDB Atlas. Give staging and production separate Atlas databases, credentials, storage, and app secrets. Keep the execution plane reachable only by the control plane over the container network. Put HTTPS in front of the control plane. Keep both images portable so either service can move to Fly.io or a dedicated VM.

- [x] Add a standalone Node container build for the Astro control plane and a Compose definition for both services, with health checks and persistent upload storage. Reuse the Python Dockerfile.
- [x] Add a VPS playbook for DNS and TLS, container runtime setup, Atlas network access and scoped database users, secret injection, persistent storage, and backups. Document the staging and production inputs and how to keep them separate.
- [x] Add a first-boot script that validates the target database and runs migrations and production seeds once per deployment before accepting traffic. Reuse `scripts/initdb` and its version tracking. Make a second run safe. Keep existing migration files unless a clean-database test identifies a concrete reason to consolidate them.
- [x] Add a release script and playbook to deploy both services from an identified commit, invoke scheduled maintenance, check readiness, and roll back to the previous images. Document when a schema change requires a database restore.
- [ ] Prove the workflow on a disposable Atlas-backed staging environment. Bootstrap twice, run staging acceptance, and rehearse backup and restore before creating production.

Fly.io is the next container hosting option. Verify stable Atlas egress and private service connectivity before splitting hosts. Cloudflare DNS and proxying can front the VPS. Running the Astro app on Workers requires a separate compatibility check for the adapter, MongoDB connectivity, and file storage.

**Review (2026-12-07):** The work lives in `deploy/` (overview, VPS playbook, Fly.io templates) and is linked from the root README.

- **Fixed.** `BenchmarkResultsDashboard.svelte` had a misplaced `{@const}` that broke `pnpm build`, so neither the image nor CI could build. `maintenance.mjs` got HTTP 403 from Astro's origin check because it sent no content type. It now sends JSON, and it runs as a `--loop` compose service instead of an unscheduled one-shot.
- **Added.** `provision.sh` sets up the host. `release.sh` builds a git ref with `git archive`, backs up, bootstraps, waits for health, and rolls back automatically. It also has `--rollback`, `--status` and `--compose`. `backup.sh` runs `mongodump` on both databases and archives the uploads volume. There are env templates, and the bootstrap check now reports the real reason a run is refused.
- **Migrations.** All 41 migrations and the seeds were run on an empty database twice, and the second run was a no-op. No consolidation is needed.
- **Rehearsal.** The full cycle ran locally with Docker Desktop, Caddy on `localhost`, and local MongoDB in place of Atlas: first release, second release with backup, rollback and restore.
- **LAN staging (later on 2026-12-07).** `deploy.env` gained `DB_MODE` (atlas, container or host) and `TLS_MODE` (acme, internal or off), and `provision.sh` gained `FIREWALL=0`; an existing Docker install is left untouched. `check-env.sh` is a read-only preflight that `release.sh` runs before each release. Rehearsed with a container database under both internal TLS and plain HTTP: a release, a second release with backup, the database probes, sign-in over HTTP, and a negative run that caught 4 of 4 planted mistakes. Host mode was proven only by a database probe on Docker Desktop.
- **First real deployment (2026-12-07).** LAN staging is live on `ubuntu-server` at `https://ubuntu-server` (the Tailscale name; it moved from `https://192.168.50.63` on 2026-12-08), with a MongoDB container and internal TLS, using the `~/wisestack` layout. Two problems came up and are fixed. First, snap Docker can't reach `/etc`, `/opt` or `/tmp` and has no `docker.service`; that led to `WISESTACK_HOME`. Second, Caddy failed the TLS handshake for a bare IP because the client sent no SNI; that led to `default_sni`. Third, the first pre-release backup failed because container root can't read or write private files in `/home` under snap Docker; the backup containers now run as the deploy user. Still open: the staging acceptance checklist, provider keys, and a scheduled daily backup.
- **Still open.** The last checkbox: a real Atlas-backed staging host, real DNS and TLS, and staging acceptance. The Fly.io templates are untested.
- **Update (2026-12-11):** The Fly.io templates were removed. No provider is chosen yet. The deployment stays provider-neutral Docker (see "Fold the execution plane into one TypeScript app", Phase 6).

# Docs refresh: task types, criteria, scoring diagrams, pruning (2026-12-07)

Status: done, not committed.

- [x] New `docs/02-architecture/07-benchmark-scoring.md`: module diagram, run sequence, per-case scoring flow, judge metrics table, rubric_score sequence, ranking flow, recommendations, metric suggestion.
- [x] New `docs/02-architecture/08-datasets-and-criteria.md`: task types, criteria drafting sequence, images, synthesis modes and commit sequence.
- [x] Feature dossiers (benchmarks, golden-datasets, golden-synthesis), module docs, product synthesis doc and execution-plane API docs updated for task types, criteria, hasImages, `from_images`, `draft_criteria`.
- [x] Workspace/preset wording replaced with projects across live docs; onboarding diagram redrawn.
- [x] Pruned: superseded plans (eval-implementation, eval-phased, ui-seamless-model-selection, workspace-*), `prompt-record/requirement-update.md`, `03-modules/preset/`, `workspace-glossary.md`, `practical-wisestackai-features.md`, and completed sections of this file (open items carried forward at the bottom).
- [x] Indexes and broken links fixed (`docs/README.md`, `file-index.md`, archive use-case links, marketing footer link).
- [ ] Render check of the mermaid diagrams in a browser (blocked; syntax linted by hand only).

---

# Dataset task types: rubric scoring, research, custom, images as input (plan, 2026-12-07)

Status: implemented and committed 2026-12-07 (11b38ca). Criteria drafting is a `draft_criteria` synthesis-job mode (agreed 2026-12-07).

## Why

The "What are you testing?" picker has 7 fixed options. Research agents and most image work have no honest home, there is no fallback, and the per-case `rubric` field is stored but never scored. Braintrust/LangSmith use schemaless datasets plus LLM-judge scorers; deep-research benchmarks (DeepResearch Bench RACE, ResearchRubrics) score reports against pass/fail criteria. Keep metric names out of the user's way: they say what a good answer does, results read as decisions.

## Steps

### 1. `rubric_score` metric ("Criteria met")
- [x] Execution plane `judge_metrics.py`: new judge metric. One judge call per case with question, answer and criteria; verdict per criterion `{met, reason}`; score = met / total. Not scored when there are no criteria or no answer.
- [x] Criteria = dataset-level `criteria` + the case's own `rubric` (one criterion per line). Parse `rubric` onto `NormalizedRecord`.
- [x] Runtime reads `payload.dataset.criteria` (same path as `field_schema`); control plane sends it from `build-submit-payload.ts`; `contracts/eval-run-request.schema.json` updated.
- [x] Control plane `BENCHMARK_METRIC_DEFINITIONS` entry (llm_judge, counts toward rank). Run stops before charging when `rubric_score` is asked for and no case has criteria.
- [x] Tests: judge metric (met/unmet/not scored, dataset + case criteria merge), payload, run guard.

### 2. Research task type
- [x] `research`: "Research or long report". Suggested metrics: `rubric_score`, plus `factual_correctness` when cases have reference answers.

### 3. Custom task type + "describe what good looks like"
- [x] `custom`: "Something else". Suggested metric: `rubric_score`.
- [x] Dataset field `criteria: string[]` (max 25, each max 300 chars), editable in intake and dataset settings for research/custom.
- [x] Draft criteria from a plain-words description: new `draft_criteria` synthesis-job mode (platform synthesis model, credits, polling), result is an editable list.

### 4. Images become an input, not a task
- [x] Rename `image_qa` to `question_answering` ("Answer questions": checked against a reference answer; the question can be about an image, a PDF page or text). Rename everywhere: Quick Compare save-as-case, scenario catalog, sample catalog, tests. No aliases (no users yet).
- [x] "Cases include images or PDF pages" checkbox under the picker, stored as `hasImages`. Case review shows the image view for any type when a case has files. (Dropped: scenario fit by `hasImages`. The image scenario still matches `question_answering` datasets; matching every image dataset would list unrelated ones.)
- [x] Vision-model filtering already reads case files (`casesNeedImages`), no change.

### 5. Verify
- [x] Control-plane and execution-plane tests, typecheck.
- [ ] In the app: run a benchmark on a research dataset and see Criteria met scores (not done: the test org has 0 credits).

## Review
- Execution plane: `rubric_score` in `judge_metrics.py` (one judge call per case, verdict per criterion, score = met/total, not scored without criteria or answer). Criteria = dataset `criteria` (payload) + case `rubric` lines (`criteria_list`). Ranks first in `model_ranking.py` and `model-ranking.ts`. `BenchmarkEngine.JUDGE_METRICS` now reuses `JUDGE_METRIC_IDS`.
- Drafting: `draft_criteria` synthesis mode on both planes and in the TS mock plane; description is PII-scanned like pasted contexts; costs no credits (credits are charged on commit, and drafts are never committed); hidden from the project's generation-job list.
- Control plane: task types `question_answering` (was `image_qa`, renamed everywhere, no alias), `research`, `custom`; dataset `criteria` and `hasImages`; `datasetScoringForRun` replaces `fieldSchemaForRun` and blocks a `rubric_score` run before credits when a case has nothing to be judged against; case review shows the image view for any type whose case sends an image; benchmark wizard requires image-reading models when the dataset is flagged.
- Checks: vitest 1336 passed, pytest 200 passed, astro check 0 errors, contracts checksum regenerated (it was already stale for quick-compare-run-request since 8f25ab1).
- In the app (local test user, mock plane): picker shows the new types and the images checkbox; Draft criteria filled 5 editable criteria; the saved dataset kept type `research` and its criteria; suggested metrics were `rubric_score`, `factual_correctness`.
- Follow-up done: results case details show a "Meets N of M criteria" checklist with each verdict and reason (`criteria-checklist.ts`), above the raw evidence. Unit-tested; not yet seen on a real run, since the mock plane emits no judge evidence.
- Not done: no uploader that attaches images to cases of non-extraction datasets (images arrive via Quick Compare, templates or JSON file ids).

---

# Projects, scenarios per evaluation, and layered approvals (recommendation, 2026-12-02)

Status: built in phases 1–5 below (97da197, cb76c04, 8f25ab1, c82e36d).

## Why

- Enterprise users read "workspace" as a tenant or environment (Slack, Databricks, Microsoft Fabric, LangSmith). The near-universal name for "the thing we are building" is **project** (Braintrust, Langfuse, W&B, OpenAI, Foundry).
- A project holds several evaluations for different tasks. Bedrock picks one task type per evaluation job, and Foundry ranks models per scenario. The scenario belongs on the benchmark and the Quick Compare, not on the container.
- Commit `2256ee4` stored `scenarioId` on the workspace. This plan moves it to each benchmark and Quick Compare. It supersedes `workspace-project-evaluations-plan.md`.
- There are no users yet, so rename and reshape code, data and routes directly. No migration, aliases or compatibility shims.

## Target model

```
Organization
├─ Model access setting: creator + hosting provider lists (org admin) → top-level model filter everywhere
└─ Project
   ├─ Compliance requirements (HIPAA, GDPR, SOC2)
   ├─ Datasets            (shared inside this project only)
   ├─ Prompts             (shared inside this project only)
   ├─ Benchmarks          → scenario, latency/budget limits, prompt version, approval, optional drift watch
   └─ Quick Compares      → scenario (or General), prompt version
```

## Recommendations

### 1. Rename Workspace to Project, in code and UI
- [x] A `projects` collection and module already exist (`lib/modules/project`, team-scoped, with `projectId` already on benchmarks, Quick Compares, datasets, synthesis and spend lines). Make that the one Project: move the workspace fields (visibility, owner, creator) onto it and stop creating workspaces in `presets` (`presetKind: "workspace"`). Keep `presets` for requirements profiles only.
- [x] Replace `presetId`/`workspaceId` with the existing `projectId` in schemas, services, APIs and UI types (`ScenarioWorkspace` → `Project`). Where a record has both today, keep `projectId` and drop the other.
- [x] Rename routes `/app/workspaces/...` → `/app/projects/...` and all UI copy.
- [x] Creating a project asks only for name, description, team and visibility. No scenario.
- [x] Remove `scenarioId`, `pinnedPrompt`, `shortlistedModelIds`, `validatedSelection`, `driftWatch` and the approval fields from the project.

### 2. Scenario on each benchmark and each Quick Compare
- [x] Benchmark wizard: scenario is the required first step (`ScenarioCardGrid`). It drives suggested metrics, dataset fit (`splitDatasetsByFit`) and the model filter.
- [x] Quick Compare: add `scenarioId` to the schema. Show a light chip row with a "General" option (no task filter). Pre-select the scenario last used in this project.
- [x] Show the scenario on benchmark and Quick Compare cards, results and decision briefs.
- [x] Project overview groups benchmarks and Quick Compares by scenario, with each scenario's approved model.

### 3. Model filtering: three layers, one list
- [x] Layer 1, org: only models that pass the org's creator and hosting provider lists (rec. 5). Always applied. The list says when the org filter hides models.
- [x] Layer 2, project: models that meet the project's compliance requirements (`evaluateModelCompliance`).
- [x] Layer 3, scenario: the scenario's `discovery` category/task plus required capabilities (`modelMatchesScenario`). Default on, with "N fit · M hidden (Show all)". Do not hard-hide: capability tags from the catalog are incomplete.
- [x] One shared filter function used by the benchmark model picker, the Quick Compare model picker and collections, so the three cannot drift apart.

### 4. Datasets and prompts are shared inside one project
- [x] Datasets: replace scopes `org | team | benchmark` with ownership by one project (`projectId` required). Any benchmark in the project can use them. No cross-project use.
- [x] Prompts: replace visibility `private | team | org` with ownership by one project. Project members can see and use them.
- [x] Benchmarks and Quick Compares pick a prompt and version from the project's prompts (replaces the project-wide `pinnedPrompt`). The run records the exact version used.
- [x] Copying a dataset or prompt to another project is out of scope for now.

### 5. Approvals at two levels
- [x] **Org level: model creators and hosting providers.** An org admin sets two independent lists. Each list is either allow-only or deny. An empty list means no restriction.
  - **Creators** (who made the model): for example "deny DeepSeek". Matches `model.providerId` (the registry provider document, which is the creator for OpenRouter-canonical rows).
  - **Hosting providers** (who serves the model): for example "allow only Amazon Bedrock". Matches `model.openRouter.endpoints[].providerName`. A model passes when at least one of its endpoints is allowed.
  - A model must pass both lists. The picker says which list hid a model ("Hidden by org policy: creator" / "hosting provider").
  - Models with no endpoint data (`endpointsFetchedAt` empty) are unknown for the hosting list. Hide them while a hosting list is set, and show the count.
  - **Decided: both lists are a dedicated org setting**, not part of compliance policies. Store them on the organization as `settings.modelAccess: { creators: { mode: "allow" | "deny", ids }, hosts: { mode: "allow" | "deny", names } }`, edited by org admins on a Model access settings page.
  - Remove `allowedProviders`/`deniedProviders` from `compliancePolicies`, the policy evaluator, its tests, the Governance dashboard and the report service. Compliance policies keep frameworks and regions only.
  - Admin UI lists creators from the registry and hosting providers from the distinct endpoint names. Changes are written to the audit log.
  - **Runs must respect the hosting list.** OpenRouter is the internal runner and cost source, and it can route a model to any endpoint. When a hosting list is set, send OpenRouter provider routing for each benchmark and Quick Compare call: only the allowed endpoints, with fallbacks off. Otherwise the run can be served by a host the org did not approve.
  - **Cost follows the host.** Estimates and charges use the allowed endpoint's pricing (`endpoints[].pricing`), not the model's default price. Record the host that served each response.
  - Enforce both lists on the server for benchmark runs and Quick Compares, not only in the picker.
  - OpenRouter is not a hosting provider admins choose. It is the internal runner and never appears in these lists.
- [x] **Project level: approved model per scenario.** An approval means "model X for scenario Y in this project". It comes from a benchmark result (or a Quick Compare with a written reason, as today). A newer approval for the same scenario replaces the previous one, and the history is kept.
- [x] Keep the current propose → approve / reject / request changes workflow and comments, re-keyed from workspace to project + scenario.

### 6. Drift watch is an optional step after a benchmark
- [x] After a benchmark has a selected model, offer "Watch this model for drift" on the result. It is stored on the benchmark.
- [x] Any user who can run benchmarks in the project can turn it on or off. Approval permissions for drift watch come later.
- [x] Drift alerts link back to the benchmark and its scenario.

### 7. Requirements
- [x] Compliance requirements (HIPAA, GDPR, SOC2) live on the project and feed filter layer 2.
- [x] Latency and budget limits live on each benchmark. The scenario can suggest defaults.

## Phase 1 build steps: project container, rename, project-scoped datasets and prompts

### Facts checked (2026-12-02)
- Workspaces are `presets` docs with `presetKind: "workspace"` (`lib/modules/presets`, 1,443 lines incl. owner transfer and delete rules). API: `/api/orgs/:orgId/presets/:presetId/*` (9 routes). Pages: `/app/workspaces/*` (16 pages).
- A team-scoped `projects` collection exists (`lib/modules/project`: name, slug, `teamId` required, status, per-team limit). It has only a team API (`/teams/:teamId/projects`) and no UI. `projectId` is already on benchmarks, Quick Compares, datasets, synthesis jobs, presets and spend lines, but nothing in the UI sets it.
- Size: `presetId` in 119 files, `workspaceId` in 139, the word "workspace" in 293. Billing attribution has `workspaceId`; the plan limit is "workspaces per org"; RBAC uses `preset.create/read/update/delete` for workspaces.
- Datasets: scope `org | team | benchmark`, plus `presetId`. Prompts: visibility `private | team | org`, plus `presetId`. Org-level pages: `/app/datasets`, `/app/prompts`.

### Approach
- Fields that later phases re-home stay on the project during phase 1 so the app keeps working between phases: `scenarioId` and `pinnedPrompt` move in phase 2, approvals and `driftWatch` in phase 4.
- Split into three commits, each with tests and the Astro check passing.

### 1a. Project container and id (done 2026-12-02)
- [x] Removed the unused team-project module (`lib/modules/project`, `/teams/:teamId/projects` API) and its `projectId` dimension on benchmarks, Quick Compares, datasets, synthesis jobs, quick prompts and spend lines.
- [x] Renamed the workspace code to project: `lib/modules/presets` → `lib/modules/projects`, collection `presets` → `projects`, `presetId`/`workspaceId` → `projectId`, `Preset*`/`Workspace*` types → `Project*`, `ScenarioWorkspace` → `Project`. Provider-source presets and OpenRouter `@preset` keep their names.
- [x] Removed `presetKind`/`requirements_profile`: every `projects` document is a project (default visibility team, owner = creator).
- [x] API: `/api/orgs/:orgId/projects` and `/projects/:projectId/*` (examples run moved under it).
- [x] RBAC: `preset.*` merged into `project.*` (50 permissions); audit actions deduplicated; permission inventory regenerated.
- [x] Plan limits: `maxWorkspaces` → `maxProjects`; per-team project limit removed.
- [x] Dev reset: `pnpm db:reset-projects -- --confirm` deletes projects, the legacy `presets` collection and everything that belongs to a project. Not run yet.
- Scenario, pinned prompt, approvals and drift watch still live on the project and benchmark as before (phases 2 and 4).

### 1b. Routes and copy (done 2026-12-02)
- [x] `/app/workspaces/*` → `/app/projects/*`; legacy `/app/find/*` redirects to `/app/projects`.
- [x] Components, helpers and files renamed (`Workspace*.svelte` → `Project*.svelte`, `lib/find/workspace-*` → `project-*`, `workspace-api.ts` → `project-api.ts`).
- [x] User-facing copy says Project. Docs under `docs/` not yet updated.
- Checks after 1a + 1b: type-check clean, Astro check 0 errors, 1,283 tests pass. Not yet checked in the browser.

### 1c. Datasets and prompts belong to one project (done 2026-12-02)
- [x] Datasets: `projectId` required; remove scopes `org | team | benchmark`. Names unique per project. Sample datasets are copied into the project that imports them.
- [x] Prompts: `projectId` required; remove visibility `private | team | org`. Names unique per project.
- [x] Access: project members (by project visibility) can read and use them. A second project cannot read them; the API returns 404.
- [x] Project nav gets Datasets and Prompts tabs. Remove org-level `/app/datasets` and `/app/prompts` and their nav links.
- [x] Dev database reset with `pnpm db:reset-projects -- --confirm`, then `pnpm db:seed`.

#### Review
- Datasets, synthesis jobs and prompts follow their project's access through `findAccessibleProject`; a hidden one returns 404 (`dataset-access.ts`, `PromptTemplateService`). A run rejects a prompt from another project, and a benchmark rejects another project's dataset (`DatasetNotInProjectError`).
- Prompt pages moved to `/app/projects/:id/prompts/new` and `/app/projects/:id/prompts/:promptId`; datasets live at `/app/projects/:id/datasets`. The stage bar has a Datasets tab.
- Checks: type-check clean, 1,279 tests pass (new `dataset-project-scope.test.ts`, rewritten `prompt.service.test.ts`), production build passes.
- Browser (org2-admin1): sidebar has no Datasets or Prompts; a template dataset imports into a project; a new prompt saves, lists and pins on the Prompt stage, with no console errors.

### Decisions (confirmed 2026-12-02)
1. Existing local data: **reset the dev database**. No migration. Drop workspace presets and their child records, then re-seed.
2. Org-level Datasets and Prompts pages: **remove them** and their nav links. Datasets and prompts are reached only from inside a project.

## Phase 2 build steps: scenario per benchmark and Quick Compare, three-layer filter

### Facts checked (2026-12-02)
- Only `scenarioId` and `pinnedPrompt` sit on the project. `shortlistedModelIds`, `approvedModel`, `recommendation` and `driftWatch` are already on the benchmark.
- Benchmarks already store `scenarioId`, but the wizard has no scenario step. `benchmark.service.ts:225` copies the project's scenario, and the wizard shows it as a read-only banner. `ScenarioCardGrid` is used only by `ProjectCreateForm`.
- Quick Compare has no `scenarioId`. Its `categoryId` comes from the capability chips (`deriveQuickCompareCategory`) and defaults to `text-generation`.
- The benchmark and Quick Compare pickers both use `BenchmarkModelShortlistEditor`, which filters on the client by discovery, capabilities and range. `fetchActiveInferenceModelsForSelection` drops `compliance`, so neither picker applies project compliance. The registry has a second server-side copy of the same filters (`inference-registry.service.ts:900`). `modelMatchesScenario` exists, but no picker calls it.
- Project requirements (`maxLatency`, `maxBudget`, `compliance`) have no edit UI. `benchmark.requirements` is set only when the API body sends it.
- Cards, results and the Summary rail show the raw scenario id. Decision briefs and the project overview show no scenario.

### Decisions (confirmed 2026-12-03)
1. The project-wide pinned prompt **stays** in phase 2. Per-run prompt choice comes later.
2. Project settings **get a Compliance section**; layer 2 filters on it and the server enforces it.
3. Latency and budget limits **move to the benchmark** (run step), and come off the project.

### 2a. Scenario moves to the benchmark and Quick Compare
- [x] Remove `scenarioId` from the project: schema, repository, service, POST/PATCH API, client types, `ProjectCreateForm` (scenario grid) and `ProjectSettingsPage` (dropdown). Remove the copy at `benchmark.service.ts:225`.
- [x] Benchmark wizard: a new first step, **Scenario** (`ScenarioCardGrid`, required). The draft is created on that step with `scenarioId`. Scenario drives suggested metrics (`preselectMetrics`), dataset fit (`splitDatasetsByFit`) and the model filter (layer 3). The read-only banner goes; the step can be changed while the benchmark is a draft.
- [x] Quick Compare: add `scenarioId: string | null` (null = General) to the schema, service and API, validated against the catalog. The wizard gets a chip row of scenarios with General first, pre-selecting the last scenario used in this project. The scenario seeds the picker's task filter (`initialDiscovery`). `categoryId` still comes from the capability chips: scenario discovery categories and scoring categories are different id sets.
- [x] `scenarioLabel(id)` helper: cards (`project-benchmark-summary.ts`, `BenchmarkManager`), results dashboard, Summary rail, Quick Compare list and results, admin run detail and decision brief show the scenario title, not the id.
- [x] Project overview (`ProjectAllItemsPage`) and hub detail (`ProjectDetailPanel`) group benchmarks and Quick Compares by scenario, with the latest `approvedModel` per scenario. Items with no scenario go under General.

### 2b. Three-layer model filter
- [x] New pure module `lib/find/model-filter.ts`: `filterModels(models, { orgAllows?, compliance?, scenarioTasks?, showAllScenario? })` returns `{ allowed, visible, hiddenByOrg, hiddenByProject, outsideScenario }`. `complianceGaps` gives the reason in words; the pickers and the server error use it.
  - Layer 1 (org): a pass-through slot until phase 3 adds `settings.modelAccess`.
  - Layer 2 (project): project `requirements.compliance` checked against each model's `compliance` (the logic `matchProjectToModels` uses, extracted so the server and client share it).
  - Layer 3 (scenario): `modelMatchesScenario` (discovery category/task and required capabilities). Soft: "N fit · M hidden (Show all)".
- [x] `fetchActiveInferenceModelsForSelection` keeps `compliance`. The benchmark and Quick Compare pickers call `filterModels` before their own chip and range filters, and show the hidden counts per layer.
- [x] Collections' benchmark dialog has no picker of its own: it opens the benchmark wizard, which applies the filter. The registry's server filter now calls the same `complianceGaps`, so no separate agreement test is needed.
- [x] Server: Quick Compare create and benchmark run reject models that fail layer 2 (layer 1 joins in phase 3). Layer 3 is never enforced on the server.

### 2c. Requirements
- [x] Project settings get a Compliance section (HIPAA, GDPR, SOC 2, data residency) that writes `project.requirements.compliance`. It feeds layer 2.
- [x] Benchmark wizard run step: optional limits stored on `benchmark.requirements`: max average latency (ms) and max cost per request (USD), both checked against what the run measured (`withinBenchmarkLimits`). A monthly budget, if set through the API, still uses the workload projection. Changed from the plan: average, not p95, because runs record average latency; no pre-fill, because scenarios have no sensitivity data.
- [x] Remove `maxLatency`/`maxBudget` from project requirements.

### Verify
- Unit tests for `filterModels`: each layer alone, all three together, and Show all.
- Service tests: a benchmark draft needs a scenario; Quick Compare stores `scenarioId` and null for General; a model that fails project compliance is rejected on the server.
- Browser: create two benchmarks with different scenarios in one project and see the model list change; run a Quick Compare with General and with a scenario; overview groups by scenario.

### Review (2026-12-03)
- The project has no scenario. Each benchmark picks one on the wizard's first step (changeable while a draft; the server refuses a change after that with 409), and each Quick Compare picks one from chips (General, recent scenarios, "Other scenario…"). Titles replace raw ids on cards, results, the rail, admin run detail and decision briefs. The overview and hub group work by scenario with the approved model for each.
- `filterModels` drives both pickers: compliance hides models outright with a count; the scenario narrows the list with "Show all". Quick Compare create and rerun and benchmark runs refuse models that miss project compliance, before any run record or credits.
- Project settings have a Compliance section. Latency and budget limits are on the benchmark run step; `maxLatency`/`maxBudget` are gone from project requirements, along with the client `project-requirements.ts`.
- Checks: `tsc` clean; Svelte compile clean (only the known `_tenant-detail-template` failure); 205 test files and 1,292 tests pass; production build passes.
- Browser (dev server on port 4323, because another project holds 4321): the scenario step gates the wizard and seeds the Chat filter ("221 more are hidden. Show all"); a missing space in that note was fixed. Limits save, refuse bad values (400 and a wizard message), clear, and reload into the run step. HIPAA on the project hid 564 models in Quick Compare (no dev model lists HIPAA), and submitting a benchmark with two Grok models was refused with a named message while credits stayed at 144. HIPAA was then turned off again. The overview showed the draft under "Chat Assistant · No approved model yet". The test draft benchmark is still in the dev database.
- Not covered: a full benchmark run with limits set (it would spend credits; `withinBenchmarkLimits` has unit tests). Quick Compare `categoryId` still comes from the capability chips, not the scenario. Decisions made without a benchmark do not appear in the overview's approved models.

## Phase 3 build steps: org model access (creators and hosting providers)

### Facts checked (2026-12-03)
- Org settings: `PUT /api/orgs/:orgId` (`org.manage`) takes any `settings` and `featureFlags` without validation. The PII policy (`settings.governance.pii`, its own route and audit action) is the pattern to follow.
- Compliance policies already have `allowedProviders`/`deniedProviders`. They match the catalog provider `slug`/`name`, which is the **creator**, not the host. They are enterprise-only (`enableCompliancePolicies`) and enforced on runs: benchmarks throw (`validateModelsExist` → `assertModelsAllowed`), Quick Compare silently drops failing models, Quick Prompt throws, drift filters alternatives.
- Registry rows carry no creator id and no endpoint list. The creator is the `inferenceId` prefix (`providerPrefixFromInferenceId`). Endpoints (`openRouter.endpoints[].providerName`, per-token `pricing`) live on `stagedModels`, are refreshed by the registry refresh worker, and reach rows only as `hostingProviderCount` and price ranges. `resolveRegistryEnrichment` already maps them to `hostingEndpoints{providerName, providerSlug, ...}` for the detail view.
- `browseInferenceRegistry` already returns `creators[{slug, name}]`. No API lists distinct hosts.
- OpenRouter requests are built only in the execution plane (`openrouter_chat.py`), with no `provider` routing field. Contracts are strict (`EvalSubmitPayload` forbids extra fields).
- Quick Compare and Quick Prompt record the serving host (`providerCostRecords.servingProvider`). **Benchmarks record none**: `benchmark_runtime.py` never sets `provider`/`provider_cost_usd`, so their real cost and host are lost.
- **Credits are flat** (1 per model per case, 1 per Quick Compare model). Model prices only feed spend attribution, the recommendation cost projection and the execution plane's fallback cost estimate.
- Runs start from many places: benchmark create/update/run routes, Quick Compare create/rerun, Quick Prompt, drift re-benchmark and alternatives, MCP/A2A tools, examples, admin ops. Most go through `validateModelsExist` (benchmarks) or `resolveSnapshotModels` (Quick Compare). The judge model is checked by nothing.

### Decisions (confirmed 2026-12-03)
1. Existing compliance-policy provider lists **move into** `modelAccess.creators` by migration, then come off policies.
2. **Credits stay flat.** The allowed host's price drives shown prices, cost projections and recommendations only.
3. **Execution plane changes are in phase 3:** OpenRouter `provider.only` with fallbacks off, and benchmarks record the serving host and real cost.
4. The Model Registry browse page **shows and marks** models outside the org's lists; every run picker hides them.

### 3a. The setting
- [x] `settings.modelAccess: { creators: { mode: "allow" | "deny", ids: string[] }, hosts: { mode, ids: string[] } }` on the organization. Empty ids = no restriction. Ids are slugs (creator slug from the `inferenceId` prefix; host slug from `providerSlug` of the endpoint, normalized).
- [x] Dedicated route `GET/PUT /api/orgs/:orgId/model-access`: read for members, write with `org.manage`, validated, audited as `org.model_access_update`.
- [x] Hosts list API: distinct endpoint hosts from the registry with model counts.
- [x] Settings page: a **Model access** tab (all plans) with the two lists, each allow/deny, a searchable checklist, and a count of models each list hides.

### 3b. Layer 1 in the filter and on the server
- [x] Registry rows gain `creatorSlug` and `hostSlugs` (from enrichment). Pure `modelAccessGap(model, access)` in `lib/find/model-access.ts` (rows carry `hosts` with per-host prices rather than bare slugs); a model with no endpoint data fails a host list. The pickers pass `orgGap` and say which list hid a model.
- [x] Same rule for the judge picker, Quick Prompt, the registry browse page (marked, not hidden) and collections add-model (collections add from the registry page, so they get its marks).
- [x] Server: one `assertModelsMeetOrgAccess` next to `assertModelsAllowed`, called from `validateModelsExist`, `resolveSnapshotModels`, Quick Prompt, the judge check and drift alternatives. Refuse with a named error (Quick Compare stops silently dropping for this check).

### 3c. Compliance policies lose provider lists
- [x] Migration: copy existing `allowedProviders`/`deniedProviders` into `modelAccess.creators` (denies are unioned, allow lists intersected minus denies; only active policies, only when policies are enabled, never overwriting an existing creator list), then unset them.
- [x] Remove the fields from the schema, service, evaluator and tests, the Governance dashboard and the report service.

### 3d. Host-pinned routing and cost
- [x] Contracts (TS and Python): optional `hosting_only: string[]` per model and on the judge on benchmark and Quick Compare payloads, set only when a host list is set and the adapter is OpenRouter.
- [x] Execution plane sends `provider: { only, allow_fallbacks: false }`; OpenRouter's provider slugs are what `only` takes.
- [x] Execution plane returns the serving host and `usage.cost` for benchmark calls (fixes the gap) and the control plane stores them as it does for Quick Compare.
- [x] Price shown and used in cost projections = the cheapest allowed endpoint's price when a host list is set. Credits stay flat.

### Verify
- Unit: `modelAccessGaps` (each list, allow and deny, unknown endpoints), migration conversion, route validation.
- Service: benchmark run, Quick Compare, Quick Prompt and judge refuse a denied creator or a model with no allowed host; payload carries `routing.only` only for OpenRouter with a host list.
- Execution plane: request body includes `provider.only` and `allow_fallbacks: false`; benchmark results carry provider and cost.
- Browser: set "deny DeepSeek" and "allow only Amazon Bedrock", see the pickers' counts, try a refused run, clear both.

### Phase 3 review (2026-12-03)
- **Setting:** `organizations.settings.modelAccess`, edited on Settings → Model access and saved through `GET/PUT /api/orgs/:orgId/model-access` (audited). `PUT /api/orgs/:orgId` now refuses `settings.modelAccess`, `governance` and `operational`.
- **Filter:** `lib/find/model-access.ts` is shared by client and server. Pickers (benchmark shortlist, judge, Quick Compare) hide models and say how many each list hid; the registry marks them with the reason.
- **Server:** `assertModelsMeetOrgAccess` in benchmark create/update/run, the judge, Quick Compare (chosen models refused, top-N skips them) and Quick Prompt; drift alternatives filtered. Model refusals (org, project, compliance policy) are all 400s with a code via `modelRefusal`; policy refusals used to be 500s.
- **Routing and cost:** OpenRouter models get `hosting_only` when a host list is set, sent as `provider: { only, allow_fallbacks: false }`. A model with no allowed host is refused at dispatch (credits refunded), never sent unpinned. Benchmark results now record `provider`, `provider_cost_usd`, `generation_id` and `served_model`. Picker prices and recommendation cost projections use the cheapest allowed host; credits unchanged.
- **Policies:** migration 039 moves provider lists into the creator list and removes the fields everywhere.
- **Checks:** tsc clean; Svelte compile clean (except the pre-existing `_tenant-detail-template`); vitest 1303 passed; pytest 181 passed; build passes.
- **Browser (port 4323):** deny DeepSeek + allow only Amazon Bedrock saved; settings showed "hides 17 of 564" and 9 models with no hosting data; benchmark picker said "17 by the creator list, 509 by the hosting provider list" (38 left = Bedrock's count); prices matched Bedrock (Kimi K3 $3/$15 per 1M); the draft's two Grok models were flagged and the save was refused with a 400; registry marked models "Not allowed in this organization". Both lists cleared afterwards.
- **Not checked live:** a real OpenRouter run pinned to a host (would spend credits); covered by execution-plane tests of the request body and recorded host.

## Phase 4 build steps: one approved model per scenario, drift watch on the benchmark

Status: built 2026-12-04. Decisions 1–4 confirmed as recommended.

### Facts checked (2026-12-04)
- Approvals already live on benchmark records, not on the project:
  - `recommendation` holds the proposal and its status (proposed → approved / rejected / changes_requested / withdrawn), with `history`.
  - `approvedModel` is set by `promoteApproved` on the run and its definition.
  - Comments (`decisionComments`) are keyed by `benchmarkId`.
  - Approver rules come from `getApprovalSettings` / `decisionApprovers` and are per team.
  - So the workflow is already keyed by project (`projectId` on the benchmark). The scenario key is `benchmark.scenarioId`.
- Nothing ties approvals in one scenario together. Every benchmark keeps its own `approvedModel` for good. The overview (`project-home.ts:278`) and the Decide page just show the newest one, and older ones still look approved.
- Decisions made without a benchmark (`kind: "decision"`, from `decisionRecord`) store **no `scenarioId`**. So they fall under General and are missing from the overview's approved models. The Quick Compare they come from already has `scenarioId`.
- Drift watch is mostly built:
  - it is stored on the benchmark (`setDriftWatch`) and needs an `approvedModel`;
  - it is offered on the results page (`BenchmarkResultsDashboard`), the benchmark detail page and the Monitor page;
  - the route needs `benchmark.run`.
- What drift watch still lacks:
  - the route does not check project access;
  - it can stay on for a benchmark whose approval has since been replaced;
  - alerts link to the benchmark (`notifications.ts`) but carry no scenario.

### Decisions (confirmed 2026-12-04)
1. **Where the "current approval" lives:** keep it on benchmark records. A replaced approval gets `approvedModel.supersededAt`, `supersededBy` (the replacing benchmark id) and `supersededByActor`. There is no new collection; this matches Phase 1's choice to keep decisions on benchmarks. *Recommended.*
2. **Benchmarks and Quick Compares with no scenario:** they count as one scenario, General, with one current approval like any other. *Recommended.*
3. **Drift watch when an approval is replaced:** the old benchmark's watch moves to the new one with the same settings, and an audit entry and a note on both records say so. *Recommended*, so monitoring never silently stops. The alternative is to turn the old watch off and ask the person to turn it on for the new approval.
4. **Pending proposals in a scenario that gets a new approval:** leave them open. Approving one of them later replaces the current approval in turn. The review panel warns "Approving this replaces <model> (approved <date>)".

### 4a. Scenario on every decision
- [x] `decisionRecord` copies the Quick Compare's `scenarioId` (null → General). `proposeWithoutBenchmark` passes it.
- [x] One helper, `scenarioKey(scenarioId) = scenarioId ?? "general"`, used by the server and client.
- [x] Dev data: a one-off migration that sets `scenarioId` on existing `kind: "decision"` records from their Quick Compare.

### 4b. One current approval per project + scenario
- [x] `promoteApproved`, in one step: set the new `approvedModel`, then mark every other current approval with the same `projectId` and `scenarioKey` as replaced. That covers definitions, runs and decision records, but not the new benchmark's own definition or runs. Write an audit entry (`benchmark.approval.superseded`) and a `DecisionEvent` on the replaced proposal's history ("Replaced by <model> from <benchmark>").
- [x] Repository: `findCurrentApproval(projectId, scenarioKey)` and `listApprovalHistory(projectId, scenarioKey)`, with an index on `{ organizationId, projectId, scenarioId, "approvedModel.supersededAt" }`.
- [x] `decisionStatusOf` gains `superseded`. Decision history, the decision detail timeline and the decision brief show "Replaced by …" or "Replaces …".
- [x] The review panel (`RecommendationApprovalPanel`) and `approveOnSubmitIfAllowed` show or return the approval about to be replaced.
- [x] Project data for the UI: `approvalsByScenario[]` = `{ scenarioId, current, history[] }`, built on the server from the repository. `project-home.ts` stops working out "latest" on the client.

### 4c. Project UI per scenario
- [x] The Decide page lists approvals by scenario: the current model with its source (benchmark or Quick Compare), the approver and the prompt version, then a collapsed history of replaced approvals, then pending proposals for that scenario.
- [x] The overview and hub (`ProjectAllItemsPage`, `ProjectDetailPanel`) read `approvalsByScenario`, so decisions made without a benchmark now appear.
- [x] Org decision history (`/app/decisions`): a Scenario column and filter, with the Superseded status.

### 4d. Drift watch follows the current approval
- [x] `setDriftWatch` refuses to turn on a watch for a replaced approval: "A newer approval replaced this model. Watch <benchmark> instead."
- [x] When an approval is replaced, the old watch moves to the new benchmark (decision 3). For a `kind: "decision"` target, `functionalRecheck` is forced off, as today.
- [x] Drift scanner: skip benchmarks whose approval was replaced (`approvedModel.supersededAt` exists).
- [x] Drift-watch route: add the project access check that benchmark routes use (`findAccessibleProject`). The permission stays `benchmark.run`.
- [x] Alerts: store `scenarioId` on `DriftAlertDocument` and return it in `DriftAlertSummary`. The notification title becomes "<project> · <scenario title>", and it links to the benchmark as today.

### Verify
- Unit: `scenarioKey`; replacing in `promoteApproved` (same scenario is replaced; another scenario, another project and the same benchmark's own definition and runs are not); `decisionStatusOf` superseded; the watch moves and is refused on a replaced approval.
- Mongo service tests:
  - approve benchmark A, then benchmark B in the same scenario: A is replaced, `findCurrentApproval` returns B, and the history has both;
  - a decision made without a benchmark lands in the Quick Compare's scenario;
  - the drift-watch route returns 404 for a project the user cannot see.
- Browser: in one project, approve models in two scenarios, then approve a second model in one of them. The Decide page shows one current approval per scenario with the replaced one in history, drift watch moved to the new benchmark, and the overview lists a decision made without a benchmark.
- `astro check`, full Vitest, and pytest if the execution plane is touched (not expected).

### Out of scope
- Approval permissions specific to drift watch (later, as agreed).
- Approval at the scenario level without any benchmark or Quick Compare.
- Moving decisions to their own collection.

### Phase 4 review (2026-12-04)
- **One current approval per scenario:**
  - `promoteApproved` calls `supersedePreviousApprovals` (`approval-supersede.ts`). Every other current approval in the same project and scenario gets `approvedModel.supersededAt` and `supersededBy` (`{ benchmarkId, modelId, approvedBy }`) and a `benchmark.approval.supersede` audit entry.
  - This covers other benchmarks' definitions and runs, decision records and older runs of the same definition. The approving record and its own definition are left alone.
  - General = no scenario (`scenarioKey`, shared by client and server in `lib/find/approval-scope.ts`).
- **Decisions without a benchmark:** they take the Quick Compare's `scenarioId`.
- **Status and history:**
  - `decisionStatusOf` adds `superseded`. Decision history shows it as "Replaced" and gets a Scenario filter (`?scenarioId=`, `general` for none) and a Scenario label.
  - The decision timeline and brief add "Replaced by a newer approval" with the approver and the new model's name.
- **Review panel:** `GET review-recommendation` returns `replaces`. The panel warns "Approving this replaces the current approval for this scenario", and adds "Its drift watch moves to this model" when one was on.
- **Project UI:**
  - The Decide page is "Approved model per scenario": the current approval, then a collapsed "N earlier approvals". Pending proposals show their scenario.
  - The overview, Monitor and stats count only current approvals, and the card says "Approval replaced by a newer one".
- **Drift watch:**
  - It moves to the replacing approval: a run's definition, or the record itself; never re-run for a decision record.
  - `setDriftWatch` refuses a replaced approval, and the scanner skips them.
  - The route now returns 404 for a project the user can't see.
  - Alerts store `scenarioId`, and the notification title is "<project> · <scenario>".
- **Migration 040:**
  - sets the scenario on old decision records and drift alerts;
  - keeps the newest approval per project and scenario (a definition copy counts as the same approval) and moves watches;
  - adds an index. It is idempotent, and was applied to the dev DB.
- **Changed from the plan:**
  - No new `approvalsByScenario` API. The project's benchmark list already holds definitions and decision records, and the server now keeps one current per scenario, so `groupApprovalsByScenario` builds the view on the client.
  - Replacement is recorded on `approvedModel`, not as a `DecisionEvent`, because adding a status to the proposal state machine would affect review rules. The timeline reads it from `supersededAt`.
  - Pending proposals stay in "In review" with a scenario label instead of being nested under each scenario.
- **Found on the way:** the project overview showed an empty model name for decisions made without a benchmark, because `modelName` is `""` in the list mapper and `??` didn't fall through. Fixed with `||`.
- **Checks:**
  - `tsc` adds no errors (the existing test-support and `auth-state` ones remain);
  - `astro check` 0 errors;
  - Vitest 1,315 pass. New: `approval-per-scenario.test.ts` (8, Mongo), `groupApprovalsByScenario` (3), `driftAlertTitle` (1).
- **Browser (org 2, port 4321):**
  - `org2-user1` proposed General/Astra, Document Q&A/Astra and Document Q&A/Sol; `org2-admin1` approved the first two and turned on drift watch for Document Q&A/Astra;
  - the Sol review panel warned it would replace Astra and move its watch;
  - after approving, the Decide page showed Sol current with "drift watch on" and Astra under "1 earlier approval". Decision history marked Astra "Replaced", the scenario filter split Document Q&A and General, and the brief said "Replaced by a newer approval";
  - turning drift watch on for Astra was refused (400). Monitor and the overview listed only Sol and General/Astra.
  - The temporary project, decisions and Quick Compares were deleted afterwards. Their audit entries and notifications remain.
- **Not checked:**
  - a run-level approval in the browser (covered by the Mongo test with a definition and runs);
  - a drift scan producing an alert with a scenario (covered by the type and the title test only).
  - Self-approval stayed off in org 2; a member proposed and the admin approved instead.

## Phase 5 build steps: prompt chosen per benchmark (rec. 4, deferred in phase 2)

Status: built 2026-12-06, committed in c82e36d. Decisions 1–4 approved as recommended.

### Facts checked (2026-12-06)
- **Quick Compare already chooses per run.** The wizard has a prompt select (`QuickComparePromptSelect`) and starts from the project pin. The record stores `promptTemplateId`, `promptTemplateVersion`, `promptTemplateEdited` and `promptVariables`, and `resolveForRun` checks the prompt belongs to the project. Nothing to build there except the default.
- **Benchmarks don't choose.** The wizard has no prompt step. At run time `resolvePromptSnapshot` takes the project pin (`project.pinnedPrompt`), except drift re-runs, which keep `approvedModel.prompt`. Each run stores `promptSnapshot` (template, version, name and body), so results already say which version ran.
- **Decisions made without a benchmark** take the project pin as their prompt (`proposeWithoutBenchmark` → `resolvePromptSnapshot`), not the prompt the Quick Compare actually used.
- **Other readers of the pin:**
  - the stage bar (`hasPinnedPrompt` marks the Prompt stage done);
  - the Decide page's "approved on prompt vN; the project now pins vM" warning;
  - the benchmark detail page's "(pin is now vN)" note;
  - the prompt delete guard and "pinned by" list (`prompt.service.ts`);
  - `PUT …/prompt-pin` and the Prompt stage page.

### Decisions (approved)
1. **The pin becomes the project's default prompt.** It pre-fills new benchmarks and Quick Compares, and nothing reads it at run time. It is renamed "Default prompt" in the UI; the API and field names stay. *Recommended:* it keeps the Prompt stage meaningful and changes the least. The alternative is to remove the pin entirely and have the Prompt stage just list prompts.
2. **The choice lives on the benchmark definition** as `promptChoice: { templateId, version } | null`, where null means no prompt (dataset inputs sent as they are, as today with no pin). Every run of that definition uses it. Drift re-runs keep the approved version, as today.
3. **A newer version doesn't switch over by itself.** When the chosen prompt has a newer version, the benchmark page says "v4 is available" with a "Use v4" button that updates the choice. *Recommended*, so results stay comparable across runs.
4. **Existing benchmarks:** a migration copies the project pin into `promptChoice` on every non-archived definition that lacks one. Then the fallback to the pin is removed.

### 5a. Server
- [x] `BenchmarkDocument.promptChoice` on definitions, in the create/update input and API, validated like `resolveForRun`: the prompt belongs to the same project and the version exists. It can change after runs exist, since each run's `promptSnapshot` records what that run used.
- [x] `resolvePromptSnapshot`: drift → approved version; otherwise → `definition.promptChoice`; otherwise none. Remove the project-pin fallback. The error message names the benchmark's prompt, not the pin.
- [x] A new benchmark is created with `promptChoice` = the project default (decision 1), unless the request gives one (including null).
- [x] `proposeWithoutBenchmark` takes the Quick Compare's `promptTemplateId` and `promptTemplateVersion` as the decision's prompt, and none when the Quick Compare had no template.
- [x] Prompt delete guard and "used by" list: count projects that default to the prompt **and** non-archived definitions that choose it.
- [x] Migration 041 (decision 4).

### 5b. Benchmark wizard and pages
- [x] Run step: a "Prompt" field before metrics. It lists the project's prompts with their versions (reusing `QuickComparePromptSelect` or its list API), has a "No prompt" option, and starts on the project default. It shows the prompt body read-only.
- [x] Check against the dataset as the run does (`assertPromptFitsSamples`), so a prompt whose slots the dataset can't fill is flagged in the wizard, not at run time.
- [x] Benchmark detail page:
  - show the chosen prompt and version;
  - offer "vN is available · Use vN" (decision 3);
  - the run list keeps showing each run's own version;
  - replace "(pin is now vN)" with "(the benchmark now uses vN)".
- [x] Decide page: compare the approved version with the benchmark's choice, not the project default ("Approved on v2; this benchmark now uses v3. Re-run it and approve again to ship v3.").

### 5c. Project default
- [x] Prompt stage and copy: "Pin" → "Set as default", "Pinned vN" → "Default vN". Explain: "New benchmarks and Quick Compares start with it. Each one can pick another."
- [x] The stage bar still treats a default as "Prompt done"; a project whose benchmarks choose prompts without a default also counts as done.
- [x] The Quick Compare wizard keeps starting from the default (no change beyond copy).

### Verify
- Unit: `resolvePromptSnapshot` order (drift, choice, none); the migration copying the pin; the delete guard counting definitions; a decision without a benchmark taking the Quick Compare's version.
- Mongo service: two benchmarks in one project with different prompts run with their own snapshots; changing the project default doesn't change a benchmark's next run; a prompt from another project is refused.
- Browser: create two benchmarks with different prompts and check the run step, the detail page and the run snapshot. Publish a new prompt version and use "Use vN". Change the default and confirm existing benchmarks keep their choice. Check that a decision without a benchmark shows the Quick Compare's prompt version.

### Out of scope
- Prompt variables per benchmark (benchmarks fill slots from dataset inputs, as today).
- Comparing two prompts in one benchmark run (prompt A/B testing).
- Copying prompts between projects.

### Review (2026-12-06)
- **Server.** `promptChoice` on definitions (schema, repository, create/update API with `readPromptChoice`, 400 on a bad or foreign choice). New benchmarks start from the project default unless the request names one. `resolvePromptSnapshot` is drift → approved version, else the benchmark's choice, else none; the pin fallback is gone. Copies keep the source's prompt (a copied run uses the version that run sent). Decisions without a benchmark record the Quick Compare's own version, or none when its text was edited.
- **Delete guard.** `PromptPinnedError` counts project defaults and live (non-run, non-archived) benchmarks; past runs don't block, since each keeps its own copy of the text.
- **Migration 041** gave existing non-archived definitions their project's pin. Applied to the dev DB; the one QA draft in org2 got `QA refund prompt v1`.
- **UI.** `BenchmarkPromptPicker` in the wizard (prompt, version, body, missing-slot warning that blocks the run). Benchmark page: Prompt row, "vN is available · Use vN", and runs labelled "(the benchmark now uses vN)". Decide page compares the approval with the benchmark's choice. "Pin" copy became "default prompt" on the Prompt stage, prompt page panel, Quick Compare wizard, stage bar and checklist; a benchmark with its own prompt also counts the Prompt stage done.
- **Checks.** 1,324 tests pass (new `prompt-choice.test.ts`: parsing, default/explicit/none, foreign and missing versions refused, default change leaves benchmarks alone, drift/choice/none order, deleted-version errors, migration 041; plus delete-guard and Quick Compare version cases). tsc and astro check: 0 errors.
- **Browser** (org2 admin, QA check project): the page showed v1 and offered "Use v2" after a temporary v2 was added; clicking it saved v2 and the page showed v2 after reload; the wizard listed the prompt as "project default" with "v2 (latest)" and flagged the dataset's missing `{{question}}` slot; the Prompt stage showed the new default wording. The temporary v2 was then removed and the draft set back to v1.
- **Not checked in the browser:** the Decide page stale-prompt note (no approved benchmark with a prompt in the dev data), and a full benchmark run sending the chosen snapshot (covered by the service tests).

## Build order
1. Project rename and data model (rec. 1, 4). Everything else depends on `projectId`.
2. Scenario on benchmark and Quick Compare, and the three-layer filter (rec. 2, 3, 7).
3. Org model access setting (creator and hosting provider lists), removal of provider lists from compliance policies, and host-pinned OpenRouter routing and pricing (rec. 5, org level).
4. Project approvals per scenario and drift watch on the benchmark (rec. 5 project level, rec. 6).

## Verify (each phase)
- Control-plane tests and Astro check pass, with new tests for the shared filter (each layer and their combination) and for project-only dataset/prompt access (a second project cannot read them).
- Browser check: create a project, run a Quick Compare and a benchmark with different scenarios, confirm the model list changes per scenario and hides creators the org has not approved, approve a model per scenario, and turn on drift watch.
- A server request for a model from a denied creator, or with no allowed hosting provider, is rejected.
- With a hosting list set, the OpenRouter request carries only the allowed endpoints with fallbacks off, the recorded host matches, and the charge uses that endpoint's price.

## Out of scope
- Sharing or copying datasets and prompts across projects.
- Approval permissions for drift watch.
- Custom (non-catalog) scenarios.

---

---

# Features on by default, examples review, project ownership (2026-12-08)

- [x] Every feature except drift monitoring is on for every plan; seed 025 migrates tier and rollout rows; pricing and marketing copy say so.
- [x] Examples fill themselves after registry refresh and on the maintenance tick; admin screen opens each example and regenerates one at a time.
- [x] Project ownership: owner (not creator) governs private access, rename, archive and delete; Settings → Owner explains who can transfer and when no one can take it.
- [x] Model scoring explained in `docs/03-modules/model-scoring/module-context.md` (#are-the-scores-real), with a production plan.
- [ ] Model scoring production steps 1–6 (coverage, confidence, per-key normalization, robust scaling, first-party signal, validation).
- [ ] Run `pnpm db:seed` on staging so seed 025 applies.

**Review:** vitest for projects, system-config, examples and rbac inventory pass; `astro check` 0 errors. Owner section and pricing checked in the browser; admin Examples page not checked in the browser (needs a superadmin login).

---

# Open items carried forward (pruned 2026-12-07)

Older plans that were fully done were removed from this file on 2026-12-07; `git log -p docs/plans/todo.md` has them. Their open items:

- [ ] Benchmark wizard, Models step: when the scenario has a category, use it as the starting category filter. The person can clear it. (from "Benchmark flow: one wizard", 2026-12-02)
- [ ] Wire ops maintenance jobs into `POST /api/internal/maintenance`. (from "Org operational settings & background jobs")
- [ ] Audit log cleanup: per-org purge or archive where `timestamp < now - resolveAuditLogRetentionWeeks(org)`.
- [ ] Respect the maintenance window cron when pausing non-critical workers.
- [ ] Orphan file and soft-delete prune jobs.
- [x] Rank parity: the control plane's `rankingQuality` (`model-ranking.ts`) skips `field_accuracy`, which Python's `_quality` uses. See `docs/02-architecture/07-benchmark-scoring.md` §5. (found 2026-12-07) (Fixed since: `field_accuracy` is one of the deciding scores.)

# Model scoring fixes (2026-12-08)

Status: done, not committed.

- [x] Count the Intelligence Index once: it is only the general performance factor and is dropped from bench keys, including in saved profiles.
- [x] Percentile-rank each benchmark key before averaging.
- [x] Log scale and 5th–95th percentile clip for price and context; free models get the best cost.
- [x] Missing quality data takes a lower-quartile prior; the present quality factor stands in for a missing one; `coverage` stored and shown on the Scoring tab.
- [x] Quick Compare winners from live runs adjust the category score by up to ±10 points.
- [x] Coverage: better Artificial Analysis slug matching; staged AA scores feed scoring without re-promotion; coding, math and agentic indexes added to category keys.
- [ ] Validation harness (snapshot top N per profile version, compare with held-out winner picks).

**Review (2026-12-08):** Full control-plane suite 1323/1323 before the final stand-in tweak; scoring, Quick Compare and ingestion tests 124/124 after it. On the local registry the text-generation top 10 now mixes frontier and strong cheap models, and no model without quality data reaches it. The live AA match rate is unmeasured: the local `ARTIFICIAL_ANALYSIS_API_KEY` is empty and no AA connection exists, which is the main cause of the sparse quality data.

## Local LLM test setting (2026-12-09)

- [x] `LlmRouter` adapter (`app/providers/llm_routing.py`): `CatalogRouter` (default) and `LocalOverrideRouter`, picked by `llm_router(settings)`.
- [x] Every live call site goes through it: Quick Compare, `complete()` (judges, synthesis), agent/tool turns, Anthropic turns, embeddings. The duplicate `_chat_url`/`_native_model_id` helpers are removed.
- [x] Only two settings: `EXEC_LLM_OVERRIDE_URL` and `EXEC_LLM_OVERRIDE_TIMEOUT_MS` (default 180000). The model comes from the server's `/models`.
- [x] Live Quick Compare gate passes without an OpenRouter key when the override is set; startup warning; `llm_override_url` in admin status.
- [x] Production guard: `EXEC_ENVIRONMENT` (default production) and a Settings validator that refuses the override in production. VPS compose sets `EXEC_ENVIRONMENT=${ENVIRONMENT}` so an env file cannot get around it.
- [ ] Try it against a real Ollama/vLLM box on the LAN.

**Review (2026-12-09):** Execution-plane suite 210/210 (10 new in `tests/test_llm_routing.py`), ruff clean on the changed files. Not yet run against a real local LLM server.

### Local LLM timeouts (2026-12-09)

- [x] Root cause of "Quick Compare never shows the result": on a ~18 tokens/s local GPU a long answer took over the 180s override timeout; the client cancelled it (Ollama logged `500 | 3m0s`), and the runner retried the same generation twice more, so each model spent ~9 minutes before failing.
- [x] A timeout on an overridden route is now permanent (`LlmRoute.timeout_is_permanent`): not retried by Quick Compare or benchmark units, and the error names `EXEC_LLM_OVERRIDE_TIMEOUT_MS`. Cloud timeouts stay retryable.
- [x] Default `EXEC_LLM_OVERRIDE_TIMEOUT_MS` raised to 600000.

**Review (2026-12-09):** Execution-plane suite 217/217 (3 new timeout tests). Not yet re-run against the Ollama box.

## Quick Compare: callbacks and push instead of fast polling (2026-12-09)

- [x] Execution plane queues a `quick_compare_status` callback in the durable outbox on every state change; a completed one carries the outputs. New contract `contracts/quick-compare-status-callback.schema.json` (JSON schema, Zod, Pydantic).
- [x] `run_id` (the match's `currentRunId`) goes out in request metadata and comes back on callbacks: a late callback from an earlier run is dropped, one from a rerun not saved yet gets 409 and is retried.
- [x] Control plane `POST /api/internal/quick-compare/{jobId}/status` applies it through the same `applyRemoteStatus` path the poll uses.
- [x] `GET /api/orgs/{org}/quick-compare/{id}/events` (server-sent events) pushes every stored change; `GET` reads the database and asks the execution plane only when no update came within `JOB_STATUS_POLL_MS`.
- [x] Pages use `watchQuickCompare`: events plus a fallback poll every `pollIntervalMs` from the server (default 30 s). The unused 144 s `pollQuickCompareUntilDone` is gone.
- [ ] Synthesis and dataset-draft jobs still poll every 1–2 s; same pattern applies.
- [ ] The update bus is per process; a second control-plane instance would rely on the 30 s poll.

**Review (2026-12-09):** Control plane 213/213 test files (one benchmark test flaked once under load, passed on rerun); execution plane 221/221; contracts check OK. Live: rerun of a real match on the local stack showed `queued`/`running` pushed within 1 s, fallback polls every 30 s, the final status pushed by callback, and no polling after it settled.

# Trace requests and jobs from log files when Grafana isn't configured (2026-12-21)

- [x] Web, worker and scheduler share one rotating file; `LOG_FILE_FALLBACK=auto` keeps it while `MONITORING=0` and no Splunk.
- [x] Rotation is safe with several processes, and a full disk or unwritable folder doesn't stop the app.
- [x] Jobs store the `requestId` and `userId` that queued them; every worker line carries them.
- [x] One line per request, the error behind every 500, outgoing calls, slow or failed database commands, emails, webhooks, crashes.
- [x] `deploy/ops trace <env> <id> | --errors` and `pnpm trace`.
- [x] An API call that crashes answers JSON with `x-request-id`.
- [x] The 404 page and a new 500 page show the request ID; one ID covers the failed page and the error page.
- [x] A page that breaks after part of it was sent is logged.

**Review (2026-12-21):** Followed a mock Quick Compare from web through the worker in a throwaway compose stack, with the web container and MongoDB stopped, too. With `MONITORING=1` no file is written.

# Log explorer for superadmins (2026-12-22)

A light stand-in for Grafana or Elasticsearch on Platform Ops → Logs, until one is needed.

- [x] One row per request with its jobs, searched by organization, user, request or job ID, type, result, text and time.
- [x] Every API route and job has a type; a test fails for a new area without one.
- [x] Sign-ins, sign-ups, accepted invites, new organizations, page views, platform-admin calls and Stripe events now carry their user or organization.
- [x] Chart over time that narrows the range, timeline panel, All lines view, searches kept in the address, View logs on the tenant page.
- [x] `trace` and the page share one reader.

# Step-by-step operations with scripts (2026-12-29)

- [x] `deploy/ops rehearse`: restore a backup into a throwaway copy on a closed network and start the app on it.
- [x] Backups are named `.partial` until finished, have checksums and a manifest, and only good ones count toward `BACKUP_KEEP`.
- [x] The settings and secrets go into each backup, encrypted with a passphrase kept in the password manager.
- [x] `ops restore` checks the backup, backs up what it replaces, handles a changed `PROVIDER_CREDENTIALS_KEY`, runs migrations and prints its undo.
- [x] `ops secrets`, `ops health`, `ops stop|start|restart`, `deploy/server/recover.sh`, and one lock for them all.
- [x] Runbooks 23 to 27.
- [ ] Rehearse on the real staging server, and save its passphrase.
- [ ] Rebuild once on a second machine (runbook 27).
