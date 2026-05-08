# Engineering Leader User Flows

End-to-end journeys for the **Engineering Leader** (CTO, VP of Engineering, Head of AI/ML). This persona uses WiseStackAI for strategic decision support: dashboards, approving recommendations, exporting audit-ready reports, and monitoring drift. Read-heavy, org-wide visibility; no hands-on presets or evaluations.

**Source:** [personas.md](../../personas.md), [use-cases (index)](../../use-cases/README.md), [problem.md](../../problem.md).

---

## 1. Executive Dashboard and Overview

### Flow 1.1: Review the Executive Dashboard

**Trigger:** Regular review or need to understand org-wide AI health.  
**Outcome:** Leader has a clear view of active initiatives, model choices, cost trends, and compliance in minutes.

```mermaid
flowchart TD
    A[Engineering Leader logs in] --> B[Open Executive Dashboard]
    B --> C[View summary of all active AI initiatives]
    C --> C1[Current model selections by team/project]
    C --> C2[Cost trends over time]
    C --> C3[Compliance status across deployments]
    C1 --> D[Drill into any team or project]
    C2 --> D
    C3 --> D
    D --> E[View detail: presets, evaluations, recommendations]
    E --> F[Identify risks or opportunities]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Log in | Login |
| 2 | Open Executive Dashboard | Dashboard / Home |
| 3 | Review initiatives, cost, compliance | Widgets / tables |
| 4 | Drill into team or project | Links / filters |
| 5 | Review detail | Detail views |

---

### Flow 1.2: Monitor Cost and Compliance at a Glance

**Trigger:** Board prep or monthly review.  
**Outcome:** Leader sees spend and compliance posture without running reports.

```mermaid
flowchart TD
    A[Leader opens dashboard] --> B[View cost summary widget]
    B --> C[View compliance status widget]
    C --> D[See flagged items if any]
    D --> E{Action needed?}
    E -->|Yes| F[Drill to TCO or Compliance dashboard]
    E -->|No| G[Continue monitoring]
    F --> H[Review detail and delegate or act]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open dashboard | Executive Dashboard |
| 2 | Review cost and compliance widgets | Summary section |
| 3 | Click flagged items | Links to TCO / Compliance |
| 4 | Delegate or act | Assign / approve / export |

---

## 2. Recommendations and Approvals

### Flow 2.1: Review and Approve Three-Tier Recommendations

**Trigger:** Team has run evaluation and requested approval for a model choice.  
**Outcome:** Leader approves or overrides with rationale; decision is logged.

```mermaid
flowchart TD
    A[Leader receives notification of pending recommendation] --> B[Open recommendation detail]
    B --> C[View three options: Performance, Budget, Balanced]
    C --> C1[Model/provider, cost, performance, compliance, rationale]
    C1 --> D{Decision?}
    D -->|Approve| E[Select option and approve]
    D -->|Override| F[Choose different option; enter reason]
    D -->|Request change| G[Request re-evaluation with feedback]
    E --> H[Decision logged to audit trail]
    F --> H
    G --> I[Engineer receives request; re-runs or adjusts]
    H --> J[Team notified; selection is active]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open notification or Decision queue | Notifications / Approvals |
| 2 | Open recommendation | Recommendation detail |
| 3 | Compare Performance / Budget / Balanced | Comparison view |
| 4 | Approve, override, or request change | Actions |
| 5 | Enter override reason if needed | Modal |
| 6 | Decision saved and team notified | Audit + notification |

**Alternatives:** Only one model qualifies → single recommendation with explanation. Override reason is always logged.

---

### Flow 2.2: Override a Recommendation with Documented Reason

**Trigger:** Leader disagrees with recommended option.  
**Outcome:** Override is recorded with reason; audit trail remains clear.

```mermaid
flowchart TD
    A[Leader opens recommendation] --> B[Select Override]
    B --> C[Choose different model/option]
    C --> D[Enter mandatory reason for override]
    D --> E[Submit]
    E --> F[Override logged with timestamp and rationale]
    F --> G[Team sees updated selection and reason]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open recommendation | Approvals / Recommendation |
| 2 | Override | Override button |
| 3 | Select alternative and reason | Form |
| 4 | Submit | Confirm |
| 5 | Logged and visible | Audit trail + team view |

---

## 3. Decision History and Audit

### Flow 3.1: View Decision History

**Trigger:** Need to see what was chosen, by whom, and why.  
**Outcome:** Full audit trail of decisions; new joiners can onboard from history.

```mermaid
flowchart TD
    A[Leader opens Decision History] --> B[Browse chronological log]
    B --> B1[Model/provider selected, preset used, dataset, who decided]
    B --> B2[Three-tier options and final rationale]
    B1 --> C[Search by date, project, model, or person]
    B2 --> C
    C --> D[Open any decision for full report]
    D --> E[View linked evaluation report]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Decision History | Reports / Decision History |
| 2 | Filter and search | Filters / search |
| 3 | Click decision | Row / card |
| 4 | View full report | Evaluation report link |

**Alternatives:** No decisions yet → prompt to run first evaluation.

---

### Flow 3.2: Generate Audit-Ready Reports

**Trigger:** Board, regulator, or auditor needs documented decisions.  
**Outcome:** Exportable report with immutable decision records.

```mermaid
flowchart TD
    A[Leader opens Report Export] --> B[Select scope: org, team, project, or decision]
    B --> C[Select report type]
    C --> C1[Decision Audit: who, what, when, rationale]
    C --> C2[Compliance Conformity: deployments vs regulations]
    C --> C3[Cost Impact: decisions and financial impact]
    C1 --> D[Generate report]
    C2 --> D
    C3 --> D
    D --> E[Review preview]
    E --> F[Export PDF or structured data]
    F --> G[Report saved to org archive; traceable to source]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open report generation | Reports → Generate report |
| 2 | Set scope and type | Form |
| 3 | Generate and preview | Preview |
| 4 | Export PDF or data | Export |
| 5 | Save to archive | Optional save |

**Alternatives:** Specific time range for auditor → scope filter. Non-compliance in scope → highlighted in report.

---

### Flow 3.3: Review Governance Audit Trail

**Trigger:** “Who approved this? What data did it use? Why?”  
**Outcome:** Leader can answer governance questions from immutable log.

```mermaid
flowchart TD
    A[Leader opens Governance Audit Trail] --> B[Browse immutable chronological log]
    B --> B1[Model selections and approvals]
    B --> B2[Preset/dataset changes, policy changes]
    B --> B3[User/role changes]
    B1 --> C[Filter by date, user, action type, team]
    B2 --> C
    B3 --> C
    C --> D[Open entry: timestamp, actor, action, context, before/after]
    D --> E[Export for external compliance if needed]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open audit trail | Governance → Audit trail |
| 2 | Filter and search | Filters |
| 3 | Open entry | Row click |
| 4 | Export subset if needed | Export |

---

## 4. Drift Alerts

### Flow 4.1: Receive and Triage Drift Alerts

**Trigger:** Platform detects landscape change affecting deployments.  
**Outcome:** Leader is informed and can triage or delegate.

```mermaid
flowchart TD
    A[Leader receives drift alert] --> B[Open alert: email or in-app]
    B --> C[Read summary: what changed, impact]
    C --> D{Action?}
    D -->|Acknowledge| E[Mark acknowledged; no action]
    D -->|Delegate| F[Assign to Platform Lead or Engineer]
    D -->|Review| G[Open full comparison and decide]
    E --> H[Alert resolved; logged]
    F --> H
    G --> I[Re-evaluate or switch; see Engineer flows]
    I --> H
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Receive alert | Email / Notifications |
| 2 | Open alert detail | Alert center / link |
| 3 | Acknowledge, delegate, or review | Actions |
| 4 | Assign if delegating | Assign to user/role |
| 5 | Logged | Audit trail |

---

### Flow 4.2: Review Drift Digest

**Trigger:** Regular digest of drift events.  
**Outcome:** Leader stays informed without handling each alert.

```mermaid
flowchart TD
    A[Leader receives drift digest] --> B[Open digest: multiple alerts summarized]
    B --> C[Scan high-impact items]
    C --> D[Click through to any alert for detail]
    D --> E[Acknowledge or delegate as needed]
    E --> F[Remaining alerts stay in queue]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open digest | Email / Notifications |
| 2 | Scan summary | Digest view |
| 3 | Open specific alert | Link |
| 4 | Act or delegate | Same as 4.1 |

---

## 5. Team Context (Read-Only)

### Flow 5.1: View Team-Level Activity and Decisions

**Trigger:** Review how a specific team is using the platform.  
**Outcome:** Leader sees team’s presets, evaluations, and decisions (read-only).

```mermaid
flowchart TD
    A[Leader opens dashboard or Teams] --> B[Select team]
    B --> C[View team activity summary]
    C --> C1[Recent evaluations, presets, decisions]
    C1 --> D[Open any evaluation or decision]
    D --> E[Read full report; no edit]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Teams or Dashboard | Nav → Teams / Dashboard |
| 2 | Select team | Team list / filter |
| 3 | View activity and open reports | Team detail / links |

**Note:** Creating teams and inviting members are Org Admin (and team) flows; see [org-admin-user-flows.md](./org-admin-user-flows.md). The Leader only views team context.

---

## Summary: Engineering Leader Flows by Area

| Area | Flows |
|------|--------|
| **Dashboard** | 1.1 Review Executive Dashboard, 1.2 Monitor cost and compliance at a glance |
| **Recommendations** | 2.1 Review and approve three-tier recommendations, 2.2 Override with documented reason |
| **Decision history & audit** | 3.1 View Decision History, 3.2 Generate audit-ready reports, 3.3 Review Governance Audit Trail |
| **Drift** | 4.1 Receive and triage drift alerts, 4.2 Review drift digest |
| **Team context** | 5.1 View team-level activity and decisions (read-only) |

Engineering Leaders do not create presets, run evaluations, or change compliance policies; they consume dashboards, approve or override recommendations, and export reports for governance and board use.
