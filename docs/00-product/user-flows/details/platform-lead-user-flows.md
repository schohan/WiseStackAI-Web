# Platform Lead User Flows

End-to-end journeys for the **Platform Lead** (Platform / Infra / MLOps Lead). This persona configures governance, compliance, cost guardrails, drift monitoring, data residency, RBAC, and integrations so the rest of the org operates within policy. Organization-wide configuration; does not manage billing (Org Admin).

**Source:** [personas.md](../../personas.md), [use-cases (index)](../../use-cases/README.md), [problem.md](../../problem.md). **Evaluations** run asynchronously through the **Execution Plane**; policies here filter what engineers can **select** before and during runs.

---

## 1. Compliance Policies

### Flow 1.1: Configure Organization-Wide Compliance Policies

**Trigger:** Org has defined regulatory requirements; need to enforce them in the platform.  
**Outcome:** Non-compliant models are automatically excluded from evaluations and recommendations.

```mermaid
flowchart TD
    A[Platform Lead opens Compliance Configuration] --> B[Select regulatory frameworks]
    B --> B1[HIPAA, GDPR, SOC2, EU AI Act, NIST AI RMF, custom]
    B1 --> C[Set data residency e.g. EU only]
    C --> D[Define provider restrictions]
    D --> D1[e.g. no providers using customer data for training]
    D1 --> E[Save compliance policy]
    E --> F[All evaluations and presets auto-exclude non-compliant options]
    F --> G[Engineers only see compliant options unless exception]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open compliance config | Settings → Compliance |
| 2 | Select frameworks | Checkboxes / list |
| 3 | Set data residency | Residency settings |
| 4 | Provider restrictions | Rules form |
| 5 | Save | Save |
| 6 | Verify in registry/preset | Browse as Engineer |

**Alternatives:** No models pass all filters → show nearest matches with gaps. Policy conflicts with existing presets → flag presets for review.

---

### Flow 1.2: Configure Data Residency Filtering

**Trigger:** Geographic data processing requirements (GDPR, regional mandates).  
**Outcome:** Only geographically compliant options are shown; dashboard shows where providers process data.

```mermaid
flowchart TD
    A[Platform Lead opens Data Residency] --> B[Set allowed processing regions]
    B --> B1[EU only, US+EU, exclude China, etc.]
    B1 --> C[System maps models/providers to locations]
    C --> D[Non-compliant options excluded from evals and recommendations]
    D --> E[View geographic dashboard: where each provider processes data]
    E --> F[Provider change of location triggers drift alert]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open data residency | Settings → Compliance → Data residency |
| 2 | Set allowed regions | Region picker / list |
| 3 | Save | Save |
| 4 | Review map/dashboard | Geographic dashboard |
| 5 | Rely on drift for changes | Drift config |

**Alternatives:** Provider does not disclose residency → "unknown — manual review." Provider changes location → drift alert.

---

## 2. Cost Guardrails

### Flow 2.1: Set Cost Guardrails

**Trigger:** Need to prevent cost sprawl; enforce budget by workload type or team.  
**Outcome:** Models exceeding guardrails are flagged or filtered; overrides require approval.

```mermaid
flowchart TD
    A[Platform Lead opens Policy / Guardrails] --> B[Set cost guardrails]
    B --> B1[Max cost per 1K tokens by workload category]
    B --> B2[Monthly budget caps per team]
    B --> B3[Routing rules e.g. Budget-first non-critical, Performance-first customer-facing]
    B1 --> C[Save policies]
    B2 --> C
    B3 --> C
    C --> D[Engineers see guardrails when creating presets / running evals]
    D --> E[Models over guardrail flagged or filtered]
    E --> F[Override requires Platform Lead approval with justification]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open policy config | Settings → Policies / Cost guardrails |
| 2 | Set per-category caps and team caps | Form |
| 3 | Set routing rules | Rules config |
| 4 | Save | Save |
| 5 | Handle override requests | Notifications / Override queue |

**Alternatives:** Engineer requests exception → Platform Lead gets request with justification; approve or deny.

---

## 3. Drift Monitoring and Alerts

### Flow 3.1: Configure Drift Monitoring and Alerts

**Trigger:** Org has active presets and selections; need proactive alerts.  
**Outcome:** Alerts fire when thresholds are breached; right people get notified.

```mermaid
flowchart TD
    A[Platform Lead opens Drift Monitoring] --> B[Configure alert types]
    B --> B1[Economic: cheaper model meets requirements]
    B --> B2[Pricing: provider changes token pricing]
    B --> B3[Capability: benchmark scores change]
    B --> B4[Deprecation: model/API deprecated]
    B --> B5[Terms: ToS, data retention, compliance change]
    B1 --> C[Set thresholds e.g. alert if 20%+ cheaper alternative]
    B2 --> C
    B3 --> C
    B4 --> C
    B5 --> C
    C --> D[Configure channels: in-app, email, Slack, webhook]
    D --> E[Set escalation: economic → Finance; capability → Engineer]
    E --> F[Save; monitoring active]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open drift config | Settings → Drift monitoring |
| 2 | Enable alert types | Toggles / checkboxes |
| 3 | Set thresholds | Threshold form |
| 4 | Add channels | Integrations / Notifications |
| 5 | Set escalation paths | Escalation rules |
| 6 | Save | Save |

**Alternatives:** No active presets → warn that monitoring needs presets to compare against.

---

### Flow 3.2: Receive and Act on Drift Alert

**Trigger:** Drift event detected.  
**Outcome:** Alert triaged; acknowledge, re-evaluate, or switch; action logged.

```mermaid
flowchart TD
    A[Platform Lead receives drift alert] --> B[Open alert detail]
    B --> C[Review: current vs alternative, comparison, impact]
    C --> D{Action?}
    D -->|Acknowledge| E[Noted; no action; logged]
    D -->|Re-evaluate| F[Assign to Engineer or trigger re-eval]
    D -->|Switch| G[Initiate migration workflow]
    E --> H[Alert resolved]
    F --> I[Results in decision history]
    G --> I
    I --> H
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open alert | Notifications / Drift |
| 2 | Review detail | Alert detail |
| 3 | Acknowledge, assign, or trigger action | Actions |
| 4 | If assign: notify Engineer/Finance | Assign |
| 5 | Resolved and logged | Audit trail |

---

## 4. Compliance Dashboard and Audit

### Flow 4.1: View Compliance Dashboard

**Trigger:** Monitor compliance posture across deployments.  
**Outcome:** Real-time view of compliance; flagged items tracked to resolution.

```mermaid
flowchart TD
    A[Platform Lead opens Compliance Dashboard] --> B[View org-wide compliance status]
    B --> B1[Active model selections vs regulations]
    B --> B2[Compliance score per team/project]
    B --> B3[Data residency map]
    B --> B4[Flagged: expired cert, terms change]
    B1 --> C[Drill into any flagged item]
    B2 --> C
    B3 --> C
    B4 --> C
    C --> D[See specific compliance gap]
    D --> E[Remediate: re-evaluate, notify team, escalate]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open compliance dashboard | Compliance → Dashboard |
| 2 | Review status and flags | Widgets / table |
| 3 | Open flagged item | Row / link |
| 4 | Start remediation | Actions / assign |
| 5 | Track to resolution | Status / audit |

**Alternatives:** Provider terms change → drift detects and flags on dashboard.

---

### Flow 4.2: Review Governance Audit Trail

**Trigger:** Need "who approved what, what data, why?"  
**Outcome:** Immutable log answers governance questions; exportable for compliance.

```mermaid
flowchart TD
    A[Platform Lead opens Governance Audit Trail] --> B[Browse immutable chronological log]
    B --> B1[Model selections, approvals, preset/dataset changes]
    B --> B2[Compliance and policy changes, role changes]
    B1 --> C[Filter by date, user, action type, team]
    B2 --> C
    C --> D[Open entry: timestamp, actor, action, context, before/after]
    D --> E[Export for external compliance if needed]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open audit trail | Governance → Audit trail |
| 2 | Filter and search | Filters |
| 3 | Open entry | Row |
| 4 | Export subset | Export (e.g. compliance-only) |

---

### Flow 4.3: Generate Audit-Ready Reports

**Trigger:** Board, regulator, or auditor needs documentation.  
**Outcome:** Exportable report with immutable decision records.

```mermaid
flowchart TD
    A[Platform Lead opens Report Export] --> B[Select scope: org, team, project]
    B --> C[Select type: Decision Audit, Compliance Conformity, Cost Impact]
    C --> D[Generate report]
    D --> E[Review preview]
    E --> F[Export PDF or structured data]
    F --> G[Report traceable to source; saved to archive]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open report generation | Reports → Generate |
| 2 | Scope and type | Form |
| 3 | Generate and export | Preview → Export |
| 4 | Save to archive | Optional |

---

## 5. Multi-Workload Presets (Tier 2)

### Flow 5.1: Manage Presets with Multi-Workload Support

**Trigger:** Multiple teams/presets; need portfolio-level view and optimization.  
**Outcome:** Overlapping requirements visible; portfolio-level recommendations (e.g. consolidate for volume pricing).

```mermaid
flowchart TD
    A[Platform Lead opens Presets overview] --> B[View all active presets across org]
    B --> C[Identify overlapping requirements]
    C --> D[Create consolidated preset or link related presets]
    D --> E[System recommends portfolio-level optimizations]
    E --> E1[e.g. consolidate 3 teams to one provider → 30% cost reduction]
    E1 --> F[Presets organized at portfolio level]
    F --> G[Cross-team optimization opportunities surfaced]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open presets (org view) | Presets → Org view |
| 2 | Review overlap | Table / matrix |
| 3 | Consolidate or link | Actions |
| 4 | View portfolio recommendations | Recommendations panel |
| 5 | Share with teams | Share / communicate |

**Alternatives:** Conflicting requirements → system flags conflicts and suggests compromises.

---

## 6. Role-Based Access and Approval Workflows

### Flow 6.1: Configure Approval Workflows (with Org Admin)

**Trigger:** High-stakes decisions (e.g. high cost) must require Leader approval.  
**Outcome:** Workflows enforced; over-threshold selections route to approver.

```mermaid
flowchart TD
    A[Platform Lead opens RBAC / Workflows] --> B[Define approval rules]
    B --> B1[e.g. model selection > $X/month → Engineering Leader approval]
    B1 --> C[Set thresholds and approvers]
    C --> D[Save]
    D --> E[Engineer selects model over threshold]
    E --> F[System blocks until approval requested]
    F --> G[Leader approves or overrides; logged]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open workflows | Settings → RBAC / Approval workflows |
| 2 | Add rule (condition + approver) | Form |
| 3 | Save | Save |
| 4 | Engineers hit workflow in UI | Evaluation / Recommendation |
| 5 | Leader sees approval queue | Approvals |

**Note:** Role definitions and user assignment are with Org Admin; see [org-admin-user-flows.md](./org-admin-user-flows.md). Platform Lead configures the approval rules.

---

## 7. Integration Channels

### Flow 7.1: Configure Integration Channels

**Trigger:** Alerts and events must flow to Slack, Jira, webhooks.  
**Outcome:** Events route to the right channels; integrations tested.

```mermaid
flowchart TD
    A[Platform Lead opens Integrations] --> B[Select integration type]
    B --> B1[Slack: drift alerts, digests]
    B --> B2[Jira: create tickets from alerts]
    B --> B3[Webhooks: custom endpoint]
    B --> B4[API keys: CI/CD]
    B1 --> C[Enter credentials / URLs]
    B2 --> C
    B3 --> C
    B4 --> C
    C --> D[Test each integration]
    D --> E[Assign events to channel]
    E --> F[Save; events flow to channel]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open integrations | Settings → Integrations |
| 2 | Add Slack / Jira / Webhook / API | Add |
| 3 | Configure and test | Form + Test |
| 4 | Map events to channel | Event routing |
| 5 | Save | Save |

**Alternatives:** Test fails → show diagnostics. Webhook unreachable → queue and retry.

---

## Summary: Platform Lead Flows by Area

| Area | Flows |
|------|--------|
| **Compliance** | 1.1 Configure compliance policies, 1.2 Configure data residency |
| **Cost** | 2.1 Set cost guardrails |
| **Drift** | 3.1 Configure drift monitoring and alerts, 3.2 Receive and act on drift alert |
| **Compliance dashboard & audit** | 4.1 View compliance dashboard, 4.2 Review governance audit trail, 4.3 Generate audit-ready reports |
| **Multi-workload** | 5.1 Manage presets with multi-workload support |
| **RBAC** | 6.1 Configure approval workflows (with Org Admin) |
| **Integrations** | 7.1 Configure integration channels |

Platform Lead does not manage billing or subscription (Org Admin); they set the policies and guardrails that Engineers and Finance operate within.
