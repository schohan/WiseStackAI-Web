# Tier 2: Platform / FinOps Plan

> **Excerpt for bounded context.** Canonical source: [../use-cases.md](../use-cases.md). When you change a use case, edit the canonical file; refresh this excerpt only when this tier's structure changes.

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
