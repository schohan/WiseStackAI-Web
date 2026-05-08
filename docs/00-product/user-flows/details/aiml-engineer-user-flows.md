# AI/ML Engineer User Flows

End-to-end journeys for the **AI/ML Engineer** (primary hands-on user). This persona browses the model registry, creates presets, uploads or imports golden datasets, runs evaluations (**asynchronous**: queued → running → completed via Control Plane + Execution Plane — see [05-eval-pipeline.md](../../../02-architecture/05-eval-pipeline.md)), gets three-tier recommendations, shares results, and acts on drift alerts. Team flows (create team, invite others, accept/reject invitation) are included.

**Source:** [personas.md](../../personas.md), [use-cases (index)](../../use-cases/README.md), [problem.md](../../problem.md).

---

## 1. Model Registry and Discovery

### Flow 1.1: Browse and Filter the Model Registry

**Trigger:** Need to explore models before creating a preset or running an evaluation.  
**Outcome:** Shortlist of candidate models based on current data.

```mermaid
flowchart TD
    A[Engineer opens Model Registry] --> B[Browse models with metadata]
    B --> B1[Provider, pricing, context window, capabilities]
    B --> B2[Benchmarks, deployment options]
    B1 --> C[Apply filters]
    C --> C1[Provider, price range, context window]
    C --> C2[Benchmark threshold, compliance]
    C1 --> D[Sort by price, performance, latency]
    C2 --> D
    D --> E[Open model profile: benchmarks, pricing history]
    E --> F[Shortlist candidates]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open registry | Model Registry |
| 2 | Set filters | Filter bar |
| 3 | Sort and browse | Table / cards |
| 4 | Open model detail | Model profile |
| 5 | Add to shortlist or preset | Actions |

**Alternatives:** No matches → system suggests relaxing constraints. New model → highlighted as "New."

---

## 2. Presets and Recommendations

### Flow 2.1: Create and Manage a Preset

**Trigger:** New initiative or reusable requirements profile.  
**Outcome:** Preset saved; instant structured recommendations for the team.

```mermaid
flowchart TD
    A[Engineer opens Presets] --> B[Click Create Preset]
    B --> C[Enter name e.g. Customer Support Chatbot — HIPAA]
    C --> D[Define requirements]
    D --> D1[Task type, performance thresholds, max latency]
    D --> D2[Budget ceiling, compliance, preferred/excluded providers]
    D --> D3[Deployment: region, on-prem/cloud]
    D1 --> E[Save to team workspace]
    D2 --> E
    D3 --> E
    E --> F[System matches preset vs registry; returns ranked recommendations]
    F --> G[Share with team or set as org template if allowed]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Presets | Presets |
| 2 | Create preset | Create preset |
| 3 | Name and requirements | Form |
| 4 | Save | Save to team |
| 5 | View recommendations | Preset detail / Recommendations |
| 6 | Share or make template | Share / Settings |

**Alternatives:** No models match → partial matches with unmet criteria highlighted. Clone existing preset and edit.

---

### Flow 2.2: Run Multi-Dimensional Model Analysis

**Trigger:** Need to compare candidates across performance, cost, compliance, latency.  
**Outcome:** Single view comparison; data-driven choice.

```mermaid
flowchart TD
    A[Engineer selects preset or manual models] --> B[Choose 2–10 models to compare]
    B --> C[System generates multi-dimensional comparison]
    C --> C1[Performance: MMLU, HumanEval, domain benchmarks]
    C --> C2[Cost: API pricing, estimated monthly cost]
    C --> C3[Compliance: HIPAA, GDPR, SOC2, residency]
    C --> C4[Latency: P50, P95, P99 by region]
    C1 --> D[View comparison table and charts]
    C2 --> D
    C3 --> D
    C4 --> D
    D --> E[Drill into any dimension]
    E --> F[Filter or re-rank by priority]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Select preset or pick models | Presets / Registry |
| 2 | Run comparison | Compare / Analyze |
| 3 | View table and charts | Analysis view |
| 4 | Drill and re-rank | Filters / sort |
| 5 | Choose candidate(s) | Select for evaluation |

**Alternatives:** Missing benchmark → show "data unavailable" instead of hiding model.

---

### Flow 2.3: Get Three-Tier Recommendations

**Trigger:** Need Performance, Budget, and Balanced options for a decision.  
**Outcome:** Three clear options with rationale; selection can be shared with Leader.

```mermaid
flowchart TD
    A[Engineer has preset or analysis] --> B[System generates three recommendations]
    B --> B1[Performance: max capability]
    B --> B2[Budget: cost-optimized, meets minimums]
    B --> B3[Balanced: best value]
    B1 --> C[Each shows: model/provider, cost, scores, compliance, rationale]
    B2 --> C
    B3 --> C
    C --> D{Action?}
    D -->|Select one| E[Choose and save to decision history]
    D -->|Share with Leader| F[Share all three for approval]
    E --> G[Decision documented]
    F --> G
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open preset or analysis | Presets / Analysis |
| 2 | View three-tier recommendations | Recommendations panel |
| 3 | Select one or share | Select / Share |
| 4 | Request approval if needed | Approvals |
| 5 | Decision logged | Decision history |

**Alternatives:** Only one model qualifies → single recommendation with explanation. Leader override → reason logged.

---

## 3. Golden Datasets and Custom Evaluation

### Flow 3.1: Upload and Manage Golden Datasets

**Trigger:** Need workload-specific evaluation data.  
**Outcome:** Versioned dataset available to the team for evaluations.

```mermaid
flowchart TD
    A[Engineer opens Datasets] --> B[Click Create Dataset]
    B --> C[Enter name and description]
    C --> D{Add data}
    D -->|Upload| E[Upload files: inputs, expected outputs, criteria]
    D -->|Import| F[Pick sample from platform catalog → copy to team]
    E --> G[Accuracy, completeness, format compliance]
    F --> G
    G --> H[System validates format; show summary]
    H --> I[Version dataset e.g. v1.0]
    I --> J[Dataset available for team evaluations]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Datasets | Datasets |
| 2 | Create dataset | Create |
| 3 | Name, description | Form |
| 4 | Upload files **or** import from **sample catalog** | Upload / gallery |
| 5 | Fix validation errors if any | Validation panel |
| 6 | Version and save | Version / Save |
| 7 | Use in evaluations | Evaluation config |

**Alternatives:** Invalid format → validation errors and guidance. Large dataset → batch upload or API. Update → new version, old preserved. Catalog import creates a **team-owned copy**; global catalog unchanged.

---

### Flow 3.2: Run Custom Evaluation Against Golden Dataset

**Trigger:** Need application-specific performance report.  
**Outcome:** Report saved; linked to preset and dataset for reproducibility.

```mermaid
flowchart TD
    A[Engineer selects models] --> B[Select golden dataset version]
    B --> C[Configure evaluation]
    C --> C1[Metrics: accuracy, completeness, hallucination, format]
    C --> C2[Runs per sample, temperature, inference settings]
    C1 --> D[Start run]
    C2 --> D
    D --> E[202 + runId; status queued]
    E --> F[UI: running, progress bar, optional live trace SSE]
    F --> G[Execution Plane completes; results via callbacks]
    G --> H[Report: per-sample, aggregate, comparison, failure analysis, recommendations]
    H --> I[Save; link preset + dataset version + run]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Select models (preset or manual) | Evaluation setup |
| 2 | Select dataset and version | Dataset picker |
| 3 | Set metrics and parameters | Config form |
| 4 | Start run | Run — **request returns immediately** (not blocking) |
| 5 | Monitor **queued / running** | Progress; optional **Trace** tab (phased) |
| 6 | Open completed report | Report link |

**Alternatives:** Insufficient credits → block; top-up (UC-P.3). Over budget → warn before run. Execution Plane or worker failure → **failed**, error detail; credits per refund policy. User cancel → **cancelled**. **Engineering:** payloads follow **`contracts/`**; dev may use **mock Execution Plane** (`EXECUTION_PLANE_URL`).

---

## 4. Sharing, Export, and Decision History

### Flow 4.1: Share and Export Evaluation Results

**Trigger:** Need to share with team or stakeholders.  
**Outcome:** Report shared in-app and/or exported; decision can be approved by Leader.

```mermaid
flowchart TD
    A[Engineer opens completed evaluation report] --> B[Click Share]
    B --> C[Share with users, teams, or org]
    C --> D[Optionally export PDF or CSV]
    D --> E[Leader notified; can approve or request changes]
    E --> F[Decision logged with timestamp and participants]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open report | Reports / Evaluations |
| 2 | Share | Share button |
| 3 | Select users/teams/org | Share modal |
| 4 | Export if needed | Export PDF/CSV |
| 5 | Leader reviews | Notifications / Approvals |

**Alternatives:** Leader requests re-evaluation → new evaluation linked to original.

---

### Flow 4.2: View Decision History

**Trigger:** Review past decisions or onboard from team history.  
**Outcome:** Audit trail of what was chosen, why, and when.

```mermaid
flowchart TD
    A[Engineer opens Decision History] --> B[Browse team/org chronological log]
    B --> B1[Model chosen, preset, dataset, who decided, rationale]
    B1 --> C[Search by date, project, model, person]
    C --> D[Open decision for full evaluation report]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Decision History | Reports / Decision History |
| 2 | Filter by team/project/person | Filters |
| 3 | Open decision | Row / card |
| 4 | View report | Report link |

---

## 5. Drift Alerts

### Flow 5.1: Receive and Act on Drift Alert

**Trigger:** Drift detected (cheaper option, pricing change, deprecation, etc.).  
**Outcome:** Alert resolved; action (ack, re-evaluate, switch) logged.

```mermaid
flowchart TD
    A[Engineer receives drift alert] --> B[Open alert detail]
    B --> B1[Current vs new alternative, comparison, savings]
    B1 --> C{Decision?}
    C -->|Acknowledge| D[Noted; no action; logged]
    C -->|Re-evaluate| E[Start new evaluation with golden dataset]
    C -->|Switch| F[Initiate migration workflow]
    D --> G[Alert resolved]
    E --> H[Results feed decision history]
    F --> H
    H --> G
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open alert | Notifications / Drift |
| 2 | Read comparison and impact | Alert detail |
| 3 | Acknowledge, Re-evaluate, or Switch | Actions |
| 4 | If re-evaluate: run evaluation | Evaluation flow |
| 5 | If switch: follow migration | Migration steps |
| 6 | Resolved and logged | Audit trail |

**Alternatives:** False positive → dismiss with reason. Multiple alerts → aggregated digest.

---

## 6. Team Flows

### Flow 6.1: Create a Team (Engineer or Org Admin)

**Trigger:** New project or group needs a shared workspace.  
**Outcome:** New team created; creator can invite members.

```mermaid
flowchart TD
    A[User opens Teams] --> B[Click Create Team]
    B --> C[Enter team name and description]
    C --> D[Save team]
    D --> E[Team created; user is member]
    E --> F[Invite others to team]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Teams | Teams |
| 2 | Create team | Create team |
| 3 | Name and description | Form |
| 4 | Save | Submit |
| 5 | Invite members | Team → Invite |

**Note:** Permission to create teams may be restricted to Org Admin or open to Engineers per org policy; see [org-admin-user-flows.md](./org-admin-user-flows.md).

---

### Flow 6.2: Invite Someone to Your Team

**Trigger:** Need to add a colleague to the team.  
**Outcome:** Invitee receives invitation; can accept or reject.

```mermaid
flowchart TD
    A[Engineer or Org Admin opens team] --> B[Click Invite to team]
    B --> C[Enter email or select org user]
    C --> D[Send invitation]
    D --> E[Invitee receives email / in-app notification]
    E --> F[Invitee accepts or rejects]
    F --> F1[Accept: added to team]
    F --> F2[Reject: invitation closed]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open team | Teams → [Team] |
| 2 | Invite to team | Invite |
| 3 | Email or user, send | Modal |
| 4 | Invitee responds | Their flow |

---

### Flow 6.3: Accept an Invitation to Join a Team

**Trigger:** User receives team invitation.  
**Outcome:** User joins team and sees team workspace.

```mermaid
flowchart TD
    A[User receives team invitation] --> B[Open link or Notifications]
    B --> C[View team name and inviter]
    C --> D[Click Accept]
    D --> E[Confirm join]
    E --> F[User added to team]
    F --> G[Team appears in switcher; access to team presets/datasets/evaluations]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Receive invite | Email / Notifications |
| 2 | Open invitation | Link or notification |
| 3 | Accept | Accept button |
| 4 | Confirm | Modal |
| 5 | Use team workspace | Teams / Dashboard |

---

### Flow 6.4: Reject an Invitation to Join a Team

**Trigger:** User does not want to join the team.  
**Outcome:** Invitation closed; inviter sees status.

```mermaid
flowchart TD
    A[User opens team invitation] --> B[View team and inviter]
    B --> C[Click Reject]
    C --> D[Optional reason]
    D --> E[Confirm]
    E --> F[Invitation closed; inviter notified]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open invitation | Email / Notifications |
| 2 | Reject | Reject button |
| 3 | Optional reason | Field |
| 4 | Confirm | Modal |

---

### Flow 6.5: Switch Team Context and Work in Team Workspace

**Trigger:** Engineer belongs to multiple teams.  
**Outcome:** Work is done in correct team context (presets, datasets, evaluations).

```mermaid
flowchart TD
    A[Engineer logs in or switches context] --> B[Select current team from switcher]
    B --> C[Dashboard and lists show team's presets, datasets, evaluations]
    C --> D[Create preset / upload dataset / run evaluation]
    D --> E[Artifacts belong to selected team]
    E --> F[Teammates see and use same artifacts]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Select team | Team switcher |
| 2 | Work in team workspace | Presets, Datasets, Evaluations |
| 3 | Create/edit/run within team | All actions scoped to team |
| 4 | Share with team or request approval | Share / Approvals |

---

## 7. Trace View and Debugging (Persona Feature)

**Implementation note:** Rich **trace timelines** (tool calls, steps, diff vs expected) are delivered as **TraceEvent** streams from the Execution Plane and persisted by the Control Plane; the UI may update **live during a run** (SSE) or **after completion**, depending on release phase — see [eval implementation plan](../../../../tasks/eval-implementation-plan.md) Phases C–D.

### Flow 7.1: Investigate Model Underperformance with Trace View

**Trigger:** Model underperforms in evaluation; need root cause.  
**Outcome:** Engineer identifies hallucinations, tool-call failures, or retrieval gaps.

```mermaid
flowchart TD
    A[Engineer opens evaluation report] --> B[Select failing or low-score sample]
    B --> C[Open integrated Trace View]
    C --> D[Inspect request/response, intermediate steps]
    D --> E[Identify cause: hallucination, tool failure, retrieval]
    E --> F[Adjust preset, dataset, or model choice]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open report | Evaluation report |
| 2 | Select sample | Results table / detail |
| 3 | Open trace | Trace View |
| 4 | Inspect and diagnose | Trace timeline / logs |
| 5 | Iterate on preset/dataset/model | Presets / Datasets / Registry |

---

## Summary: AI/ML Engineer Flows by Area

| Area | Flows |
|------|--------|
| **Registry** | 1.1 Browse and filter model registry |
| **Presets & recommendations** | 2.1 Create and manage preset, 2.2 Multi-dimensional analysis, 2.3 Get three-tier recommendations |
| **Datasets & evaluation** | 3.1 Upload and manage golden datasets, 3.2 Run custom evaluation |
| **Sharing & history** | 4.1 Share and export results, 4.2 View decision history |
| **Drift** | 5.1 Receive and act on drift alert |
| **Teams** | 6.1 Create team, 6.2 Invite to team, 6.3 Accept team invitation, 6.4 Reject team invitation, 6.5 Switch team and work in workspace |
| **Debugging** | 7.1 Investigate with trace view |

Engineers operate within org policy (compliance, cost guardrails); they do not configure those policies—see [platform-lead-user-flows.md](./platform-lead-user-flows.md) and [org-admin-user-flows.md](./org-admin-user-flows.md).
