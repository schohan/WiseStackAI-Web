# Finance User User Flows

End-to-end journeys for the **Finance User** (FinOps Lead, Finance Director, VP Procurement, IT Financial Analyst). This persona uses WiseStackAI for cost visibility, forecasting, spend optimization, and export of financial reports. Read-only for cost/billing; does not run evaluations or set compliance policies.

**Source:** [personas.md](../../personas.md), [use-cases (index)](../../use-cases/README.md), [problem.md](../../problem.md).

---

## 1. TCO Dashboard

### Flow 1.1: View TCO Dashboard

**Trigger:** Need to understand total cost of ownership across AI initiatives.  
**Outcome:** Single view of spend by team, project, provider, model; overspend indicators.

```mermaid
flowchart TD
    A[Finance User logs in] --> B[Open TCO Dashboard]
    B --> C[View aggregate spend breakdown]
    C --> C1[By team, project, provider, model, time period]
    C --> C2[Cost components: API pricing, token volume, tokenizer variance]
    C --> C3[Projected monthly/annual cost]
    C1 --> D[Identify overspend highlights]
    C2 --> D
    C3 --> D
    D --> E[Drill into any dimension for detail]
    E --> F[Actionable overspend indicators]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Log in | Login |
| 2 | Open TCO Dashboard | Dashboard → TCO / Cost |
| 3 | Review breakdown and components | Widgets / tables |
| 4 | Use filters: team, project, period | Filters |
| 5 | Drill into row or dimension | Detail view |
| 6 | Note overspend areas | Highlights / recommendations |

**Alternatives:** No evaluations yet → dashboard shows projected costs from presets. Missing pricing → "estimate pending" flag.

---

### Flow 1.2: Analyze Cost by Team and Project

**Trigger:** Allocate or chargeback; find high-spend areas.  
**Outcome:** Clear view of who spends what; support budget or chargeback decisions.

```mermaid
flowchart TD
    A[Finance User opens TCO Dashboard] --> B[Filter by team or project]
    B --> C[View spend per team/project]
    C --> D[Compare to budget or quota if set]
    D --> E[Export or screenshot for stakeholder]
    E --> F[Use for allocation or cost reduction discussion]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open TCO | TCO Dashboard |
| 2 | Filter by team/project | Filters |
| 3 | Compare to budget | If budget caps exist |
| 4 | Export or share | Export / Share |
| 5 | Use in planning | External process |

---

## 2. Cost Simulation and Forecasting

### Flow 2.1: Model Cost Simulation and Forecasting

**Trigger:** Plan annual budget or compare models before commitment.  
**Outcome:** Projected cost with scenario modeling; documented for planning.

```mermaid
flowchart TD
    A[Finance User opens Cost Simulation] --> B[Select model or set of models]
    B --> C[Enter workload parameters]
    C --> C1[Monthly token volume, request frequency]
    C --> C2[Peak/off-peak, languages]
    C1 --> D[System calculates projected cost]
    C2 --> D
    D --> D1[Base API pricing, tokenizer efficiency, scaling]
    D --> D2[Total annual projection]
    D1 --> E[Compare simulations side-by-side]
    D2 --> E
    E --> F[Save simulation as budget planning artifact]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open cost simulation | Cost → Simulation / Forecasting |
| 2 | Select models | Model picker |
| 3 | Enter volume, frequency, languages | Form |
| 4 | Run simulation | Calculate |
| 5 | Compare scenarios | Comparison view |
| 6 | Save for planning | Save / Export |

**Alternatives:** Unknown volume → use scenario modeling (low/medium/high).

---

### Flow 2.2: Scenario Modeling (Low / Medium / High)

**Trigger:** Uncertain future volume; need range for budget.  
**Outcome:** Low/medium/high cost scenarios for stakeholder discussion.

```mermaid
flowchart TD
    A[Finance User opens Simulation] --> B[Select scenario mode]
    B --> C[Enter low / medium / high volume assumptions]
    C --> D[System generates three projections]
    D --> E[View side-by-side]
    E --> F[Export or present for budget review]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open simulation | Cost → Simulation |
| 2 | Choose scenario mode | Toggle / option |
| 3 | Enter assumptions | Form |
| 4 | Generate and compare | Results |
| 5 | Export | Export |

---

## 3. Three-Tier Recommendations (Budget View)

### Flow 3.1: Review Three-Tier Recommendations (Budget Option)

**Trigger:** Want to see cost-optimized option alongside Performance and Balanced.  
**Outcome:** Budget option and trade-offs visible for cost discussions.

```mermaid
flowchart TD
    A[Finance User opens Recommendations or report] --> B[View three options]
    B --> B1[Performance: max capability]
    B --> B2[Budget: cost-optimized, meets minimums]
    B --> B3[Balanced: best value]
    B1 --> C[Focus on Budget option: cost, savings vs current]
    B2 --> C
    B3 --> C
    C --> D[Use in cost review or approval discussion]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open shared report or Recommendations | Reports / Shared recommendations |
| 2 | View Performance / Budget / Balanced | Comparison |
| 3 | Review Budget option and rationale | Detail |
| 4 | Use in planning or approval | Export / meeting |

**Note:** Finance User consumes recommendations shared by Engineers or Leaders; they do not create presets or run evaluations.

---

## 4. Economic Drift Alerts

### Flow 4.1: Receive and Act on Economic Drift Alert

**Trigger:** New cheaper model meets org requirements; alert fired.  
**Outcome:** Finance User sees savings opportunity; can acknowledge or drive re-evaluation.

```mermaid
flowchart TD
    A[Finance User receives economic drift alert] --> B[Open alert]
    B --> C[View: current model vs cheaper alternative]
    C --> C1[Projected cost savings, compliance status]
    C1 --> D{Action?}
    D -->|Acknowledge| E[Noted; logged]
    D -->|Escalate to Engineer| F[Request re-evaluation]
    D -->|Include in report| G[Add to next cost report for leadership]
    E --> H[Alert resolved]
    F --> I[Engineer re-evaluates; result in decision history]
    G --> H
    I --> H
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Receive alert | Email / Notifications |
| 2 | Open alert | Alert detail |
| 3 | Review savings and compliance | Comparison |
| 4 | Acknowledge, escalate, or add to report | Actions |
| 5 | Logged | Audit trail |

---

### Flow 4.2: Review Drift Digest (Cost-Related)

**Trigger:** Regular digest of cost-related drift.  
**Outcome:** Finance stays informed on pricing and economic drift without handling each alert.

```mermaid
flowchart TD
    A[Finance User receives drift digest] --> B[Open digest]
    B --> C[Scan economic and pricing drift items]
    C --> D[Click through to high-impact alerts]
    D --> E[Act or escalate as in 4.1]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open digest | Email / Notifications |
| 2 | Filter or focus on cost-related | Digest view |
| 3 | Open specific alert | Link |
| 4 | Act | Same as 4.1 |

---

## 5. Export Financial Reports

### Flow 5.1: Export Financial Reports for CFO or Procurement

**Trigger:** Budget planning, procurement justification, or cost-reduction documentation.  
**Outcome:** CFO-ready report exported and saved to org archive.

```mermaid
flowchart TD
    A[Finance User opens Report Export] --> B[Select period and scope]
    B --> B1[Org-wide, by team, by project]
    B1 --> C[System generates report]
    C --> C1[Total spend: actual vs projected]
    C --> C2[Cost optimization actions and savings]
    C --> C3[Current model selections with cost breakdown]
    C --> C4[Recommendations for further savings]
    C --> C5[Year-over-year trend]
    C1 --> D[Review preview]
    C2 --> D
    C3 --> D
    C4 --> D
    C5 --> D
    D --> E[Export PDF, CSV, or scheduled email]
    E --> F[Report saved to org report archive]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open report export | Reports → Financial reports |
| 2 | Set period and scope | Form |
| 3 | Generate | Generate |
| 4 | Review preview | Preview |
| 5 | Export format and delivery | Export / Schedule |
| 6 | Save to archive | Optional save |

**Alternatives:** Insufficient data for period → report with available data and gaps flagged.

---

### Flow 5.2: Schedule Recurring Financial Reports

**Trigger:** Monthly or quarterly reporting to leadership.  
**Outcome:** Reports generated and delivered on schedule.

```mermaid
flowchart TD
    A[Finance User opens Report Export] --> B[Create report template: scope, period type]
    B --> C[Set schedule: monthly, quarterly]
    C --> D[Set recipients: email list or group]
    D --> E[Save scheduled report]
    E --> F[System generates and sends on schedule]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open report export | Reports → Financial |
| 2 | Configure report | Scope, period |
| 3 | Set schedule and recipients | Schedule form |
| 4 | Save | Save |
| 5 | Reports run automatically | Background |

---

## 6. Cost Optimization Visibility

### Flow 6.1: Review Cost Optimization Opportunities

**Trigger:** Identify where right-sizing or routing could reduce spend.  
**Outcome:** List of opportunities (e.g. shift % of queries to cheaper models) for discussion with Engineering.

```mermaid
flowchart TD
    A[Finance User opens TCO or Cost Optimization] --> B[View optimization recommendations]
    B --> B1[Model right-sizing]
    B --> B2[Dynamic routing opportunities]
    B --> B3[Volume consolidation]
    B1 --> C[Review projected savings]
    B2 --> C
    B3 --> C
    C --> D[Export or share with Platform Lead / Engineer]
    D --> E[Track adoption and savings over time]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open TCO or Cost Optimization | Dashboard / Cost optimization |
| 2 | Review recommendations | List / cards |
| 3 | Open detail and savings | Detail view |
| 4 | Export or share | Export / Share |
| 5 | Follow up on adoption | Next report cycle |

---

## Summary: Finance User Flows by Area

| Area | Flows |
|------|--------|
| **TCO dashboard** | 1.1 View TCO dashboard, 1.2 Analyze cost by team and project |
| **Simulation & forecasting** | 2.1 Model cost simulation and forecasting, 2.2 Scenario modeling (low/medium/high) |
| **Recommendations** | 3.1 Review three-tier recommendations (budget view) |
| **Drift** | 4.1 Receive and act on economic drift alert, 4.2 Review drift digest (cost-related) |
| **Reports** | 5.1 Export financial reports, 5.2 Schedule recurring financial reports |
| **Optimization** | 6.1 Review cost optimization opportunities |

Finance User has organization-wide read access to cost and financial data; they do not run evaluations, change presets, or configure compliance. Success: forecast AI spend within ~10% and document 40–70% cost reduction from model right-sizing.
