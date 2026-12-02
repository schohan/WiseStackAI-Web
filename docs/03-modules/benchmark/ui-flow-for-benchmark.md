# UI/UX flow for WiseStackAI's Benchmark System

> **Current product IA (2026, master-detail):** Scenario work lives under **Workspaces** in the sidebar. Each **scenario workspace** (org preset + `scenarioId`) **contains** its model selection, benchmarks (runs + results), saved production model, decision history, and drift watch. The hub `/app/workspaces` is a **master-detail** view: a workspace list on the left and the selected workspace's details (Overview / Benchmarks / Decisions) on the right (`?workspace=<id>`, `?filter=in_progress|all|saved`). Benchmarks and decisions are **not** standalone top-level lists — they are reached by selecting a workspace. Routes: `/app/workspaces`, `/app/workspaces/[workspaceId]/candidates`, `/evaluate`, results at `/app/workspaces/[workspaceId]/benchmarks/[benchmarkId]`. **Datasets belong to one project** at `/app/projects/:id/datasets` (no sidebar item, since 2026-12-02). `/app/benchmarks` (list) and `/app/decisions` are removed. See `docs/plans/workspace-ux-consolidation-plan.md` and `docs/plans/workspace-master-detail-plan.md`.


Below is a **complete UI/UX flow design for WiseStackAI’s benchmark system**, focused on how enterprise users:

1. **Define benchmarks**
2. **Run benchmarks**
3. **Interpret results**
4. **Take decisions (the actual product value)**

This is designed to support your core positioning:

> “Define requirements once; continuously evaluate models as the market evolves.”

---

# 🧭 1. Information Architecture (Top-Level UI)

```text id="ui_arch"
WiseStackAI
│
├── 1. Model Registry
├── 2. Scenarios
├── 3. Golden Datasets
├── 4. Benchmark Runs
├── 5. Compare Models
├── 6. Recommendations (Core Value Screen)
└── 7. Governance / Audit Logs
```

---

# 🧪 2. Core UX Flow (End-to-End)

## 🔵 FLOW: “Run a Benchmark”

This is the primary user journey.

---

## STEP 1 — Select Scenario

### UI Screen: “Choose Benchmark Context”

```text id="step1_ui"
[ Search Scenarios ]
-------------------------------------
| Content Moderation               |
| PII Detection                    |
| RAG - Document QA               |
| Meeting Summarization           |
-------------------------------------
```

### UX behavior:

* filter by domain (Security, RAG, Agents)
* show “recommended scenarios” based on user org

### Right panel preview:

* description
* typical use cases
* required dataset type

---

## STEP 2 — Select Dataset

### UI Screen: “Attach Golden Dataset”

```text id="step2_ui"
Scenario: PII Detection

Choose Dataset:
-------------------------------------
✔ PII_V1 (Production baseline)
  - 500 records
  - recall critical

+ Create New Dataset
+ Import CSV / JSON
+ Generate Synthetic Dataset
-------------------------------------
```

### Key UX concept:

👉 Dataset is treated as **“benchmark contract”**

---

## STEP 3 — Select Models / Providers

### UI Screen: “Model Selection”

```text id="step3_ui"
Compare Models:

[✓] GPT-4.1
[✓] Claude 3.5
[✓] Llama 3 70B
[✓] Bedrock Titan

Filter:
- Cost range
- Latency tier
- Compliance ready only
```

### UX enhancement:

* show **real-time estimated cost per run**
* show **expected latency band**

---

## STEP 4 — Configure Benchmark Run

### UI Screen: “Benchmark Settings”

```text id="step4_ui"
Run Mode:
(●) Full Dataset
( ) Sample (fast preview)

Benchmark Preset:
( ) Performance First
( ) Cost Optimized
(●) Balanced

Advanced:
[x] Enable confidence scoring
[x] Track latency breakdown
[x] Store raw outputs
```

---

## STEP 5 — Run Execution (Live Dashboard)

### UI Screen: “Benchmark in Progress”

```text id="step5_ui"
Running Benchmark...

Scenario: PII Detection
Dataset: PII_V1
Models: 4

Progress:
GPT-4.1        ████████░░ 80%
Claude 3.5     ██████░░░░ 60%
Llama 3        ██████████ 100%
Titan          ████░░░░░░ 40%

Live Metrics:
- Avg latency: 420ms
- Cost so far: $2.14
```

### Key UX:

* streaming results per model
* early partial ranking updates

---

# 📊 3. Results Interpretation (MOST IMPORTANT SCREEN)

This is where WiseStackAI differentiates.

---

## STEP 6 — “Benchmark Results Dashboard”

### 🧠 Summary Header

```text id="results_header"
Scenario: PII Detection
Dataset: PII_V1
Run: 2026-05-04

🏆 Best Overall: GPT-4.1
💰 Cheapest: Llama 3
⚖️ Balanced: Claude 3.5
```

---

## 📈 6.1 Model Comparison Table

```text id="results_table"
Model        Precision   Recall   F1     Cost   Latency   Rank
--------------------------------------------------------------
GPT-4.1        0.94      0.97    0.95   $$$     410ms     #1
Claude 3.5     0.92      0.95    0.93   $$      380ms     #2
Llama 3        0.85      0.88    0.86   $       220ms     #3
```

---

## 📉 6.2 Multi-Dimensional Radar View

Used for exec-level decision making:

* Accuracy
* Cost efficiency
* Latency
* Compliance readiness
* Stability

👉 This becomes the “decision visual”

---

## 🔍 6.3 Error Breakdown Panel (CRITICAL TRUST LAYER)

```text id="error_panel"
False Negatives:
- SSN missed in 3 cases (Llama 3)
- Email missed in 1 case (Claude)

False Positives:
- GPT-4.1 flagged safe text as PII (low rate)
```

👉 This is where enterprise trust is built.

---

## 🧾 6.4 Drill-Down: Record Level View

```text id="record_view"
Record ID: pii_003

Input:
"Call me at 415-555-1234"

Model Output:
["phone: 415-555-1234"]

Expected:
["phone: 415-555-1234"]

Result: ✔ Correct
Latency: 320ms
```

---

## 💰 6.5 Cost vs Accuracy Curve (Differentiator)

Graph:

* X-axis → cost per 1K requests
* Y-axis → F1 score

👉 Shows **Pareto frontier**

---

## 🧭 7. Recommendation Layer (Core Product Value)

### STEP 7 — “What should I use?”

```text id="recommendation_ui"
Based on your workload:

✔ Best Performance → GPT-4.1
✔ Best Cost Efficiency → Llama 3
✔ Recommended → Claude 3.5 (Balanced)

Reasoning:
- GPT-4.1 highest recall (critical for compliance)
- Llama 3 misses edge PII cases
- Claude provides best tradeoff under $ constraints
```

---

## 🧠 8. “Scenario Composition View” (Advanced UX)

```text id="composition_ui"
Your Real Workload:

PII Detection (40%)
Content Moderation (30%)
RAG Q&A (30%)

👉 Recommended Model:
Claude 3.5 (Balanced optimizer)
```

---

# 🔁 9. Continuous Benchmark (Sticky Feature)

### UI toggle:

```text id="continuous_eval"
[✓] Re-run weekly as models update

Trigger:
- new model release
- dataset version change
- drift detection
```

---

# 🧱 10. Navigation Shortcut Layer

Enterprise users care about speed:

* “Compare Models”
* “Find Cheapest Model for Scenario”
* “Check Compliance Coverage”
* “What changed since last run?”

---

# 🧠 11. What Makes This UX a Moat

Most competitors:

* show dashboards
* show metrics

WiseStackAI:
✔ connects **benchmark → decision → recommendation**
✔ supports **multi-objective tradeoffs**
✔ exposes **error-level transparency**
✔ enables **continuous benchmark loop**

---

# 🚀 12. Next Step (High Impact)

If you want to go further, the next 3 critical product layers are:

### 1. Recommendation Engine UX (VERY IMPORTANT)

How users trust the system’s “best model” suggestion

### 2. Dataset Builder UI

How non-technical users create golden datasets — **implemented** as golden synthesis (from documents / from contexts). See [`docs/00-product/golden-synthesis.md`](../../00-product/golden-synthesis.md).

### 3. Benchmark Orchestration Backend UI

(queues, retries, scheduling, drift alerts)

---

If you want, I can next design:
👉 **“The Recommendation Engine logic + explainability system (why this model was chosen)”**

That becomes your strongest enterprise adoption driver.
