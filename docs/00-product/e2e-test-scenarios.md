# End-to-end test scenarios

Scenarios labeled **F-n**, each tied to stories in [user-stories-by-module.md](user-stories-by-module.md) and personas in [personas.md](personas.md). The Playwright specs live in `test/e2e/` at the repo root (config: `playwright.config.ts`; setup and commands: `test/e2e/README.md`). Pages are under `src/pages/app/`.

The app has no org id in page URLs: the active org comes from the session (or the superadmin's assumed org). Org APIs are under `pages/api/orgs/[orgId]/`.

Background jobs (benchmarks, Quick Compare, synthesis) need a running worker; use mock inference in tests so no provider is called ([05-eval-pipeline.md](../02-architecture/05-eval-pipeline.md)).

**Spec column:** the spec file that covers the scenario, or **none**.

---

## Superadmin (F-1 to F-5)

| ID | Story | Page | Scenario | Spec |
| --- | --- | --- | --- | --- |
| E2E-F1-001 | UC-0.1 | `/app/admin/tenants` | Create a tenant (name, plan, owner email). It appears in the list and its detail page shows an invite for the Org Admin. | `test/e2e/superadmin.spec.ts` |
| E2E-F1-002 | UC-0.1 | `/app/admin/tenants` | Submit with a missing name, then a duplicate slug. Errors show; no tenant is created. | `test/e2e/superadmin.spec.ts` |
| E2E-F2-001 | UC-0.5 | `/app/admin/tenants/[orgId]` | Open a tenant, edit its name, save. The new name shows. | `test/e2e/superadmin.spec.ts` |
| E2E-F2-002 | UC-0.5 | `/app/admin/tenants/[orgId]` | Suspend (with reason), reactivate, add credits. Status and balance update. | `test/e2e/superadmin.spec.ts` |
| E2E-F2-003 | UC-0.5 | `/app/admin/tenants/[orgId]`, `/login` | Suspend a tenant; its user's sign-in is refused with an "organization suspended" message and no app session. | `test/e2e/edge-tenant-isolation.spec.ts` |
| E2E-F2-004 | UC-0.5 | same | Reactivate the tenant; the same user signs in and reaches `/app`. | `test/e2e/edge-tenant-isolation.spec.ts` |
| E2E-F2-ASSUME | — | `/app/admin/tenants` | Assume an org from the list or detail page; the app opens as that org. An org admin gets no tenants list and no Assume action. | `test/e2e/superadmin.spec.ts` (its tests reuse the IDs F2-003 to F2-005) |
| E2E-F3-001 | UC-0.2 | `/app/admin/registry` | Open the admin registry from the sidebar; staged models and providers load. Refresh jobs are scheduled at `/app/admin/jobs`. | `test/e2e/superadmin.spec.ts` |
| E2E-F4-001 | UC-0.3 | (no page) | Health: the admin health API answers for a superadmin. There is no health dashboard page; Ops overview and `/app/admin/logs` serve that need. | `test/e2e/superadmin.spec.ts` |
| E2E-F4-002 | UC-0.6 | `/app/admin/ops#synthesis` | Synthesis tab lists jobs across tenants; **View** shows the job and its queue job; an in-flight job can be cancelled. Tenant links to `/app/admin/tenants/[orgId]`. Non-superadmins are redirected to `/app`. | none |
| E2E-F4-003 | UC-0.6 | `/app/admin/ops` | Overview shows counts and the Workers block; with no worker and a job queued over 5 minutes it warns. `#evals` and `#queue` load; an empty queue shows an empty state. | none |
| E2E-F5-001 | UC-0.4 | `/app/admin/tenants/[orgId]` (Billing tab) | Change a tenant's plan (for example to Starter); the plan badge updates. Cross-tenant spend is at `/app/admin/spend`. | `test/e2e/superadmin.spec.ts` |

---

## Org Admin (F-6, F-7)

| ID | Story | Page | Scenario | Spec |
| --- | --- | --- | --- | --- |
| E2E-F6-001 | UC-1.1 | `/app/onboarding`, `/app/teams`, `/app/members` | Finish onboarding, create a team, invite a user with a role and team. The invite shows as pending; the invitee can accept from the emailed link. | `test/e2e/org-admin.spec.ts` |
| E2E-F6-002 | UC-1.1 | `/app/members`, `/app/teams` | Missing fields, a duplicate team name and an invalid email each show an error and create nothing. | `test/e2e/org-admin.spec.ts` |
| E2E-F7-001 | UC-1.10 | `/app/members` | Invite, change a member's role, deactivate and reactivate, remove and restore. The last Org Admin cannot be removed. | `test/e2e/org-admin.spec.ts` |

---

## Engineering Leader (F-8)

| ID | Story | Page | Scenario | Spec |
| --- | --- | --- | --- | --- |
| E2E-F8-001 | UC-1.5, 1.8, 1.9, 1.18 | `/app`, `/app/projects/[projectId]/benchmark` | The dashboard loads. In the Approvals panel on a project's Benchmarks page, open a proposed decision under Waiting for approval, comment, then approve, reject or request changes with a reason. Decision history shows the change; the brief exports as Markdown or JSON. | `test/e2e/engineering-leader.spec.ts` (visits `/app/recommendations`, which does not exist) |

---

## AI/ML Engineer (F-9 to F-16)

| ID | Story | Page | Scenario | Spec |
| --- | --- | --- | --- | --- |
| E2E-F9-001 | UC-1.2 | `/app/registry`, `/app/registry/[...modelRef]` | Filter and sort the registry; open a model profile with pricing and scores. | `test/e2e/aiml-engineer.spec.ts` |
| E2E-F10-001 | UC-1.3 | `/app/projects`, `/app/projects/new` | Create a project (name, description). Its overview `/app/projects/[projectId]` opens. The project has no scenario of its own. | `test/e2e/aiml-engineer.spec.ts` (as F10-001 and F10-002) |
| E2E-F10-002 | UC-1.3 | `/app/projects/[projectId]/settings` | Rename the project and set compliance; delete it. Delete is refused while a benchmark is queued, running or monitoring. | none |
| E2E-F11-001 | UC-1.4 | `/app/compare` | Pick 2 or more models; compare quality, cost and latency; change sort. | `test/e2e/aiml-engineer.spec.ts` |
| E2E-F12-001 | UC-1.5 | `/app/projects/[projectId]/benchmark/[benchmarkId]`, `/app/projects/[projectId]/benchmark` | A finished benchmark shows Performance, Budget and Balanced with reasons. Propose one; once approved it is the project's approved model for that scenario. | `test/e2e/aiml-engineer.spec.ts` (visits `/app/recommendations`, which does not exist) |
| E2E-F13-001 | UC-1.6 | `/app/projects/[projectId]/datasets` | Upload a CSV or JSON dataset; the row count shows and the dataset is selectable in a benchmark. | `test/e2e/aiml-engineer.spec.ts` (visits `/app/datasets`, which does not exist) |
| E2E-F13-002 | UC-1.6 | same | An invalid file shows an error and creates nothing; a new version shows in the version list. | `test/e2e/aiml-engineer.spec.ts` (same problem) |
| E2E-F13-003 | UC-1.6 | same | Copy a sample dataset; the copy belongs to the org and editing it leaves the sample unchanged. | none |
| E2E-F13-004 | UC-1.12 | same | From contexts: paste a group, keep defaults (2 per context, expected outputs on), generate, wait for review, edit a row, save. The job is `committed` and the dataset appears. Cancelling before save creates nothing and charges no credits. | none |
| E2E-F13-005 | UC-1.12 | same | From documents: upload a `.txt` or `.md` file and go through the same flow. An unsupported type is rejected. | none |
| E2E-F13-PII | UC-1.22 | same | A dataset with an email address shows findings; mask, exclude or acknowledge them. With "require clean scan" on (`/app/settings/governance`), a benchmark refuses the dataset until it is clean. | none |
| E2E-F14-001 | UC-1.7 | `/app/projects/[projectId]/benchmark/new`, `.../benchmark/[benchmarkId]/runs/[runId]` | Pick scenario, models, dataset and prompt version; see a credit estimate; start. Status goes queued → running → completed (or failed or cancelled). Results show per-model scores. | `test/e2e/aiml-engineer.spec.ts` |
| E2E-F15-001 | UC-1.8 | `/app/projects/[projectId]/benchmark/[benchmarkId]` | Share the benchmark; export results as CSV or JSON. There is no PDF export. | `test/e2e/aiml-engineer.spec.ts` |
| E2E-F16-001 | UC-1.9 | `/app/projects/[projectId]/benchmark` | Decision history (under the benchmark list) lists decisions with model, scenario, who decided and why; filters narrow it; an entry opens its detail. | `test/e2e/aiml-engineer.spec.ts` |

---

## Platform Lead (F-17)

| ID | Story | Page | Scenario | Spec |
| --- | --- | --- | --- | --- |
| E2E-F17-001 | UC-1.9, 2.4, 3.1 | `/app/projects/[projectId]/benchmark`, `.../watches`, `/app/settings/governance` | Read decisions across projects; open drift watch on the Watches tab (needs the drift release flag); add a compliance policy and see models filtered. | `test/e2e/platform-lead.spec.ts` (visits `/app/recommendations`, which does not exist) |

---

## Finance User (F-18)

| ID | Story | Page | Scenario | Spec |
| --- | --- | --- | --- | --- |
| E2E-F18-001 | UC-2.1, 2.6 | `/app/planning`, `/app/spend`, `/app/settings/reports` | Projected cost and guardrails show on Planning; a guardrail for a project with no estimate asks for one; spend shows on Spend; a cost-planning report downloads as CSV. | `test/e2e/finance-user.spec.ts` (visits `/app/recommendations`, which does not exist) |

---

## Purchase and credits (F-19 to F-21)

| ID | Story | Page | Scenario | Spec |
| --- | --- | --- | --- | --- |
| E2E-F19-001 | UC-P.1, P.2, P.3, P.5 | `/app/settings/billing` | See plan and usage; upgrade (Stripe test mode or the mock checkout); see the credit balance; buy credits; open payment method and invoices; cancel or downgrade (effective at period end). | `test/e2e/purchase-upgrade.spec.ts` |
| E2E-F20-001 | UC-P.4 | `/app/settings/billing` | Enable the drift add-on on a paid plan; cancel it. Free is refused with an upgrade message. | `test/e2e/purchase-upgrade.spec.ts` |
| E2E-F21-001 | UC-P.2 | `/app/settings/billing`, benchmark wizard | The balance shows; a benchmark shows its estimate; after it completes the balance and history reflect the charge. | `test/e2e/purchase-upgrade.spec.ts` |

---

## Tenant isolation

| ID | Scenario | Spec |
| --- | --- | --- |
| E2E-EDGE-001 | A user of org A cannot see org B in the app. Since pages carry no org id, this means the user can only switch to orgs they belong to, and project ids from org B show no data. | `test/e2e/edge-tenant-isolation.spec.ts` (visits `/app/org/[id]/dashboard`, which does not exist, and passes on any `/app` URL) |
| E2E-EDGE-002 | Every `GET /api/orgs/[orgId]/projects` for an org the user does not belong to returns 403; their own returns 200. Writes to another org's resources return 403. | `test/e2e/edge-tenant-isolation.spec.ts` |
| E2E-EDGE-003 | The org switcher lists only the user's orgs; switching changes the data shown. | `test/e2e/edge-tenant-isolation.spec.ts` |

---

## Other specs

| Spec | What it checks |
| --- | --- |
| `test/e2e/smoke.spec.ts` | Liveness and readiness probes answer without a session; a seeded member signs in and reaches the dashboard. |
| `test/e2e/login-hydration.spec.ts` | The login form does not submit natively before hydration and works after it. |

---

## Writing specs

- Sign in with the helpers in `test/e2e/fixtures/`; use a separate browser context per persona when a scenario needs two.
- Prefer `getByRole`, `getByLabel` and `getByPlaceholder`.
- Do not wrap assertions in `.catch(() => {})` or `if (visible)`: several current specs pass without checking anything this way.
- Mock or test-mode Stripe; seed only the data a scenario needs.
