# WiseStackAI — Use Cases

Use cases organized by release tier, from MVP to full enterprise. Each tier is designed to solve at least one enterprise problem well enough that users are willing to pay for it. Tiers build on each other — later tiers assume all earlier use cases are available.

**Source documents:** [problem.md](./problem.md) (5 enterprise problems), [personas.md](./personas.md) (6 user personas), [personas-for-marketing.md](./personas-for-marketing.md) (buying triggers), [value-prop-chatgpt.md](../research/value-prop-chatgpt.md) (monetization ranking).

---

## Enterprise Problems Reference

For quick reference, the five compounding enterprise problems this product addresses:

| # | Problem | Quantified Pain |
| --- | --- | --- |
| P1 | Decision complexity at scale | 40-80 hours per AI initiative researching options |
| P2 | Re-evaluation burden | Best choice goes stale within days; re-running evals consumes engineering time |
| P3 | Compliance and governance risk | 60-80% of options non-compliant; manual review is error-prone |
| P4 | Cost leakage | 3-5x overspend due to poor model-provider matching |
| P5 | Fragmented tooling and tribal knowledge | No audit trail, no shared learnings, no system of record |

---

## Monetization Ranking (from research)

Use cases are sequenced to align with what enterprises will actually pay for:

1. **Custom evaluation with golden datasets** — Highest willingness to pay
2. **Compliance & governance automation** — Strong enterprise procurement driver
3. **TCO + cost optimization modeling** — CFO-friendly, FinOps-aligned
4. **Drift tracking & proactive alerts** — High retention, medium direct monetization
5. **Registry & recommendations** — Supporting features, bundle only

---

## Tier Overview

| Tier | Name | Primary Problem Solved | Primary Personas | Revenue Model |
| --- | --- | --- | --- | --- |
| **T0** | Platform Foundation | — (Internal) | Superadmin | Internal ops cost |
| **T1** | Team Plan (MVP) | P1: Decision complexity, P2: Re-evaluation burden | AI/ML Engineer, Org Admin | Free → Low ACV, bottom-up |
| **T2** | Platform / FinOps Plan | P4: Cost leakage, P2: Re-evaluation burden | Platform Lead, Finance User, AI/ML Engineer | Moderate ACV |
| **T3** | Enterprise Governance Plan | P3: Compliance risk, P5: Fragmented tooling | Engineering Leader, Platform Lead, Org Admin | Highest ACV (six-figure) |

---

# Tier 0: Platform Foundation (Internal)

**Purpose:** Infrastructure use cases required for the platform to operate. Not customer-facing features — these are the internal capabilities that enable all other tiers.

**Build first.** No tier can function without these.

---

### UC-0.1: Provision a Customer Organization

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Create a new customer organization (tenant) so their team can begin using WiseStackAI |
| **Preconditions** | Customer has signed up or been approved for onboarding |
| **Main flow** | 1. Superadmin navigates to tenant management. 2. Creates a new organization with name, billing tier, and usage limits. 3. System provisions isolated tenant (database, storage, config). 4. System generates an invite link for the Org Admin. 5. Superadmin sends invite to the customer's designated Org Admin. |
| **Postconditions** | Organization exists with default settings. Org Admin can log in and begin setup. |
| **Alternatives** | Organization already exists (error). Billing tier requires manual approval (pending state). |

---

### UC-0.2: Manage the Global Model Registry

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Keep the global model registry current so all customers see accurate, up-to-date model data |
| **Preconditions** | Platform is operational |
| **Main flow** | 1. Superadmin adds a new provider or model to the global registry. 2. Enters or updates metadata: pricing (input/output tokens), capabilities, context windows, benchmarks (MMLU, HumanEval, etc.), deployment options, and compliance metadata. 3. Sets refresh schedule (manual or automated scrape). 4. Publishes update — all customer organizations immediately see the new/updated data. |
| **Postconditions** | 100+ models tracked with current pricing, capabilities, benchmarks, and compliance metadata. |
| **Alternatives** | Automated scrape detects a pricing change → flags for Superadmin review before publishing. Model deprecated → Superadmin marks as deprecated, triggers drift alerts for affected customers. |

---

### UC-0.3: Monitor Platform Health

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Ensure the platform is operating reliably for all customer organizations |
| **Preconditions** | Platform is deployed |
| **Main flow** | 1. Superadmin views system health dashboard (uptime, API latency, error rates, active tenants). 2. Identifies anomalies (spike in errors, degraded performance). 3. Drills into affected tenant or service. 4. Takes corrective action (restart service, scale resources, notify affected customers). |
| **Postconditions** | Platform issues are resolved before customer impact. |
| **Alternatives** | Automated alerting notifies Superadmin before manual check. Maintenance window requires scheduling and customer notification. |

---

### UC-0.4: Manage Billing and Subscriptions

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Manage subscription tiers, usage tracking, and invoicing across all organizations |
| **Preconditions** | Organizations are provisioned |
| **Main flow** | 1. Superadmin views billing dashboard across all organizations. 2. Reviews usage against tier limits (evaluations run, datasets uploaded, seats used). 3. Upgrades/downgrades tier at customer request. 4. Resolves billing disputes or overages. |
| **Postconditions** | All organizations are on correct tiers with accurate billing. |
| **Alternatives** | Organization exceeds usage limits → system enforces soft limits (warning) or hard limits (feature gating). |

---

### UC-0.5: Manage Tenant from Detail Page

| Field | Description |
| --- | --- |
| **Actor** | Superadmin |
| **Goal** | Add, manage, activate, deactivate, or add credits for a tenant from the tenant detail page so all lifecycle and billing actions are available in one place |
| **Preconditions** | Superadmin is logged in. Tenant exists. |
| **Main flow** | 1. Superadmin navigates to **app/admin/tenants/<id>** (tenant detail page). 2. Views tenant info: name, slug, status, plan, member/team counts, billing (plan, status, usage, credit balance). 3. **Edit:** updates name, settings, or plan via form; system persists and audits. 4. **Activate:** clicks Activate for a suspended tenant; system sets status to active and audits. 5. **Deactivate/Suspend:** clicks Suspend; enters reason (required); confirms; system revokes access and audits. 6. **Add credits:** enters credit amount and optional reason; submits; system adds to tenant billing account and records in audit. |
| **Postconditions** | Tenant metadata, status, plan, or credit balance is updated as requested. All actions are recorded in the governance audit trail. |
| **Alternatives** | Suspend requires a reason. Add-credits may have policy limits (e.g. max per transaction). Billing plan change may use existing PUT admin billing endpoint. |

---

# Tier 1: Team Plan (MVP)

**Problems solved:** P1 (Decision complexity at scale) and P2 (Re-evaluation burden)

**Why users will pay:** This tier eliminates the 40-80 hours teams spend researching LLM options per initiative and replaces the trial-and-error evaluation loop with structured, repeatable evaluation against the team's actual workload. The golden dataset evaluation is the **highest willingness-to-pay feature** in enterprise research — it is the core of the MVP, not an afterthought.

**Primary personas:** AI/ML Engineer (hands-on user), Org Admin (setup and management)

**Secondary personas:** Engineering Leader (read-only dashboards)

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
| **Main flow** | 1. Engineer creates a new golden dataset with a name and description (e.g., "Insurance Claims — Q4 2025"). 2. Uploads sample documents: input prompts, expected outputs (ground truth), and evaluation criteria (accuracy, completeness, format compliance). 3. System validates the dataset format and displays a summary (row count, input/output stats). 4. Engineer versions the dataset (v1.0). 5. Dataset is available for all team evaluations. |
| **Postconditions** | Golden dataset is stored, versioned, and ready for evaluation runs. Team members can see and use it. |
| **Alternatives** | Invalid format → system shows validation errors with guidance. Large dataset → upload in batches or via API. Engineer updates the dataset → new version created, old version preserved. |

---

### UC-1.7: Run Custom Evaluation Against Golden Dataset

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer |
| **Goal** | Evaluate one or more models against the team's golden dataset to produce application-specific performance reports — replacing generic benchmarks with production-relevant metrics |
| **Problems addressed** | P2 (Re-evaluation burden — minutes instead of days), P1 (Decision complexity — objective, workload-specific comparison) |
| **Preconditions** | At least one golden dataset is uploaded. Models are selected (via preset or manual). |
| **Main flow** | 1. Engineer selects models to evaluate (from preset recommendations or manual selection). 2. Selects the golden dataset to evaluate against. 3. Configures evaluation parameters: metrics to measure (accuracy, completeness, hallucination rate, format compliance), number of runs per sample, temperature and other inference settings. 4. Initiates the evaluation run. 5. System executes each model against every sample in the golden dataset. 6. System scores results against ground truth and generates a detailed report: per-sample scores, aggregate metrics, model-by-model comparison, failure analysis (which samples each model got wrong and why). |
| **Postconditions** | Evaluation report is saved to team workspace. Results are linked to the preset and dataset version for reproducibility. |
| **Alternatives** | Evaluation exceeds compute budget → system warns before executing. Model API is rate-limited or unavailable → system retries, then flags affected results. |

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
| **Goal** | Control who has access to the organization and what they can do |
| **Preconditions** | Organization is provisioned. |
| **Main flow** | 1. Org Admin navigates to user management. 2. Invites a new user via email and assigns a role: **Engineer** (run evaluations, create presets), **Leader** (read-only dashboards, approve recommendations), **Viewer** (read-only access). 3. Assigns user to one or more teams. 4. User accepts invite and gains scoped access. 5. Org Admin can later change roles, reassign teams, or deactivate users. |
| **Postconditions** | User has correct access level. All changes are logged. |
| **Alternatives** | Org Admin removes a user → their evaluations and presets remain accessible to the team. User leaves the organization → Org Admin deactivates. |

---

# Tier 2: Platform / FinOps Plan

**Problems solved:** P4 (Cost leakage) and P2 (Re-evaluation burden — automated via drift alerts)

**Why users will pay:** This tier addresses the CFO's nightmare — 3-5x overspend on AI infrastructure with no visibility or forecasting. If WiseStackAI can demonstrate **40-70% cost reduction**, that's an immediate enterprise purchase trigger. Drift alerts make the platform a continuous system (not a one-time tool), creating operational dependency and driving renewal.

**Primary personas:** Platform Lead, Finance User, AI/ML Engineer (benefits from drift)

**Revenue:** Moderate ACV. Buyer = Platform engineering + Finance.

> "Unlike generic AI tooling, cost transparency touches the CFO." — ChatGPT research

**Prerequisite:** All Tier 1 use cases are available.

---

### UC-2.1: View TCO Dashboard

| Field | Description |
| --- | --- |
| **Actor** | Finance User, Engineering Leader |
| **Goal** | Understand the total cost of ownership across all AI initiatives in a single view — replacing multi-provider invoice reconciliation |
| **Problems addressed** | P4 (Cost leakage — surfaces hidden costs and overspend) |
| **Preconditions** | Organization has active presets and evaluations. Cost data is available from the model registry. |
| **Main flow** | 1. Finance User opens the TCO dashboard. 2. Views aggregate spend broken down by: team, project, provider, model, time period. 3. Sees cost components: API pricing (input/output tokens), estimated inference volume, tokenizer efficiency variance, and total projected monthly/annual cost. 4. Identifies overspend: highlights where teams are using expensive models for workloads that cheaper alternatives could handle. 5. Drills into any dimension for detailed breakdown. |
| **Postconditions** | Finance User has a clear picture of AI spend with actionable overspend indicators. |
| **Alternatives** | No evaluations run yet → dashboard shows projected costs from presets. Missing pricing data → flagged with "estimate pending." |

---

### UC-2.2: Model Cost Simulation and Forecasting

| Field | Description |
| --- | --- |
| **Actor** | Finance User, AI/ML Engineer |
| **Goal** | Forecast annual AI infrastructure spend before committing to a model, including hidden costs like tokenizer inefficiency and multilingual overhead |
| **Problems addressed** | P4 (Cost leakage — pre-deployment simulation prevents overspend) |
| **Preconditions** | Workload parameters are defined (token volume, request frequency, languages). |
| **Main flow** | 1. User selects a model or set of models to simulate. 2. Enters workload parameters: estimated monthly token volume (input + output), request frequency, peak/off-peak distribution, languages used. 3. System calculates projected cost including: base API pricing, tokenizer efficiency for each language (up to 450% variance between models), scaling costs at different volumes, and total annual projection. 4. User compares simulations across models side-by-side. 5. Saves the simulation as a budget planning artifact. |
| **Postconditions** | Cost forecast is documented. Finance User can use it for annual budget planning. |
| **Alternatives** | User doesn't know exact volume → system provides scenario modeling (low/medium/high). |

---

### UC-2.3: Set Cost Guardrails

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead |
| **Goal** | Enforce organization-wide budget limits so teams cannot default to expensive models for non-critical workloads |
| **Problems addressed** | P4 (Cost leakage — prevents cost sprawl across teams) |
| **Preconditions** | Organization has multiple teams using the platform. |
| **Main flow** | 1. Platform Lead navigates to policy configuration. 2. Sets cost guardrails: maximum cost-per-1K-tokens for different workload categories (e.g., "internal tools" capped at $0.50/1K tokens, "customer-facing" allowed up to $5/1K tokens), monthly budget caps per team, routing rules (e.g., "Budget-first for non-critical workloads, Performance-first for customer-facing agents"). 3. Saves policies. 4. When AI/ML Engineers run evaluations or create presets, models exceeding guardrails are automatically flagged or filtered out. |
| **Postconditions** | Cost policies are enforced across all teams. Engineers can still see flagged options but must request override approval. |
| **Alternatives** | Engineer requests an exception → Platform Lead receives override request with justification. |

---

### UC-2.4: Configure Drift Monitoring and Alerts

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead |
| **Goal** | Set up automated monitoring so the organization is alerted when the AI landscape changes in ways that affect active deployments |
| **Problems addressed** | P2 (Re-evaluation burden — drift triggers re-evaluation automatically, not manually) |
| **Preconditions** | Organization has active presets and model selections. |
| **Main flow** | 1. Platform Lead navigates to drift monitoring configuration. 2. Configures alert types: **Economic drift** — new cheaper model launches that meets existing requirements. **Pricing drift** — existing provider changes token pricing. **Capability drift** — model benchmark scores change after provider update. **Deprecation drift** — model or API version is deprecated. **Terms drift** — provider changes terms of service, data retention, or compliance certifications. 3. Sets thresholds (e.g., alert if a 20%+ cheaper alternative appears). 4. Configures notification channels: in-app, email, Slack, webhook. 5. Assigns escalation paths (e.g., economic drift → Finance User; capability drift → AI/ML Engineer). |
| **Postconditions** | Drift monitoring is active. Alerts fire automatically when thresholds are breached. |
| **Alternatives** | No active presets → system warns that monitoring requires presets to compare against. |

---

### UC-2.5: Receive and Act on Drift Alert

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer, Finance User, Platform Lead |
| **Goal** | Respond to a proactive alert that a better or cheaper option is available, or that a current selection has changed |
| **Problems addressed** | P2 (Re-evaluation burden — system identifies when re-evaluation is needed), P4 (Cost leakage — economic drift surfaces savings opportunities) |
| **Preconditions** | Drift monitoring is configured. A drift event has been detected. |
| **Main flow** | 1. User receives a drift alert (e.g., "Llama-3-70B now meets your 'Customer Support Chatbot' preset requirements at 60% lower cost than your current selection GPT-4"). 2. Opens the alert detail: current model vs. new alternative, comparison across all dimensions, projected cost savings, and compliance status of the alternative. 3. Decides to: **Acknowledge** (noted, no action), **Re-evaluate** (triggers a new evaluation with golden dataset against the alternative), or **Switch** (initiates migration workflow). 4. Decision is logged to the audit trail. |
| **Postconditions** | Alert is resolved. Action taken is recorded. If re-evaluation is triggered, results feed back into decision history. |
| **Alternatives** | Alert is irrelevant (false positive) → user dismisses with reason; system learns from feedback. Multiple alerts fire simultaneously → aggregated into a digest. |

---

### UC-2.6: Export Financial Reports

| Field | Description |
| --- | --- |
| **Actor** | Finance User |
| **Goal** | Generate CFO-ready cost reports for budget planning, procurement justification, and cost-reduction documentation |
| **Problems addressed** | P4 (Cost leakage — demonstrates quantifiable savings for budget justification) |
| **Preconditions** | TCO data and evaluations exist. |
| **Main flow** | 1. Finance User selects a reporting period and scope (org-wide, by team, by project). 2. System generates a report: total spend (actual vs. projected), cost optimization actions taken and savings achieved, current model selections with cost breakdowns, recommendations for further savings, and year-over-year trend. 3. User exports as PDF, CSV, or scheduled email delivery. |
| **Postconditions** | Report is exported. Saved to the org's report archive. |
| **Alternatives** | Insufficient data for the period → report generated with available data and gaps flagged. |

---

### UC-2.7: Manage Presets with Multi-Workload Support

| Field | Description |
| --- | --- |
| **Actor** | AI/ML Engineer, Platform Lead |
| **Goal** | Create and manage presets that represent multiple concurrent workloads, enabling portfolio-level optimization |
| **Problems addressed** | P1 (Decision complexity — managing multiple initiatives simultaneously), P4 (Cost leakage — optimizing across the portfolio, not per-project) |
| **Preconditions** | Multiple presets exist across teams. |
| **Main flow** | 1. Platform Lead views all active presets across the organization. 2. Identifies overlapping requirements (e.g., three teams all need a "general-purpose chat model with HIPAA compliance"). 3. Creates a consolidated preset or links related presets. 4. System recommends portfolio-level optimizations (e.g., "consolidating these three teams onto a single provider could reduce total cost by 30% due to volume pricing"). |
| **Postconditions** | Presets are organized at the portfolio level. Cross-team optimization opportunities are surfaced. |
| **Alternatives** | Teams have conflicting requirements → system flags conflicts and suggests compromise options. |

---

# Tier 3: Enterprise Governance Plan

**Problems solved:** P3 (Compliance and governance risk) and P5 (Fragmented tooling and tribal knowledge)

**Why users will pay:** Compliance is not optional in enterprise. HIPAA, GDPR, SOC2, EU AI Act — this is where legal blocks deals, security teams delay launches, and procurement stalls vendor onboarding. Budget comes from **risk mitigation** (not engineering discretionary spend), and fines can reach **7% of global annual turnover**. This tier justifies six-figure deals because it is the "board-level justification" feature set.

**Primary personas:** Engineering Leader (audit reports), Platform Lead (compliance policies), Org Admin (RBAC, SSO)

**Revenue:** Highest ACV. Buyer = CTO + Security + Procurement.

> "This is your 'board-level justification' feature." — ChatGPT research

**Prerequisite:** All Tier 1 and Tier 2 use cases are available.

---

### UC-3.1: Configure Compliance Policies

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead |
| **Goal** | Set organization-wide compliance requirements so non-compliant models are automatically filtered before any team runs an evaluation |
| **Problems addressed** | P3 (Compliance risk — eliminates 60-80% of non-compliant options automatically) |
| **Preconditions** | Organization has defined its regulatory requirements. |
| **Main flow** | 1. Platform Lead navigates to compliance configuration. 2. Selects applicable regulatory frameworks: HIPAA, GDPR, SOC2, EU AI Act, NIST AI RMF, and/or custom requirements. 3. Sets data residency requirements (e.g., "data must be processed in EU only"). 4. Defines provider restrictions (e.g., "no providers that use customer data for training"). 5. Saves the compliance policy. 6. All subsequent evaluations, presets, and recommendations across the organization automatically exclude non-compliant options. |
| **Postconditions** | Compliance policy is enforced organization-wide. Engineers only see compliant options unless they explicitly request an exception. |
| **Alternatives** | No models pass all compliance filters → system shows nearest matches with specific gaps highlighted. Policy conflicts with existing presets → system flags affected presets for review. |

---

### UC-3.2: View Compliance Dashboard

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead, Engineering Leader |
| **Goal** | Monitor the compliance posture of all active AI deployments across the organization to prevent compliance leakage |
| **Problems addressed** | P3 (Compliance risk — catches compliance leakage before it becomes a regulatory issue) |
| **Preconditions** | Compliance policies are configured. Teams have active model selections. |
| **Main flow** | 1. User opens the compliance dashboard. 2. Views org-wide compliance status: all active model selections mapped to applicable regulations, compliance score per team/project, data residency map showing where data is processed, and flagged items (e.g., model's compliance certification expired, provider updated terms). 3. Drills into any flagged item to see the specific compliance gap. 4. Initiates remediation (re-evaluate, notify team, escalate). |
| **Postconditions** | User has a real-time view of compliance posture. Flagged items are tracked to resolution. |
| **Alternatives** | Provider changes terms of service → system detects via drift monitoring and flags on compliance dashboard. |

---

### UC-3.3: Generate Audit-Ready Reports

| Field | Description |
| --- | --- |
| **Actor** | Engineering Leader, Platform Lead |
| **Goal** | Generate exportable reports that document AI infrastructure decisions for board presentations, regulatory filings, and auditor review |
| **Problems addressed** | P5 (Fragmented tooling — replaces ad-hoc meeting notes with immutable audit trail), P3 (Compliance risk — provides SOC2-evidence-ready documentation) |
| **Preconditions** | Decisions have been made and logged. Compliance policies are configured. |
| **Main flow** | 1. Engineering Leader selects the scope (org-wide, team, project, or specific decision). 2. Chooses report type: **Decision Audit Report** — chronological log of all decisions, who made them, what data was used, and the rationale. **Compliance Conformity Report** — all active deployments mapped to regulatory frameworks with compliance status. **Cost Impact Report** — decisions and their financial impact over time. 3. System generates the report with immutable decision records. 4. User exports as PDF (board-ready) or structured data (auditor-ready). |
| **Postconditions** | Report is exported. Audit trail is preserved. All data in the report is traceable to source. |
| **Alternatives** | Auditor requests a specific time range → user generates a scoped report. Report contains a flagged non-compliance item → prominently displayed with remediation status. |

---

### UC-3.4: Review Governance Audit Trail

| Field | Description |
| --- | --- |
| **Actor** | Engineering Leader, Platform Lead, Org Admin |
| **Goal** | Answer "Who approved this model? What data did it see? Why was this decision made?" for any AI infrastructure decision |
| **Problems addressed** | P5 (Fragmented tooling — immutable audit trail replaces tribal knowledge), P3 (Compliance risk — missing audit trails halt deployments) |
| **Preconditions** | Decisions and configuration changes have been made in the platform. |
| **Main flow** | 1. User opens the governance audit trail. 2. Browses an immutable, chronological log of all actions: model selections and approvals, preset creations and modifications, compliance policy changes, golden dataset uploads and versions, drift alert responses, user role changes and access modifications. 3. Each entry includes: timestamp, actor (who), action (what), context (why — linked to evaluation reports and recommendations), and before/after state (for changes). 4. Searches and filters by date, user, action type, team, or project. |
| **Postconditions** | Complete audit trail is accessible. No entries can be modified or deleted. |
| **Alternatives** | Export the audit trail for external compliance systems. Filter to show only compliance-related actions for regulatory review. |

---

### UC-3.5: Configure Data Residency Filtering

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead |
| **Goal** | Ensure all AI model interactions respect geographic data processing requirements (GDPR, regional privacy mandates) |
| **Problems addressed** | P3 (Compliance risk — data residency is a hard constraint for regulated industries) |
| **Preconditions** | Organization has identified data residency requirements. |
| **Main flow** | 1. Platform Lead opens data residency configuration. 2. Sets allowed processing regions (e.g., "EU only," "US + EU," "no China"). 3. System maps each model/provider against their data processing locations. 4. Non-compliant options are automatically excluded from all evaluations and recommendations. 5. Platform Lead views a geographic dashboard showing where each provider processes data. |
| **Postconditions** | Data residency requirements are enforced. Only geographically compliant options are shown to teams. |
| **Alternatives** | Provider doesn't disclose data residency → flagged as "unknown — manual review required." Provider changes data processing location → drift alert fires. |

---

### UC-3.6: Configure SSO/SAML Integration

| Field | Description |
| --- | --- |
| **Actor** | Org Admin |
| **Goal** | Integrate WiseStackAI with the organization's identity provider so users authenticate via corporate SSO |
| **Problems addressed** | P5 (Fragmented tooling — enterprise-grade access management) |
| **Preconditions** | Organization is on the Enterprise tier. IdP is configured (Okta, Azure AD, etc.). |
| **Main flow** | 1. Org Admin navigates to SSO configuration. 2. Selects the IdP type (SAML 2.0, OIDC). 3. Enters IdP metadata (Entity ID, SSO URL, certificate). 4. Maps IdP groups to WiseStackAI roles (e.g., "engineering" group → Engineer role). 5. Tests the integration with a sample login. 6. Enables SSO for the organization. |
| **Postconditions** | All users authenticate via corporate SSO. Role assignment is automated via group mapping. |
| **Alternatives** | SSO test fails → system shows diagnostic errors. Org Admin can require SSO (disable password login) or allow both. |

---

### UC-3.7: Configure Role-Based Access Control

| Field | Description |
| --- | --- |
| **Actor** | Org Admin, Platform Lead |
| **Goal** | Define granular access controls so each user only sees and does what their role permits |
| **Problems addressed** | P3 (Compliance risk — only authorized personnel can approve high-risk deployments), P5 (Fragmented tooling — centralized access management) |
| **Preconditions** | Organization has users and teams. |
| **Main flow** | 1. Org Admin defines custom roles beyond defaults, if needed (e.g., "Compliance Reviewer" — can view compliance dashboards and audit trails, cannot run evaluations). 2. Assigns roles to users or maps roles to SSO groups. 3. Platform Lead sets approval workflows (e.g., "any model selection costing >$X/month requires Engineering Leader approval"). 4. System enforces permissions: Engineers cannot modify compliance policies, Finance Users cannot run evaluations, Viewers have read-only access. |
| **Postconditions** | Access control is enforced. All permission changes are logged in the audit trail. |
| **Alternatives** | User attempts an action outside their role → action blocked with explanation and option to request access from Org Admin. |

---

### UC-3.8: Configure Integration Channels

| Field | Description |
| --- | --- |
| **Actor** | Platform Lead, Org Admin |
| **Goal** | Connect WiseStackAI to the organization's existing tools so alerts, reports, and events flow into established workflows |
| **Problems addressed** | P5 (Fragmented tooling — integrates with existing stack rather than replacing it) |
| **Preconditions** | Organization is on Platform or Enterprise tier. |
| **Main flow** | 1. Platform Lead navigates to integration settings. 2. Configures available integrations: **Slack** — drift alerts and digest notifications to channels. **Jira** — create tickets from drift alerts or compliance flags. **Webhooks** — custom event streaming to any endpoint. **API keys** — programmatic access for CI/CD pipelines. 3. Tests each integration. 4. Assigns which events route to which channel. |
| **Postconditions** | WiseStackAI events flow into the organization's existing tools. |
| **Alternatives** | Integration test fails → system shows diagnostic information. Custom webhook endpoint is unreachable → alerts queued and retried. |

---

# Tier-to-Problem Coverage Matrix

| Use Case | P1: Decision Complexity | P2: Re-evaluation Burden | P3: Compliance Risk | P4: Cost Leakage | P5: Fragmented Tooling |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Tier 1 (MVP)** | | | | | |
| UC-1.2: Browse Model Registry | Primary | — | — | — | Secondary |
| UC-1.3: Create Presets | Primary | — | — | — | Primary |
| UC-1.4: Multi-Dimensional Analysis | Primary | — | — | — | — |
| UC-1.5: Three-Tier Recommendations | Primary | — | — | Secondary | — |
| UC-1.6: Upload Golden Datasets | — | Primary | — | — | — |
| UC-1.7: Run Custom Evaluation | Primary | Primary | — | — | — |
| UC-1.8: Share/Export Results | — | — | — | — | Primary |
| UC-1.9: Decision History | — | — | — | — | Primary |
| **Tier 2 (Platform/FinOps)** | | | | | |
| UC-2.1: TCO Dashboard | — | — | — | Primary | Primary |
| UC-2.2: Cost Simulation | — | — | — | Primary | — |
| UC-2.3: Cost Guardrails | — | — | — | Primary | — |
| UC-2.4: Configure Drift Monitoring | — | Primary | — | Secondary | — |
| UC-2.5: Act on Drift Alert | — | Primary | — | Primary | — |
| UC-2.6: Export Financial Reports | — | — | — | Primary | Primary |
| UC-2.7: Multi-Workload Presets | Primary | — | — | Primary | — |
| **Tier 3 (Enterprise)** | | | | | |
| UC-3.1: Compliance Policies | — | — | Primary | — | — |
| UC-3.2: Compliance Dashboard | — | — | Primary | — | — |
| UC-3.3: Audit-Ready Reports | — | — | Primary | — | Primary |
| UC-3.4: Governance Audit Trail | — | — | Primary | — | Primary |
| UC-3.5: Data Residency Filtering | — | — | Primary | — | — |
| UC-3.6: SSO/SAML | — | — | Secondary | — | Primary |
| UC-3.7: RBAC | — | — | Primary | — | Primary |
| UC-3.8: Integration Channels | — | — | — | — | Primary |

---

## Persona-to-Tier Activity Map

| Persona | Tier 0 | Tier 1 (MVP) | Tier 2 (Platform/FinOps) | Tier 3 (Enterprise) |
| --- | --- | --- | --- | --- |
| **Superadmin** | Primary (UC-0.1–UC-0.5: provision, registry, health, billing, tenant detail management) | — | — | — |
| **Org Admin** | — | UC-1.1, UC-1.10 | — | UC-3.6, UC-3.7, UC-3.8 |
| **AI/ML Engineer** | — | UC-1.2 – UC-1.9 (primary user) | UC-2.5, UC-2.7 | — |
| **Engineering Leader** | — | UC-1.5, UC-1.8, UC-1.9 | UC-2.1 | UC-3.2, UC-3.3, UC-3.4 |
| **Platform Lead** | — | — | UC-2.3, UC-2.4, UC-2.5, UC-2.7 | UC-3.1, UC-3.2, UC-3.4, UC-3.5, UC-3.7, UC-3.8 |
| **Finance User** | — | — | UC-2.1, UC-2.2, UC-2.5, UC-2.6 | — |

---

## Release Strategy Summary

### Tier 1 (MVP) — Build and ship first

**Ship when:** AI/ML Engineers can browse models, create presets, upload golden datasets, run evaluations, and get three-tier recommendations — all in one platform.

**The one thing it must do really well:** Custom evaluation with golden datasets. This is the highest willingness-to-pay feature. If an engineer can upload their production test data and get workload-specific model recommendations in minutes (not days), the product has earned its place.

**Revenue signal:** Users create and repeatedly use golden datasets. Evaluation runs become habitual. Teams share results internally.

---

### Tier 2 (Platform/FinOps) — Build when Tier 1 has adoption

**Ship when:** Platform Leads need cost controls and Finance Users need visibility. Drift alerts make the platform a continuous system.

**The one thing it must do really well:** Surface and eliminate cost leakage. If WiseStackAI can show a Finance User that their org is overspending 3-5x and provide a concrete path to 40-70% reduction, the deal closes itself.

**Revenue signal:** Finance Users log in weekly. Drift alerts drive re-evaluations. Cost guardrails are actively configured.

---

### Tier 3 (Enterprise) — Build when enterprise deals require it

**Ship when:** Prospects say "we need compliance mapping and audit trails before we can sign." This is the procurement gate.

**The one thing it must do really well:** Automated compliance filtering with an immutable audit trail. If the Risk Officer can demonstrate regulatory conformity to an auditor using WiseStackAI reports, the platform justifies six-figure deals.

**Revenue signal:** Compliance policies are configured. Audit reports are exported for regulatory filings. SSO is required.
