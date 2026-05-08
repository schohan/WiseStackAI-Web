# Tier 1: Team Plan (MVP)

> **Canonical spec** for this tier. Single source of truth — edit here. See [README.md](README.md) for index.

**Problems solved:** P1 (Decision complexity at scale) and P2 (Re-evaluation burden)

**Why users will pay:** This tier eliminates the 40-80 hours teams spend researching LLM options per initiative and replaces the trial-and-error evaluation loop with structured, repeatable evaluation against the team's actual workload. The golden dataset evaluation is the **highest willingness-to-pay feature** in enterprise research — it is the core of the MVP, not an afterthought.

**Primary personas:** AI/ML Engineer (hands-on user), Org Admin (setup and management)

**Secondary personas:** Engineering Leader (read-only dashboards, approvals, exports), Finance User (lightweight cost visibility where Tier 1 exposes it before full TCO in Tier 2)

**Cross-tier alignment:** Problems **P1** and **P2** per [PRD §5](../../00_-requirements/product-requirements-document.md).

**Revenue:** Free tier for adoption → paid Team plan for evaluation volume and dataset storage.

> "If WiseStackAI owns the evaluation loop, it owns the renewal." — ChatGPT research

---

### UC-1.1: Onboard Organization and Invite Team

| Field | Description |
| --- | --- |
| **Actor** | Org Admin |
| **Goal** | Set up the organization and invite team members so they can start using WiseStackAI |
| **Preconditions** | Org Admin has received invite from Superadmin or self-registered |
| **Main flow** | 1. Org Admin logs in and completes organization profile (name, industry, size). 2. Configures basic settings (default preferences, timezone). 3. Creates team(s) within the organization. 4. Invites users via email, assigning roles (Engineer, Leader, Viewer). 5. Invited users accept and create accounts. |
| **Postconditions** | Organization is active. Team members can log in with appropriate roles. |
| **Alternatives** | User already has a WiseStackAI account → added to org without re-registration. Invite expires → Org Admin re-sends. |

---

### UC-1.2: Browse and Filter the Model Registry

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer |
| **Goal** | Explore the full landscape of 100+ models to understand available options before creating a preset or running an evaluation |
| **Problems addressed** | P1 (Decision complexity — replaces scattered provider docs, blogs, and spreadsheets) |
| **Preconditions** | User is logged in. Global model registry is current. |
| **Main flow** | 1. Engineer opens the model registry. 2. Browses models with real-time metadata: provider, pricing (input/output tokens), context window, capabilities, benchmark scores, deployment options. 3. Filters by criteria: provider, price range, context window, benchmark threshold, compliance certifications. 4. Sorts by any dimension (price, performance, latency). 5. Views detailed model profile with benchmark breakdowns and pricing history. |
| **Postconditions** | Engineer has a shortlist of candidate models grounded in current data — not stale blog posts. |
| **Alternatives** | No models match filters → system suggests relaxing constraints. New model added since last visit → highlighted as "New." |

---

### UC-1.3: Create and Manage Presets

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer |
| **Goal** | Define reusable requirements profiles (presets) so the team can get instant, structured recommendations for any new initiative without starting from scratch |
| **Problems addressed** | P1 (Decision complexity), P5 (Fragmented tooling — replaces Slack threads and spreadsheets) |
| **Preconditions** | User is logged in. At least one team exists. |
| **Main flow** | 1. Engineer creates a new preset with a descriptive name (e.g., "Customer Support Chatbot — HIPAA"). 2. Defines requirements: task type, minimum performance thresholds, maximum latency (P50/P95/P99), budget ceiling, required compliance certifications, preferred/excluded providers, deployment constraints (region, on-prem/cloud). 3. Saves the preset to the team workspace. 4. WiseStackAI matches the preset against the model registry and returns ranked recommendations. 5. Engineer can share the preset with other team members or make it an org-wide template. |
| **Postconditions** | Preset is saved and produces recommendations. Can be reused for future evaluations. |
| **Alternatives** | No models match all constraints → system shows partial matches with unmet criteria highlighted. Engineer clones an existing preset and modifies it. |

---

### UC-1.4: Run Multi-Dimensional Model Analysis

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer |
| **Goal** | Compare candidate models across performance, cost, compliance, and latency in a single view to make an informed selection |
| **Problems addressed** | P1 (Decision complexity — replaces manual comparison across dimensions) |
| **Preconditions** | Preset exists or models are manually selected. Registry data is current. |
| **Main flow** | 1. Engineer selects a preset or manually picks 2-10 models to compare. 2. System generates a multi-dimensional comparison: performance scores (MMLU, HumanEval, domain benchmarks), cost (API pricing per 1K tokens, estimated monthly cost for workload), compliance status (HIPAA, GDPR, SOC2, data residency), latency (P50, P95, P99 by region). 3. Engineer views results in a comparison table and interactive charts. 4. Drills into any dimension for detailed breakdown. 5. Filters or re-ranks by priority dimension. |
| **Postconditions** | Engineer has a clear, data-driven comparison replacing hours of manual research. |
| **Alternatives** | Missing benchmark data for a model → flagged with "data unavailable" rather than hidden. |

---

### UC-1.5: Get Three-Tier Recommendations

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer, Engineering Leader |
| **Goal** | Receive three clear options — Performance, Budget, and Balanced — so trade-off discussions are grounded in data, not opinion |
| **Problems addressed** | P1 (Decision complexity), P4 (Cost leakage — Budget option surfaces cheaper alternatives) |
| **Preconditions** | Preset exists or multi-dimensional analysis has been run. |
| **Main flow** | 1. System automatically generates three recommendations from the analysis: **Performance** (maximum capability, regardless of cost), **Budget** (cost-optimized, meets minimum thresholds), **Balanced** (best value — optimal performance per dollar). 2. Each recommendation includes: selected model/provider, projected monthly cost, performance scores, compliance status, latency estimates, and a rationale summary explaining why it was chosen. 3. Engineer reviews and selects one, or shares all three with the Engineering Leader for approval. |
| **Postconditions** | Decision is documented with rationale. Selected recommendation is saved to decision history. |
| **Alternatives** | Only one model qualifies → single recommendation returned with explanation. Engineering Leader overrides recommendation → override reason is logged. |

---

### UC-1.6: Upload and Manage Golden Datasets

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer |
| **Goal** | Upload domain-specific test data so all evaluations are grounded in actual workload, not generic benchmarks |
| **Problems addressed** | P2 (Re-evaluation burden — golden datasets enable instant, repeatable evaluation) |
| **Preconditions** | User is logged in. Team workspace exists. |
| **Main flow** | 1. Engineer creates a new golden dataset with a name and description (e.g., "Insurance Claims — Q4 2025"). 2. **Either** uploads file(s) with sample rows: input prompts, expected outputs (ground truth), and evaluation criteria (accuracy, completeness, format compliance) **or** **imports from the platform sample catalog** (curated starter datasets by use-case) into the team's workspace. 3. System validates the dataset format and displays a summary (row count, input/output stats). 4. Engineer versions the dataset (v1.0). 5. Dataset is available for all team evaluations. |
| **Postconditions** | Golden dataset is stored, versioned, and ready for evaluation runs. Team members can see and use it. |
| **Alternatives** | Invalid format → system shows validation errors with guidance. Large dataset → upload in batches or via API. Engineer updates the dataset → new version created, old version preserved. Sample catalog entry is a **copy** into the org — edits do not change the global catalog. |

---

### UC-1.7: Run Custom Evaluation Against Golden Dataset

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer |
| **Goal** | Evaluate one or more models against the team's golden dataset to produce application-specific performance reports — replacing generic benchmarks with production-relevant metrics |
| **Problems addressed** | P2 (Re-evaluation burden — minutes instead of days), P1 (Decision complexity — objective, workload-specific comparison) |
| **Preconditions** | At least one golden dataset exists (uploaded or imported from sample catalog). Models are selected (via preset or manual). Sufficient evaluation credits / tier limits (see UC-P.2). **Infrastructure:** Control Plane can reach **Redis** (job queue) and the configured **Execution Plane** URL (Python service in production, or **mock Execution Plane** in dev — see [eval pipeline](../../02-architecture/05-eval-pipeline.md)). |
| **Main flow** | 1. Engineer selects models to evaluate (from preset recommendations or manual selection). 2. Selects the golden dataset and version. 3. Configures evaluation parameters: metrics (accuracy, completeness, hallucination rate, format compliance), runs per sample, temperature and other inference settings. 4. Initiates the run. **API returns immediately** with **202 Accepted** and a **`runId`**; evaluation status becomes **`queued`**. 5. **Control Plane** enqueues a job (**BullMQ**); **worker** sends a validated **`EvalRunRequest`** to the **Execution Plane** (`POST /internal/eval/run`). 6. Execution Plane runs inference/tooling per sample (outside this repo); streams **progress** and optional **trace events** back via authenticated **callbacks** (`ExecutionStatusUpdate`, batched `TraceEvent`, final `EvaluationResult`). 7. UI shows **`running`** → **`completed`** (or **`failed`** / **`cancelled`**); user may **poll** or use **SSE** (when implemented) for live progress and traces. 8. System persists per-sample results, aggregates, model-by-model comparison, failure analysis, and **three-tier recommendations** when included in the result payload. |
| **Postconditions** | Evaluation report is saved to the team workspace. Results link **preset**, **dataset version**, and **run** identity for reproducibility. Wire payloads conform to repo **`contracts/*.schema.json`**. |
| **Alternatives** | Insufficient credits → block with upgrade/top-up (UC-P.3). Queue/worker down → remains `queued` until retried or timed out per ops policy. Execution Plane error → `failed`, credits refunded per product rules, `errorDetails` per model where available. User cancels → `cancelled`. Regression callbacks (invalid status order) rejected by Control Plane (**409**). |

---

### UC-1.8: Share and Export Evaluation Results

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer, Engineering Leader |
| **Goal** | Share evaluation results with team members and stakeholders for review and decision-making |
| **Problems addressed** | P5 (Fragmented tooling — replaces emailing spreadsheets and Slack screenshots) |
| **Preconditions** | At least one evaluation has been run. |
| **Main flow** | 1. Engineer opens a completed evaluation report. 2. Shares within the platform: shares with specific users, teams, or the entire org. 3. Exports as PDF or CSV for external stakeholders. 4. Engineering Leader receives a notification, reviews the three-tier recommendations, and approves or requests changes. |
| **Postconditions** | Report is shared. Decision is logged in the team's decision history with timestamp and participants. |
| **Alternatives** | Engineering Leader requests re-evaluation with different parameters → new evaluation linked to original. |

---

### UC-1.9: View Decision History

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer, Engineering Leader |
| **Goal** | Review past decisions to understand what was chosen, why, and when — creating an audit trail that replaces tribal knowledge |
| **Problems addressed** | P5 (Fragmented tooling — no audit trail, no shared learnings) |
| **Preconditions** | At least one evaluation or recommendation has been acted on. |
| **Main flow** | 1. User opens the decision history for their team or organization. 2. Browses a chronological log of all decisions: which model/provider was selected, which preset was used, which golden dataset was evaluated against, who made the decision, the three-tier recommendations that were generated, and the rationale for the final choice. 3. Searches by date, project, model, or team member. 4. Clicks into any decision to see the full evaluation report. |
| **Postconditions** | User has full visibility into past decisions. New team members can onboard by reviewing history. |
| **Alternatives** | No decisions logged yet → system prompts to run first evaluation. |

---

### UC-1.10: Manage Organization Users and Roles

| Field | Description |
| --- | --- |
| **Actor** | Org Admin |
| **Goal** | Control who has access to the organization and what they can do, including deactivating, reactivating, and soft-deleting/restoring user accounts within the organization |
| **Preconditions** | Organization is provisioned. Actor has `member.manage` (and related) permissions. |
| **Main flow** | 1. Org Admin navigates to user management. 2. **Invite:** Invites a new user via email and assigns a role (Engineer, Leader, Viewer). Assigns user to one or more teams. User accepts invite and gains scoped access. 3. **Deactivate:** Org Admin deactivates a user → user immediately loses access to the organization; membership remains but is marked inactive. 4. **Reactivate:** Org Admin reactivates a previously deactivated user → user regains access with same role and team assignments. 5. **Delete (soft):** Org Admin deletes a user from the organization → **all** of that user's memberships in the org (org-level and team-level) are soft-deleted; the user's sessions are revoked so they lose access immediately; user record and org data are retained for audit and compliance. The removed user cannot access the system with that email until re-invited. 6. **Restore:** Org Admin restores a soft-deleted user → membership is restored; user regains access with previous role and team assignments (or Org Admin re-assigns). All actions are logged to the audit trail. |
| **Postconditions** | User has correct access level. Deactivated/deleted users cannot access the org until reactivated or restored. When a user is removed (soft delete), they have no active membership in the org and all their sessions are revoked. All changes are logged. |
| **Alternatives** | Org Admin removes a user (soft delete) → all their memberships in the org are soft-deleted and sessions revoked; their evaluations and presets remain accessible to the team; membership is recoverable via Restore. User leaves the organization → Org Admin deactivates or soft-deletes. Last Org Admin cannot be deactivated or deleted until another Org Admin exists. Organizational users cannot leave on their own; join/leave is controlled only by Org Admin (invite and remove). |

---

### UC-1.11: Delete Own Account (Soft Delete)

| Field | Description |
| --- | --- |
| **Actor** | Any authenticated user |
| **Goal** | Request deletion of their own account so their data is no longer actively accessible, while retaining records for audit and compliance. Deletion is reversible: the user can restore the account without signing up again. |
| **Preconditions** | User is authenticated. |
| **Main flow** | 1. User navigates to account or security settings (e.g. Settings → Profile). 2. Selects "Delete my account" (or equivalent). 3. System displays consequences: loss of access; action is reversible via **Restore account**. 4. User confirms (e.g. re-enters password or confirms). 5. System **soft-deletes** the user: sets `deletedAt` on the user record; revokes all sessions; does **not** hard-delete the user or audit data. 6. User is logged out. If the user logs in again (same credentials), they see an "Account deleted" message with a **Restore account** option. |
| **Restore flow** | 1. User whose account is soft-deleted logs in again (same email/password). 2. User is shown the dashboard with an "Account deleted" message and a single **Restore account** button. 3. User clicks **Restore account**. 4. System clears `deletedAt` on the user record (no signup or re-registration). 5. User can continue using the app; dashboard refreshes with full access. |
| **Postconditions** | After delete: user account is soft-deleted; user cannot access the app until they log in again and optionally restore. After restore: account is active again; no new signup required. Data is retained for audit/compliance; no hard delete. |
| **Alternatives** | **Visibility:** The "Delete my account" action is shown only to users who are the sole member in every organization they belong to (e.g. self-signup org owners with no other members). Organizational (invited) users do not see the option. User has sole Org Admin role in an org → system may require transferring org admin or deleting the org first. User may instead sign up again (new account) rather than restore. |

---
