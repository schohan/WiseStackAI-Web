# End-to-End Test Scenarios — Traceability Persona Goal Flows

**Source / traceability:** [user-stories-by-module.md](user-stories-by-module.md) (UC and SYS IDs).

**Purpose:** E2E scenarios labeled **F-n** with **UC-x.y** / **UC-P.x** IDs. For Playwright-oriented steps (selectors, assertions, URLs).

**Evaluation runs (F-14):** The product target is **asynchronous** — after **Run**, the UI shows **queued** then **running** with progress (not a single blocking HTTP response). Full stack requires **Redis/BullMQ**, **worker**, and **Execution Plane** (or **mock**). See [05-eval-pipeline.md](../../02-architecture/05-eval-pipeline.md). Tests against a **legacy synchronous** mock may assert immediate completion until orchestration ships.

**Conventions:**
- **Flow label:** `[F-n]` — maps to Flow F-n in the traceability document.
- **Use case:** `UC-x.y` or `UC-P.x` — mapped use case(s).
- **Persona:** Actor (Superadmin, Org Admin, Engineering Leader, AI/ML Engineer, Platform Lead, Finance User).
- **Preconditions:** Auth state, data setup, URLs.
- **Assertions:** What to verify (visibility, text, URL, API response, audit log).

---

## Table of Contents

1. [Superadmin Flows (F-1–F-5)](#superadmin-flows-f-1f-5)
2. [Org Admin Flows (F-6–F-7)](#org-admin-flows-f-6f-7)
3. [Engineering Leader Flow (F-8)](#engineering-leader-flow-f-8)
4. [AI/ML Engineer Flows (F-9–F-16)](#aiml-engineer-flows-f-9f-16)
5. [Platform Lead Flow (F-17)](#platform-lead-flow-f-17)
6. [Finance User Flow (F-18)](#finance-user-flow-f-18)
7. [Purchase and Upgrade Flows (F-19–F-21)](#purchase-and-upgrade-flows-f-19f-21)
8. [Edge Cases: Tenant lifecycle and isolation](#edge-cases-tenant-lifecycle-and-isolation)

---

## Superadmin Flows (F-1–F-5)

### [F-1] E2E-F1-001 — Provision new customer organization (happy path)

| Field | Value |
|-------|--------|
| **Flow** | F-1: Provision new customer organization |
| **Use case** | UC-0.1 |
| **Persona** | Superadmin |

**Preconditions**
- User is logged in as Superadmin (role `superadmin` or equivalent).
- User can access tenant management (e.g. nav link or direct URL).

**Steps (Playwright-oriented)**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to tenant management | URL: `/app/admin/tenants` or link with text "Tenants" / "Tenant management" | Page loads; tenant list or empty state visible. |
| 2 | Click "Create organization" / "Add tenant" / "New organization" | Button: `role=button` with name containing "Create", "Add", or "New" | Modal or form for new organization appears. |
| 3 | Fill organization name | Input with `name="name"` or `label="Organization name"` or `placeholder` containing "name" | Value entered. |
| 4 | Select or enter billing tier | Select/dropdown for tier; or input for tier/plan | Tier selected. |
| 5 | Enter or confirm usage limits (if present) | Inputs for limits (e.g. evaluations, seats) | Limits set. |
| 6 | Submit form | Button "Create", "Save", "Provision" | Form submits; no client-side validation errors. |
| 7 | Wait for success | Toast/success message or redirect | Success message visible (e.g. "Organization created") or redirect to tenant list/detail. |
| 8 | Verify tenant in list or detail | List row or detail page containing new org name | New organization appears with correct name and tier. |
| 9 | Verify Org Admin invite available | Link/button "Invite Org Admin" or "Copy invite link" or section showing invite link | Invite link or invite action is available. |

**Assertions**
- URL after create: `/app/admin/tenants` or `/app/admin/tenants/<id>`.
- At least one element with new organization name is visible.
- Invite link or "Send invite" / "Copy invite" is present (so Superadmin can send invite to Org Admin).

**API (optional for E2E)**
- POST to create organization returns 201; response includes `_id` and invite link or token.

---

### [F-1] E2E-F1-002 — Provision new organization — validation errors

| Field | Value |
|-------|--------|
| **Flow** | F-1 |
| **Use case** | UC-0.1 |
| **Persona** | Superadmin |

**Preconditions**
- Logged in as Superadmin; tenant management page open.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open create organization form | Same as E2E-F1-001 steps 1–2 | Form visible. |
| 2 | Submit with empty required fields (e.g. name) | Submit button | Validation message(s) shown; form not submitted. |
| 3 | Enter invalid data if validators exist (e.g. duplicate slug) | Fill and submit | Appropriate error message; no new tenant created. |

**Assertions**
- No navigation to tenant detail or new row in list on invalid submit.
- Error/validation text visible (e.g. "Name is required", "Organization with this slug already exists").

---

### [F-2] E2E-F2-001 — Manage tenant from detail page — view and edit

| Field | Value |
|-------|--------|
| **Flow** | F-2: Manage tenant from detail page |
| **Use case** | UC-0.5 |
| **Persona** | Superadmin |

**Preconditions**
- Superadmin logged in; at least one tenant exists (or create one per F-1).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to tenant list | `/app/admin/tenants` | List of tenants visible. |
| 2 | Click first tenant or tenant by name | Row link or `href` containing `/app/admin/tenants/` | Navigate to `/app/admin/tenants/<id>`. |
| 3 | Verify tenant info displayed | Page content | Name, slug, status, plan, member/team counts (or billing summary) visible. |
| 4 | Click Edit / "Edit tenant" | Button or link "Edit" | Edit form or inline edit visible. |
| 5 | Change name (or other editable field) | Input for name | New value entered. |
| 6 | Save | "Save" / "Update" button | Success feedback; updated name visible on page. |

**Assertions**
- URL matches `/app/admin/tenants/<tenantId>`.
- Tenant name (and any edited fields) reflect saved values.
- No error toasts on save.

---

### [F-2] E2E-F2-002 — Manage tenant — activate / suspend / add credits

| Field | Value |
|-------|--------|
| **Flow** | F-2 |
| **Use case** | UC-0.5 |
| **Persona** | Superadmin |

**Preconditions**
- Superadmin on tenant detail page for a tenant that supports suspend/activate (or add credits).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open tenant detail | `/app/admin/tenants/<id>` | Detail page loaded. |
| 2 | Click "Suspend" (or "Deactivate") | Button with label "Suspend" / "Deactivate" | Modal or confirmation may appear. |
| 3 | Enter reason if required; confirm | Reason input + Confirm button | Tenant status updates to suspended. |
| 4 | Verify status on page | Status badge or text | "Suspended" (or equivalent) visible. |
| 5 | Click "Activate" (or "Reactivate") | Button "Activate" | Tenant status updates to active. |
| 6 | If "Add credits" exists: click and enter amount, confirm | Add credits button + amount input + confirm | Credits added; balance or message updated. |

**Assertions**
- Status text reflects current state after each action.
- After add credits (if applicable), credit balance or success message updates.

---

### [F-3] E2E-F3-001 — Manage global model registry — add/update model

| Field | Value |
|-------|--------|
| **Flow** | F-3: Manage global model registry |
| **Use case** | UC-0.2 |
| **Persona** | Superadmin |

**Preconditions**
- Superadmin logged in; access to global model registry (admin area).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to model registry (admin) | URL or nav: e.g. `/app/admin/model-registry` or "Model Registry" in admin menu | Registry list or dashboard visible. |
| 2 | Click "Add model" / "Add provider" / "New entry" | Button or link to add | Form for new provider/model visible. |
| 3 | Enter provider and model name (and required metadata) | Inputs: provider, model name, pricing, context window, etc. | Form filled. |
| 4 | Set refresh schedule if present | Select or checkbox for manual/automated | Schedule set. |
| 5 | Submit / Publish | "Save" / "Publish" button | Success; new/updated entry appears in registry. |
| 6 | Verify entry in list | Table or list | New model/provider visible with updated metadata. |

**Assertions**
- After publish, registry list contains the new or updated model.
- If app exposes registry to org users, org-scoped model list (e.g. in model registry browse) shows the new data (optional cross-role check).

---

### [F-4] E2E-F4-001 — Monitor platform health — view dashboard and drill in

| Field | Value |
|-------|--------|
| **Flow** | F-4: Monitor platform health |
| **Use case** | UC-0.3 |
| **Persona** | Superadmin |

**Preconditions**
- Superadmin logged in; system health dashboard exists (e.g. `/app/admin/health` or "Health" in admin nav).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to system health dashboard | Link "Health" / "System health" or URL `/app/admin/health` (or equivalent) | Dashboard loads. |
| 2 | Verify metrics visible | Page content | At least one of: uptime, API latency, error rates, active tenants. |
| 3 | If drill-down exists: click tenant or service | Link or row for tenant/service | Drill-down view or detail opens. |
| 4 | Return to dashboard | Back or nav | Dashboard visible again. |

**Assertions**
- Health page loads without 5xx.
- Key metrics (or placeholder "N/A") are present; no requirement for specific values in E2E.

---

### [F-4] E2E-F4-002 — Platform Ops — synthesis jobs across tenants

| Field | Value |
|-------|--------|
| **Flow** | F-4: Monitor platform health |
| **Use case** | UC-0.3, UC-0.6 |
| **Persona** | Superadmin |

**Preconditions**
- Superadmin logged in; at least one golden synthesis job exists (any tenant).
- Page: `/app/admin/ops#synthesis`.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open Platform Ops | Nav "Ops" or URL `/app/admin/ops` | Page title "Platform Ops"; tabs Overview, Evals, Synthesis, Execution plane. |
| 2 | Open Synthesis tab | Tab "Synthesis" or hash `#synthesis` | Table of jobs: Job, Tenant, Status, Mode, Samples, Credits, Created, Details. |
| 3 | Click View on a job | Button "View" | Detail panel: control-plane fields (status, mode, provider, progress, draft samples, credits) and optional execution-plane sidecar. |
| 4 | (Optional) Cancel an in-flight job | Cancel action when status is queued/parsing/generating | Status becomes cancelled (or cancel error if already terminal). |

**Assertions**
- Non-superadmin cannot load `/app/admin/ops` (redirect to `/app`).
- Tenant column links to `/app/admin/tenants/{organizationId}`.
- `#synthesis` lists persisted `goldenSynthesisJobs`; `#execution-plane` lists in-memory jobs separately.

---

### [F-4] E2E-F4-003 — Platform Ops — overview and execution-plane queue

| Field | Value |
|-------|--------|
| **Flow** | F-4 |
| **Use case** | UC-0.6 |
| **Persona** | Superadmin |

**Steps**
- Open `/app/admin/ops#overview` — eval/synthesis/registry-refresh counts and execution-plane health are visible.
- Open `#evals` — persisted eval runs with View detail.
- Open `#execution-plane` — in-memory eval and synthesis queues (may be empty).

**Assertions**
- Overview distinguishes control-plane totals from in-memory active/total.
- Empty in-memory tables show an empty state, not an error, when the execution plane is reachable.

---

### [F-5] E2E-F5-001 — Manage billing and subscriptions — view and change tier

| Field | Value |
|-------|--------|
| **Flow** | F-5: Manage billing and subscriptions |
| **Use case** | UC-0.4 |
| **Persona** | Superadmin |

**Preconditions**
- Superadmin logged in; billing dashboard across organizations is available (e.g. `/app/admin/billing` or per-tenant billing from tenant detail).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to billing dashboard | Admin nav "Billing" or URL for admin billing | Billing view with orgs or usage visible. |
| 2 | Verify usage vs tier limits | Table or cards | Evaluations, datasets, seats (or similar) and limits visible for at least one org. |
| 3 | Select an org and change tier (upgrade/downgrade) if UI exists | Dropdown or "Change plan" for an org | Tier change option visible; select new tier and confirm. |
| 4 | Verify tier updated | Same org row or detail | New tier reflected. |

**Assertions**
- Billing dashboard loads; usage/tier information visible.
- If tier change is performed, UI shows updated tier.

---

## Org Admin Flows (F-6–F-7)

### [F-6] E2E-F6-001 — Onboard organization and invite team (full path)

| Field | Value |
|-------|--------|
| **Flow** | F-6: Onboard organization and invite team |
| **Use case** | UC-1.1 |
| **Persona** | Org Admin |

**Preconditions**
- User has valid Org Admin invite link (or is post-signup redirect for new org); or org exists and user is Org Admin with no teams yet.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Accept invite or land on onboarding | Open invite link or navigate to app after signup | Onboarding wizard or organization setup visible. |
| 2 | Complete organization profile | Inputs: org name, industry, size (if present) | Form filled and submitted. |
| 3 | Configure basic settings | Timezone, default preferences (if present) | Settings saved. |
| 4 | Create team | Button "Create team" / "Add team"; fill team name | Team created and visible in list. |
| 5 | Invite user: open invite flow | Button "Invite" / "Invite member" | Invite modal or page opens. |
| 6 | Enter email and select role | Email input; role dropdown (Engineer, Leader, Viewer) | Email and role set. |
| 7 | Assign to team(s) if option exists | Team multi-select or checkboxes | Team(s) selected. |
| 8 | Send invite | "Send invite" / "Invite" button | Success message; invite appears in pending invites. |
| 9 | (Optional) As invited user: open invite link and accept | Use second browser/context; open invite URL | User can accept and join org. |

**Assertions**
- Org profile saved; at least one team exists.
- Pending invite list shows the invited email and role.
- Optional: Invited user sees "Accept" and after accept is in org/team.

---

### [F-6] E2E-F6-002 — Onboard organization — validation and duplicate team

| Field | Value |
|-------|--------|
| **Flow** | F-6 |
| **Use case** | UC-1.1 |
| **Persona** | Org Admin |

**Steps**
- Submit organization profile with missing required fields → validation errors.
- Create team with duplicate name (if validation exists) → error or message.
- Invite with invalid email → validation error.

**Assertions**
- No org/team/invite created when validation fails.

---

### [F-7] E2E-F7-001 — Manage organization users and roles — invite, assign, change role

| Field | Value |
|-------|--------|
| **Flow** | F-7: Manage organization users and roles |
| **Use case** | UC-1.10 |
| **Persona** | Org Admin |

**Preconditions**
- Logged in as Org Admin; org has at least one team; user management available (e.g. Settings → Members or `/app/org/<id>/members`).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to user management | Nav "Members" / "Users" / "Team" or URL for org members | Members list and/or invites visible. |
| 2 | Open invite | Button "Invite" / "Invite user" | Invite modal/page. |
| 3 | Enter email and role (Engineer/Leader/Viewer) | Email input; role dropdown | Values set. |
| 4 | Assign to team(s) | Team selector | Teams selected. |
| 5 | Send invite | Submit | Invite in pending list. |
| 6 | (Optional) Change role of existing member | Row for member → "Edit" / "Change role" → select new role → Save | Role updated in list. |
| 7 | (Optional) Deactivate user | "Deactivate" / "Remove" with confirm | User removed or marked inactive. |

**Assertions**
- Pending invite shows correct email and role.
- After role change, member row shows new role.
- After deactivate, user no longer in active members or marked inactive.

---

## Engineering Leader Flow (F-8)

### [F-8] E2E-F8-001 — Review executive dashboard, approve recommendation, export report

| Field | Value |
|-------|--------|
| **Flow** | F-8: Review executive dashboard, approve recommendations, export reports |
| **Use case** | UC-1.5, UC-1.8, UC-1.9 |
| **Persona** | Engineering Leader |

**Preconditions**
- User logged in as Engineering Leader (or role with dashboard + approval + export); org has at least one recommendation and one shared evaluation report.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open Executive Dashboard | Nav "Dashboard" / "Executive" or URL `/app/org/<id>/dashboard` (or equivalent) | Dashboard loads with summary (initiatives, model selections, cost, compliance). |
| 2 | Locate three-tier recommendations | Section "Recommendations" or cards Performance / Budget / Balanced | At least one recommendation set visible. |
| 3 | Approve a recommendation | Button "Approve" on one option | Approval recorded; success or state change. |
| 4 | Override a recommendation (if available) | "Override" / "Reject" + reason input + confirm | Override reason saved; optional audit message. |
| 5 | Open a shared evaluation report | Link to report from dashboard or "Reports" / "Evaluations" | Report detail page opens. |
| 6 | Export report | Button "Export" / "Download"; choose PDF or CSV | Download triggered or file returned. |
| 7 | Open decision history | Nav "Decision history" / "Decisions" or link | Decision history list loads. |
| 8 | Search/filter by date, project, model, or team member | Search input or filters | Results update. |
| 9 | Open a decision entry | Row click or "View" | Full evaluation/report or rationale visible. |

**Assertions**
- Dashboard shows summary content.
- Approve/override results in success feedback and (if applicable) decision history entry.
- Export returns PDF or CSV (content type or file extension).
- Decision history is searchable/filterable and opens detail view.

---

## AI/ML Engineer Flows (F-9–F-16)

### [F-9] E2E-F9-001 — Browse and filter model registry

| Field | Value |
|-------|--------|
| **Flow** | F-9: Browse and filter model registry |
| **Use case** | UC-1.2 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Logged in as AI/ML Engineer (or equivalent); model registry is available (e.g. "Models" / "Registry" in app).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open model registry or model discovery | Nav "Models" / "Model registry" / "Discover models" or URL for registry | Registry list or scenario discovery entry point loads with model metadata. |
| 2 | Select or enter an application scenario | Scenario selector/input, e.g. "Customer support chatbot" | Initial model matches appear even with limited scenario input. |
| 3 | Add scenario detail or refinement filters | Controls for capability, context window, latency target, provider preference, evaluation criteria | Results update with improved fit/rationale. |
| 4 | Sort by scenario fit, price, performance, or latency | Sort dropdown or column header | List re-ordered. |
| 5 | Open detailed model profile | Click model row or "View details" | Detail page with benchmark breakdown, pricing (and history if available). |

**Assertions**
- Registry list loads; at least one model row visible.
- After scenario/refinement input, list content changes or stays consistent with selection and shows scenario fit.
- Model detail page shows expected metadata and benchmarks.

---

### [F-10] E2E-F10-001 — Create and manage presets

| Field | Value |
|-------|--------|
| **Flow** | F-10: Create and manage presets |
| **Use case** | UC-1.3 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Logged in as AI/ML Engineer; presets section available (e.g. "Presets" in nav or project context); org has model registry data.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to presets | "Presets" link or URL `/app/org/<id>/presets` (or under project) | Preset list or empty state. |
| 2 | Create new preset | "Create preset" / "New preset" | Preset editor/form opens. |
| 3 | Enter name and description | e.g. "Customer Support Chatbot" | Name and description filled. |
| 4 | Set scenario and optional refinements | Scenario/task, quality targets, latency target, provider preference, context window, evaluation criteria (as available) | Scenario preset is configured. |
| 5 | Save preset | "Save" / "Create" | Preset saved; appears in list; ranked scenario matches shown. |
| 6 | Model selection candidate models | "Add to model selection" / checkboxes on matching models | Models selected models are saved on the scenario preset. |
| 7 | Share or set as template (if option exists) | "Share" / "Make template" | Success or visibility updated. |

**Assertions**
- New preset appears in list with given name.
- After save, scenario matches and model selection controls may be visible (if implemented).

---

### [F-10] E2E-F10-002 — Edit and delete preset

| Field | Value |
|-------|--------|
| **Flow** | F-10 |
| **Use case** | UC-1.3 |
| **Persona** | AI/ML Engineer |

**Steps**
- Open existing preset → Edit name/requirements → Save → list shows updated name.
- Delete preset (with confirmation) → preset removed from list.

**Assertions**
- Edit persists; delete removes preset and list updates.

---

### [F-11] E2E-F11-001 — Run multi-dimensional model analysis

| Field | Value |
|-------|--------|
| **Flow** | F-11: Run multi-dimensional model analysis |
| **Use case** | UC-1.4 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Presets exist or user can pick models manually; compare/analysis feature available.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open compare/analysis | "Compare models" / "Analysis" or URL for comparison | Comparison setup or scenario preset/model selector. |
| 2 | Select scenario preset and model selection or pick 2–10 models | Preset dropdown, model selection, or model checkboxes | Selection confirmed. |
| 3 | Generate comparison | "Compare" / "Run analysis" | Comparison table/charts load (performance, cost, latency, scenario fit). |
| 4 | Drill into dimension | Click dimension or "View details" | Detailed breakdown visible. |
| 5 | Re-rank or filter by priority metric | Filter/sort control | View updates. |

**Assertions**
- Comparison view shows at least two models and multiple dimensions.
- Drill-down and filter/sort change visible content without error.

---

### [F-12] E2E-F12-001 — Get three-tier recommendations

| Field | Value |
|-------|--------|
| **Flow** | F-12: Get three-tier recommendations |
| **Use case** | UC-1.5 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Preset exists and has recommendations, or multi-dimensional analysis has been run.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open scenario preset or analysis result | Preset detail or analysis result page | Recommendations section or "Get recommendations" action. |
| 2 | Trigger or view three-tier recommendations | "Get recommendations" or already shown | Performance, Budget, Balanced options with model, cost, performance, latency, scenario fit, rationale. |
| 3 | Select one or more recommended models as final | "Select" / "Choose" / "Add to final models" on one option | Final model list for the scenario is saved; optional redirect or confirmation. |
| 4 | Verify decision history | Open decision history | New entry for selected recommendation visible. |

**Assertions**
- Three options (Performance, Budget, Balanced) are present with expected fields.
- Selected final model appears in decision history and on the scenario preset.

---

### [F-13] E2E-F13-001 — Upload and manage golden datasets

| Field | Value |
|-------|--------|
| **Flow** | F-13: Upload and manage golden datasets |
| **Use case** | UC-1.6 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Logged in as AI/ML Engineer; datasets section available (e.g. "Datasets" in nav).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Navigate to datasets | "Datasets" or URL `/app/org/<id>/datasets` (or under project) | Dataset list or empty state. |
| 2 | Create new dataset | "Create dataset" / "Upload dataset" | Form or upload flow. |
| 3 | Enter name and description | Inputs | Name and description set. |
| 4 | Upload file(s): prompts, expected outputs, criteria | File input or drag-drop; accept CSV/JSON as per spec | Upload succeeds; validation summary (row count, stats) shown. |
| 5 | Version dataset (if option exists) | "Version" / "Tag as v1.0" | Version created. |
| 6 | Verify dataset in list | List | New dataset visible and available for evaluations. |

**Assertions**
- Dataset appears in list with correct name.
- Summary (row count or stats) visible after upload.
- Dataset selectable in evaluation flow (F-14).

---

### [F-13] E2E-F13-004 — Synthesize goldens from contexts

| Field | Value |
|-------|--------|
| **Flow** | F-13: Upload and manage golden datasets |
| **Use case** | UC-1.6, UC-1.12 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Logged in; `FEATURE_GOLDEN_SYNTHESIS` enabled (or non-production); Datasets page `/app/datasets`.
- Org has credits if commit will deduct.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open create dataset | "Create dataset" | Intake UI with tabs including From contexts. |
| 2 | Choose From contexts | Tab "From contexts" | Context group editor. |
| 3 | Enter name, add a context group, paste text | Name input; group textarea | Group saved; optional `---` between chunks. |
| 4 | Set options | Max goldens per context; generate expected outputs | Defaults: 2 goldens, expected outputs on; estimated credits shown. |
| 5 | Generate Goldens | Submit | Job starts (`queued` → `generating`); progress visible. |
| 6 | Wait for review | Status `ready_for_review` | Draft rows listed (input / expected output). |
| 7 | Edit or drop a row, then save | Review table; save | Dataset created; job `committed`; dataset in list. |

**Assertions**
- Cancel before commit leaves no dataset and does not deduct credits.
- Draft count ≤ groups × max goldens per context.

---

### [F-13] E2E-F13-005 — Synthesize goldens from documents

| Field | Value |
|-------|--------|
| **Flow** | F-13 |
| **Use case** | UC-1.12 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Same as E2E-F13-004. A small `.txt` or `.md` file is available.

**Steps**
- Open From documents → upload file → set options → Generate Goldens → wait for `ready_for_review` → commit.

**Assertions**
- Unsupported type (e.g. `.exe`) is rejected; no job created.
- Feature disabled (`FEATURE_GOLDEN_SYNTHESIS=false` in production) returns a clear error (403 FEATURE_DISABLED).

---

### [F-13] E2E-F13-003 — Import golden dataset from sample catalog (optional)

| Field | Value |
|-------|--------|
| **Flow** | F-13 |
| **Use case** | UC-1.6 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Sample catalog / gallery available in UI (e.g. "From sample" or gallery on Datasets).

**Steps**
- Open catalog → pick a sample → confirm import → new team dataset appears with expected row count.

**Assertions**
- Imported dataset is a **copy** in the org; editing it does not change the global catalog entry.

---

### [F-13] E2E-F13-002 — Golden dataset — validation and versioning

| Field | Value |
|-------|--------|
| **Flow** | F-13 |
| **Use case** | UC-1.6 |
| **Persona** | AI/ML Engineer |

**Steps**
- Upload invalid format → error message; no dataset created.
- Create version v1.0 → version selector shows v1.0; dataset still usable.

**Assertions**
- Invalid upload does not create dataset; error visible.
- Version displayed in UI.

---

### [F-14] E2E-F14-001 — Run custom evaluation against golden dataset

| Field | Value |
|-------|--------|
| **Flow** | F-14: Run custom evaluation against golden dataset |
| **Use case** | UC-1.7 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- At least one golden dataset and preset or model selection available; credits or evaluation quota available if required.
- For **async** behavior: worker + Execution Plane (or mock) running; otherwise expect legacy synchronous completion.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Start new evaluation | "New evaluation" / "Run evaluation" | Evaluation setup page. |
| 2 | Select models (from preset model selection or manual) | Preset dropdown, model selection, or model multi-select | Models selected; if no model selection exists, user can choose all models matching the scenario preset. |
| 3 | Select golden dataset | Dataset dropdown or list | Dataset (and version if shown) selected. |
| 4 | Configure parameters (metrics, runs, inference) | Form fields | Parameters set. |
| 5 | Start run | "Run" / "Start evaluation" | **Target:** UI shows **queued** then **running**; optional progress fraction. **Legacy:** may jump straight to running/completed. |
| 6 | Wait for terminal state | Poll list/detail or SSE | Status **completed**, **failed**, or **cancelled**. |
| 7 | Open report | "View report" / results link | Report: per-sample scores, aggregates, model comparison, failure analysis (and recommendations if implemented). |
| 8 | Promote recommendation to scenario final list | "Accept" / "Add to final models" | Selected model is saved as a final model for the scenario/preset. |

**Assertions**
- Evaluation reaches a **terminal** state; report or explicit failure is shown.
- Report shows at least: model comparison and aggregate metrics (or failure message if run failed).
- Accepted evaluation can update the scenario/preset final model list.
- If testing API directly: **POST run** may return **202** with **`runId`** (target) vs **200** (legacy); both may exist during migration.

---

### [F-15] E2E-F15-001 — Share and export evaluation results

| Field | Value |
|-------|--------|
| **Flow** | F-15: Share and export evaluation results |
| **Use case** | UC-1.8 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- At least one completed evaluation report exists.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open completed evaluation report | From evaluations list or dashboard | Report detail page. |
| 2 | Share within platform | "Share" button → select users/teams/org → confirm | Share success; shared with list updated. |
| 3 | Export as PDF | "Export" → PDF | PDF download or PDF content type. |
| 4 | Export as CSV | "Export" → CSV | CSV download or CSV content type. |

**Assertions**
- Share modal saves; shared targets reflected.
- Export PDF and CSV return files or trigger download.

---

### [F-16] E2E-F16-001 — View decision history

| Field | Value |
|-------|--------|
| **Flow** | F-16: View decision history |
| **Use case** | UC-1.9 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- At least one decision (from recommendations or evaluation) exists; user has access to decision history.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open decision history | "Decision history" / "Decisions" in nav or link | Chronological list with model/provider, preset, dataset, who decided, rationale. |
| 2 | Search by date | Date filter or range | Results filtered. |
| 3 | Search by project or model or team member | Search input or filters | Results update. |
| 4 | Open one decision | Row click or "View" | Full evaluation report or decision detail. |

**Assertions**
- List loads; at least one decision entry visible (if data exists).
- Search/filter narrows results.
- Opening a decision shows full report or rationale.

---

## Platform Lead Flow (F-17)

### [F-17] E2E-F17-001 — Review recommendations and decision history

| Field | Value |
|-------|--------|
| **Flow** | F-17: Review recommendations and decision history |
| **Use case** | UC-1.5, UC-1.8, UC-1.9 |
| **Persona** | Platform Lead |

**Preconditions**
- Logged in as Platform Lead; org has shared reports and/or decisions.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open shared evaluation reports / recommendations | Dashboard or "Reports" / "Recommendations" (read-only) | Reports and three-tier recommendations visible. |
| 2 | Open decision history | "Decision history" / "Decisions" | List across teams: final model selected, scenario preset, dataset, rationale. |
| 3 | Open scenario watch configuration if available | "Watch" / "Drift monitoring" action on a final model or selected evaluation | Watch settings show schedule, thresholds, and new-model matching options. |
| 4 | Search by date, project, or team | Filters/search | Results filtered for governance/review. |

**Assertions**
- Reports and recommendations are read-only (no edit/delete for this role if enforced).
- Decision history shows cross-team scenario decisions and search works.

---

## Finance User Flow (F-18)

### [F-18] E2E-F18-001 — Review budget recommendations and export reports

| Field | Value |
|-------|--------|
| **Flow** | F-18: Review budget recommendations and export reports |
| **Use case** | UC-1.5, UC-1.8 |
| **Persona** | Finance User |

**Preconditions**
- Logged in as Finance User; cost/report views and shared evaluations with cost data exist.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open cost/report views | "Cost" / "Reports" / "Budget" (read-only) | Cost and report views load. |
| 2 | Review three-tier recommendations (Budget focus) | Recommendations section | Budget option and cost trade-offs visible. |
| 3 | Open shared evaluation with cost/TCO data | Link to evaluation report | Report with cost/TCO visible. |
| 4 | Export financial report | "Export" for CFO/planning | Export completes (PDF/CSV). |

**Assertions**
- Budget-oriented recommendations and cost data visible.
- Export produces a file for CFO/planning.

---

## Purchase and Upgrade Flows (F-19–F-21)

### [F-19] E2E-F19-001 — Upgrade to paid account and manage subscription

| Field | Value |
|-------|--------|
| **Flow** | F-19: Upgrade to paid account and manage subscription |
| **Use case** | UC-P.1, UC-P.2, UC-P.3, UC-P.5 |
| **Persona** | Org Admin |

**Preconditions**
- Logged in as Org Admin; org on free tier (or lower paid tier for upgrade test); billing page available.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open Billing / Subscription | "Billing" / "Subscription" or URL for org billing | Current plan and usage visible. |
| 2 | Upgrade: select paid plan | "Upgrade" / "Change plan" → select paid tier | Plan selection or checkout flow. |
| 3 | Enter/confirm payment method (if required) | Payment form or redirect to Stripe (or test mode) | Payment method saved or checkout completes. |
| 4 | Confirm upgrade | "Confirm" / "Subscribe" | Plan updates to paid; success message. |
| 5 | View credit balance | Header or Billing → Credits | Balance displayed. |
| 6 | (If credits purchasable) Purchase/top-up credits | Billing → Credits → select pack → confirm | Balance updates. |
| 7 | Update payment method or view invoices | Billing → Payment method / Invoices | Invoices list or payment method form. |
| 8 | Cancel or downgrade (optional) | Cancel/Downgrade → confirm | Message that subscription active until period end; then reverts. |

**Assertions**
- After upgrade, plan shows paid tier; credit balance visible where applicable.
- Invoices or payment method section loads.
- Cancel/downgrade shows appropriate messaging.

---

### [F-20] E2E-F20-001 — Subscribe to or cancel drift tracking add-on

| Field | Value |
|-------|--------|
| **Flow** | F-20: Subscribe to or cancel drift tracking add-on |
| **Use case** | UC-P.4 |
| **Persona** | Org Admin |

**Preconditions**
- Org Admin on billing; add-ons section exists (e.g. Billing → Add-ons).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Open Billing → Add-ons | "Add-ons" tab or link | Drift tracking add-on option visible. |
| 2 | Enable drift tracking | Toggle or "Enable" + confirm | Add-on active; success or badge. |
| 3 | Confirm watch capability is available | Navigate to drift/watch settings or scenario final model | User can configure scheduled monitoring for selected evaluations/final models. |
| 4 | Cancel add-on | "Cancel" drift add-on + confirm | Message: effective at end of billing period. |

**Assertions**
- After enable, drift add-on shown as active.
- After cancel, UI indicates cancellation at period end.

---

### [F-21] E2E-F21-001 — View credit balance and use credits for evaluations

| Field | Value |
|-------|--------|
| **Flow** | F-21: View credit balance and use credits for evaluations |
| **Use case** | UC-P.2 |
| **Persona** | AI/ML Engineer |

**Preconditions**
- Org has credits (or test setup adds credits); Engineer can run evaluations.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Check credit balance | Header or Billing page | Balance visible. |
| 2 | Start evaluation | New evaluation flow (F-14) | Estimated credit cost shown before run (if implemented). |
| 3 | Confirm and run | "Run" / "Start" | Run **accepted** (queued/async target); on **successful completion** credits deducted per policy. |
| 4 | Verify balance and history | Billing → Credits or history | Balance decreased; transaction or history entry. |

**Assertions**
- Balance visible; after successful evaluation run, balance or history reflects deduction.

---

## Edge Cases: Tenant lifecycle and isolation

These scenarios verify **tenant lifecycle** (deactivated tenants block access) and **tenant isolation** (users never see or access another tenant’s data). They support security and multi-tenancy guarantees.

---

### [F-2] E2E-F2-003 — Deactivated tenant: users cannot log in (auth blocked)

| Field | Value |
|-------|--------|
| **Flow** | F-2: Manage tenant from detail page (edge: suspend effect) |
| **Use case** | UC-0.5 |
| **Persona** | Superadmin (setup); then Org member of that tenant (victim) |
| **Category** | Edge case — tenant lifecycle |

**Preconditions**
- Two contexts/sessions: (1) Superadmin, (2) a user who belongs only to Tenant A (e.g. Org Admin or AI/ML Engineer of Tenant A).
- Tenant A exists and is **active**; user of Tenant A has valid credentials and can log in.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | (Superadmin) Suspend Tenant A | As in E2E-F2-002: open tenant detail → Suspend → confirm (with reason if required) | Tenant A status becomes suspended/deactivated. |
| 2 | (User of Tenant A) Log out if already logged in | Sign out / Log out | Session cleared; on login or home page. |
| 3 | (User of Tenant A) Attempt login with valid credentials | Login form: email + password for Tenant A user → Submit | Login is **rejected**. |
| 4 | Verify rejection reason | Error message or banner on login page | Message indicates tenant/organization is deactivated, suspended, or inactive (e.g. "Organization is suspended", "Account unavailable"). |
| 5 | Verify no session granted | — | No redirect to app dashboard; user remains on login or error page. Cookie/session must not be set for app access. |
| 6 | (Optional) Already-logged-in user: if session existed before suspend | Before step 1: User A logged in; after Superadmin suspends tenant, User A refreshes or navigates | Next request returns 403 or redirect to login with "organization suspended" (or equivalent); session invalidated for that tenant. |

**Assertions**
- After tenant deactivation, login with that tenant’s user credentials **fails** with a clear, non-generic message (e.g. organization/tenant suspended).
- No authenticated session is issued for the deactivated tenant’s user.
- Optional: Existing session for that user is invalidated on next request (middleware or API returns 403 / redirect to login).

**API (optional for E2E)**
- POST login with Tenant A user credentials after suspend → 403 or 401 with body/message indicating tenant deactivated.
- Any authenticated request with Tenant A user session after suspend → 403.

---

### [F-2] E2E-F2-004 — Reactivated tenant: users can log in again

| Field | Value |
|-------|--------|
| **Flow** | F-2 (edge: reactivation restores access) |
| **Use case** | UC-0.5 |
| **Persona** | Superadmin (reactivate); then Org member of that tenant |
| **Category** | Edge case — tenant lifecycle |

**Preconditions**
- Tenant A is **suspended** (e.g. after E2E-F2-003). User of Tenant A exists and could not log in while suspended.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | (Superadmin) Reactivate Tenant A | Tenant detail → Activate / Reactivate → confirm | Tenant A status becomes active. |
| 2 | (User of Tenant A) Log in with same credentials | Login form → submit | Login **succeeds**; redirect to app/dashboard. |
| 3 | Verify normal access | Navigate to org dashboard or any org-scoped page | User sees Tenant A data only; no "suspended" message. |

**Assertions**
- After reactivation, the same user can log in and access the org as before.

---

### [EDGE] E2E-EDGE-001 — Cross-tenant isolation: user cannot access another tenant’s app pages (UI)

| Field | Value |
|-------|--------|
| **Flow** | Cross-cutting (tenant isolation); relates to F-6, F-7, F-8–F-18 (all org-scoped flows) |
| **Use case** | Tenant isolation (UC-0.1 / UC-0.5 / SYS-5 — tenant boundaries) |
| **Persona** | Any org user (e.g. Org Admin or AI/ML Engineer of Tenant A) |
| **Category** | Edge case — tenant isolation |

**Preconditions**
- User A belongs **only** to Tenant A (orgId = `orgA`). Tenant B exists (orgId = `orgB`). User A has valid session and can access Tenant A’s app (e.g. `/app/org/orgA/...` or org selector showing only Org A).

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | (User A) Log in and confirm Tenant A context | Login → select org or land on org-scoped page | User sees only Tenant A (e.g. org switcher shows only Org A, or URL contains `orgA`). |
| 2 | Manually navigate to Tenant B’s app URL | Direct URL: e.g. `/app/org/orgB/dashboard` or `/app/org/orgB/presets` (replace `orgB` with real Tenant B id) | Access **denied**. |
| 3 | Verify denial | Page content or redirect | Either: (a) 403 Forbidden page, or (b) redirect to login/unauthorized, or (c) redirect to User A’s own org (e.g. `/app/org/orgA/...`). Page must **not** show Tenant B’s data (no dashboard, presets, or members of Org B). |
| 4 | Repeat for other org-scoped routes | e.g. `/app/org/orgB/evaluations`, `/app/org/orgB/datasets`, `/app/org/orgB/members`, `/app/org/orgB/billing` | Same behavior: no access to Tenant B; 403 or redirect. |

**Assertions**
- User A cannot view any Tenant B app page. Response is 403 or redirect; **no** Tenant B data rendered.
- User A never sees Tenant B in org switcher (unless they are also a member of Tenant B, which is out of scope for this scenario).

---

### [EDGE] E2E-EDGE-002 — Cross-tenant isolation: user cannot access another tenant’s data via API

| Field | Value |
|-------|--------|
| **Flow** | Cross-cutting (tenant isolation) |
| **Use case** | Tenant isolation |
| **Persona** | Any org user (e.g. AI/ML Engineer of Tenant A) |
| **Category** | Edge case — tenant isolation |

**Preconditions**
- User A belongs only to Tenant A; auth token/session for User A. Tenant B exists (`orgB`). Know valid resource IDs for Tenant B (e.g. preset id, dataset id, evaluation id) from seed or prior setup.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | (As User A) Call API for Tenant B’s org context | e.g. `GET /api/orgs/orgB/dashboard` or `GET /api/orgs/orgB/presets` with User A’s session cookie/header | Response **403 Forbidden** (or 404 if app hides existence). Body must not return Tenant B’s data. |
| 2 | Attempt to read Tenant B resource by ID | e.g. `GET /api/orgs/orgB/presets/<presetIdB>`, `GET /api/orgs/orgB/datasets/<datasetIdB>`, `GET /api/orgs/orgB/evaluations/<evalIdB>` with User A’s auth | 403 (or 404). No preset/dataset/evaluation payload for Tenant B. |
| 3 | Attempt to modify Tenant B resource | e.g. `PATCH /api/orgs/orgB/presets/<presetIdB>`, `DELETE /api/orgs/orgB/datasets/<datasetIdB>` with User A’s auth | 403. No change to Tenant B’s data. |
| 4 | Attempt to create resource in Tenant B | e.g. `POST /api/orgs/orgB/presets` with User A’s auth and body | 403. No new resource created in Tenant B. |

**Assertions**
- Every request with User A’s credentials and `orgId = orgB` (or Tenant B resource IDs) returns **403** (or 404 where appropriate). Response body must not leak Tenant B’s data.
- Server must enforce org membership (or tenant boundary) on all org-scoped API routes; not only UI.

---

### [EDGE] E2E-EDGE-003 — Cross-tenant isolation: org switcher and nav only show user’s tenants

| Field | Value |
|-------|--------|
| **Flow** | Cross-cutting (tenant isolation) |
| **Use case** | Tenant isolation |
| **Persona** | User belonging to one or more orgs (e.g. Tenant A only, or Tenant A + Tenant C) |
| **Category** | Edge case — tenant isolation |

**Preconditions**
- User has membership in one or more tenants only (e.g. Tenant A; or Tenant A and Tenant C). No membership in Tenant B.

**Steps**

| Step | Action | Selector / Target | Expected outcome |
|------|--------|-------------------|------------------|
| 1 | Log in and open org switcher / org selector | Nav: org dropdown or "Switch organization" | List shows **only** organizations the user is a member of. |
| 2 | Verify Tenant B not listed | Inspect dropdown/list options | No option for Tenant B (or any org user is not a member of). |
| 3 | Select another org user belongs to (if any) | Select Tenant C from switcher | Context switches to Tenant C; URL and data reflect Tenant C. |
| 4 | Verify URL and data scope | URL and page content | URL contains Tenant C’s org id; data (dashboard, presets, etc.) is Tenant C’s only. |

**Assertions**
- Org switcher lists only orgs the user belongs to; never other tenants.
- After switching, all subsequent UI and API calls are scoped to the selected org.

---

## Flow-to-Scenario Index (for traceability)

| Flow | Use case(s) | Scenario IDs |
|------|-------------|--------------|
| F-1 | UC-0.1 | E2E-F1-001, E2E-F1-002 |
| F-2 | UC-0.5 | E2E-F2-001, E2E-F2-002, E2E-F2-003, E2E-F2-004 |
| F-3 | UC-0.2 | E2E-F3-001 |
| F-4 | UC-0.3, UC-0.6 | E2E-F4-001, E2E-F4-002, E2E-F4-003 |
| F-5 | UC-0.4 | E2E-F5-001 |
| F-6 | UC-1.1 | E2E-F6-001, E2E-F6-002 |
| F-7 | UC-1.10 | E2E-F7-001 |
| F-8 | UC-1.5, UC-1.8, UC-1.9 | E2E-F8-001 |
| F-9 | UC-1.2 | E2E-F9-001 |
| F-10 | UC-1.3 | E2E-F10-001, E2E-F10-002 |
| F-11 | UC-1.4 | E2E-F11-001 |
| F-12 | UC-1.5 | E2E-F12-001 |
| F-13 | UC-1.6, UC-1.12 | E2E-F13-001, E2E-F13-002, E2E-F13-003, E2E-F13-004, E2E-F13-005 |
| F-14 | UC-1.7 | E2E-F14-001 |
| F-15 | UC-1.8 | E2E-F15-001 |
| F-16 | UC-1.9 | E2E-F16-001 |
| F-17 | UC-1.5, UC-1.8, UC-1.9 | E2E-F17-001 |
| F-18 | UC-1.5, UC-1.8 | E2E-F18-001 |
| F-19 | UC-P.1, UC-P.2, UC-P.3, UC-P.5 | E2E-F19-001 |
| F-20 | UC-P.4 | E2E-F20-001 |
| F-21 | UC-P.2 | E2E-F21-001 |
| EDGE (F-2) | UC-0.5 | E2E-F2-003, E2E-F2-004 |
| EDGE (isolation) | Tenant isolation | E2E-EDGE-001, E2E-EDGE-002, E2E-EDGE-003 |

---

## Notes for Playwright Code Generation

1. **Auth:** Use fixtures or `storageState` for Superadmin, Org Admin, Engineering Leader, AI/ML Engineer, Platform Lead, Finance User so tests run as the correct persona.
2. **Base URL:** Parameterize `baseURL` (e.g. `process.env.PLAYWRIGHT_BASE_URL` or config).
3. **Selectors:** Prefer `getByRole`, `getByLabelText`, `getByPlaceholder`; use `data-testid` only where roles/labels are insufficient.
4. **Orgs/tenants:** Use seeded org IDs or create org in test (F-1/F-6) and reuse `orgId` in URLs like `/app/org/<orgId>/...`.
5. **Async:** Use `expect(locator).toBeVisible()` and `page.waitForURL()` (or equivalent) after navigations and form submits.
6. **APIs:** For stability, mock external billing (Stripe) in E2E or use test mode; seed DB with minimal data per scenario where possible.
7. **Edge cases (tenant lifecycle & isolation):** For E2E-F2-003/E2E-F2-004 use two contexts: one Superadmin (suspend/reactivate), one tenant user (login attempts). Seed two orgs (Tenant A, Tenant B) with known IDs; ensure User A is member only of Tenant A. For E2E-EDGE-001/002 use User A’s session and request URLs/bodies that reference `orgB` or Tenant B resource IDs; assert 403 (or 404) and that no Tenant B data appears in response or DOM.
