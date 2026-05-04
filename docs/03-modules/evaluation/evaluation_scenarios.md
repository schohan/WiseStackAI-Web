# Evaluation Details ( for development reference )


## Scenarios 

Below is an expanded catalog (60 scenarios) designed to be directly usable in WiseStackAI’s evaluation system. It maintains a consistent schema, but broadens coverage across Text, RAG, Agents, Multimodal, Data, Security, Industry-specific, and Ops/FinOps.

This is intentionally structured so you can:

Plug into model benchmarking pipelines
Map to enterprise presets
Enable scenario composition (real workloads = multiple scenarios)

```
{
    "scenarios": [
  
      // =========================
      // TEXT & LANGUAGE (1–12)
      // =========================
  
      {
        "id": "TEXT_GEN_MARKETING",
        "title": "Marketing Content Generation",
        "category": "Text",
        "description": "Generate blogs, ads, and campaign content.",
        "enterprise_functions": ["Marketing"],
        "input_type": ["prompt"],
        "output_type": ["text"],
        "interaction_pattern": "sync",
        "latency_sensitivity": "medium",
        "accuracy_importance": "medium",
        "cost_sensitivity": "medium",
        "compliance_risk": "low",
        "eval_metrics": ["creativity", "engagement", "fluency"],
        "golden_dataset_requirements": "Prompt-output with engagement scores",
        "rag_required": false,
        "fine_tuning_benefit": "medium"
      },
      {
        "id": "EMAIL_DRAFTING",
        "title": "Email Drafting Assistant",
        "category": "Text",
        "description": "Generate contextual business emails.",
        "enterprise_functions": ["Sales", "HR"],
        "input_type": ["context", "prompt"],
        "output_type": ["email_text"],
        "interaction_pattern": "sync",
        "latency_sensitivity": "high",
        "accuracy_importance": "high",
        "cost_sensitivity": "medium",
        "compliance_risk": "medium",
        "eval_metrics": ["tone_accuracy", "relevance"]
      },
      {
        "id": "LEGAL_SUMMARIZATION",
        "title": "Legal Document Summarization",
        "category": "Text",
        "description": "Summarize contracts and legal texts.",
        "enterprise_functions": ["Legal"],
        "input_type": ["documents"],
        "output_type": ["summary"],
        "interaction_pattern": "batch",
        "latency_sensitivity": "low",
        "accuracy_importance": "critical",
        "cost_sensitivity": "low",
        "compliance_risk": "critical",
        "eval_metrics": ["factual_accuracy", "risk_coverage"]
      },
      {
        "id": "FINANCIAL_REPORT_SUMMARY",
        "title": "Financial Report Summarization",
        "category": "Text",
        "description": "Summarize earnings reports and filings.",
        "enterprise_functions": ["Finance"],
        "input_type": ["documents"],
        "output_type": ["summary"],
        "interaction_pattern": "batch",
        "accuracy_importance": "critical",
        "eval_metrics": ["numerical_accuracy", "coverage"]
      },
      {
        "id": "GRAMMAR_REWRITE",
        "title": "Grammar Correction & Rewriting",
        "category": "Text",
        "description": "Improve grammar and clarity.",
        "enterprise_functions": ["General"],
        "input_type": ["text"],
        "output_type": ["text"],
        "eval_metrics": ["fluency", "preservation_of_meaning"]
      },
      {
        "id": "PARAPHRASE",
        "title": "Paraphrasing",
        "category": "Text",
        "description": "Rewrite text while preserving meaning.",
        "input_type": ["text"],
        "output_type": ["text"],
        "eval_metrics": ["semantic_similarity"]
      },
      {
        "id": "ENTITY_EXTRACTION",
        "title": "Named Entity Recognition",
        "category": "NLP",
        "description": "Extract entities like names, orgs, locations.",
        "input_type": ["text"],
        "output_type": ["entities"],
        "eval_metrics": ["precision", "recall", "f1"]
      },
      {
        "id": "TOPIC_CLASSIFICATION",
        "title": "Topic Classification",
        "category": "NLP",
        "description": "Categorize documents into topics.",
        "eval_metrics": ["accuracy", "f1"]
      },
      {
        "id": "KEYWORD_EXTRACTION",
        "title": "Keyword Extraction",
        "category": "NLP",
        "description": "Extract important keywords.",
        "eval_metrics": ["precision"]
      },
      {
        "id": "FAQ_GENERATION",
        "title": "FAQ Generation",
        "category": "Text",
        "description": "Generate FAQs from documents.",
        "eval_metrics": ["relevance", "coverage"]
      },
      {
        "id": "PERSONALIZATION",
        "title": "Personalized Content Generation",
        "category": "Text",
        "description": "Generate personalized messages using user data.",
        "compliance_risk": "high",
        "eval_metrics": ["relevance", "privacy_leakage"]
      },
      {
        "id": "CHATBOT_GENERAL",
        "title": "General Chatbot",
        "category": "Conversational",
        "description": "Multi-turn conversational assistant.",
        "interaction_pattern": "streaming",
        "eval_metrics": ["coherence", "memory_retention"]
      },
  
      // =========================
      // RAG & KNOWLEDGE (13–20)
      // =========================
  
      {
        "id": "ENTERPRISE_SEARCH",
        "title": "Enterprise Search",
        "category": "RAG",
        "description": "Search across enterprise knowledge.",
        "rag_required": true,
        "eval_metrics": ["retrieval_precision", "latency"]
      },
      {
        "id": "DOC_QA",
        "title": "Document Q&A",
        "category": "RAG",
        "description": "Answer questions from documents.",
        "eval_metrics": ["groundedness", "accuracy"]
      },
      {
        "id": "POLICY_QA",
        "title": "Policy Compliance Q&A",
        "category": "RAG",
        "description": "Answer policy-related queries.",
        "compliance_risk": "critical",
        "eval_metrics": ["policy_accuracy"]
      },
      {
        "id": "TECH_SUPPORT_RAG",
        "title": "Technical Support Assistant",
        "category": "RAG",
        "description": "Answer technical issues using KB.",
        "eval_metrics": ["resolution_rate"]
      },
      {
        "id": "SALES_ENABLEMENT_RAG",
        "title": "Sales Knowledge Assistant",
        "category": "RAG",
        "description": "Provide sales insights from docs.",
        "eval_metrics": ["relevance"]
      },
      {
        "id": "CODEBASE_QA",
        "title": "Codebase Q&A",
        "category": "RAG",
        "description": "Query internal codebases.",
        "eval_metrics": ["code_accuracy"]
      },
      {
        "id": "RESEARCH_ASSISTANT",
        "title": "Research Assistant",
        "category": "RAG",
        "description": "Synthesize info from multiple sources.",
        "eval_metrics": ["citation_accuracy"]
      },
      {
        "id": "KNOWLEDGE_SYNTHESIS",
        "title": "Knowledge Synthesis",
        "category": "RAG",
        "description": "Combine multiple docs into insights.",
        "eval_metrics": ["insight_quality"]
      },
  
      // =========================
      // MULTIMODAL (21–30)
      // =========================
  
      {
        "id": "SPEECH_TO_TEXT",
        "title": "Speech Recognition",
        "category": "Audio",
        "description": "Convert speech to text.",
        "eval_metrics": ["WER"]
      },
      {
        "id": "TEXT_TO_SPEECH",
        "title": "Text-to-Speech",
        "category": "Audio",
        "description": "Generate natural speech.",
        "eval_metrics": ["naturalness"]
      },
      {
        "id": "IMAGE_CLASSIFICATION",
        "title": "Image Classification",
        "category": "Vision",
        "eval_metrics": ["accuracy"]
      },
      {
        "id": "OBJECT_DETECTION",
        "title": "Object Detection",
        "category": "Vision",
        "eval_metrics": ["mAP"]
      },
      {
        "id": "OCR",
        "title": "Optical Character Recognition",
        "category": "Vision",
        "eval_metrics": ["character_accuracy"]
      },
      {
        "id": "VIDEO_SUMMARIZATION",
        "title": "Video Summarization",
        "category": "Video",
        "eval_metrics": ["coverage"]
      },
      {
        "id": "MEETING_TRANSCRIPTION",
        "title": "Meeting Transcription",
        "category": "Audio",
        "eval_metrics": ["WER"]
      },
      {
        "id": "MEETING_ACTION_ITEMS",
        "title": "Meeting Action Extraction",
        "category": "Multimodal",
        "eval_metrics": ["task_accuracy"]
      },
      {
        "id": "VISUAL_QA",
        "title": "Visual Question Answering",
        "category": "Vision+LLM",
        "eval_metrics": ["accuracy"]
      },
      {
        "id": "CHART_UNDERSTANDING",
        "title": "Chart/Data Interpretation",
        "category": "Vision+LLM",
        "eval_metrics": ["numerical_accuracy"]
      },
  
      // =========================
      // CODE & DEV (31–36)
      // =========================
  
      {
        "id": "CODE_GENERATION",
        "title": "Code Generation",
        "category": "Developer",
        "eval_metrics": ["pass@k"]
      },
      {
        "id": "CODE_REVIEW",
        "title": "Code Review",
        "category": "Developer",
        "eval_metrics": ["bug_detection_rate"]
      },
      {
        "id": "TEST_GENERATION",
        "title": "Test Case Generation",
        "category": "Developer",
        "eval_metrics": ["coverage"]
      },
      {
        "id": "DOCSTRING_GEN",
        "title": "Code Documentation",
        "category": "Developer",
        "eval_metrics": ["clarity"]
      },
      {
        "id": "SQL_GENERATION",
        "title": "SQL Query Generation",
        "category": "Developer",
        "eval_metrics": ["execution_accuracy"]
      },
      {
        "id": "LOG_ANALYSIS",
        "title": "Log Analysis",
        "category": "Ops",
        "eval_metrics": ["anomaly_detection"]
      },
  
      // =========================
      // AGENTS & AUTOMATION (37–44)
      // =========================
  
      {
        "id": "TASK_AUTOMATION",
        "title": "Task Automation Agent",
        "category": "Agents",
        "eval_metrics": ["task_success_rate"]
      },
      {
        "id": "TOOL_USE_AGENT",
        "title": "Tool-Using Agent",
        "category": "Agents",
        "eval_metrics": ["tool_accuracy"]
      },
      {
        "id": "WORKFLOW_ORCHESTRATION",
        "title": "Workflow Orchestration",
        "category": "Agents",
        "eval_metrics": ["completion_rate"]
      },
      {
        "id": "CUSTOMER_SUPPORT_AGENT",
        "title": "Customer Support Agent",
        "category": "Agents",
        "eval_metrics": ["resolution_rate"]
      },
      {
        "id": "IT_AUTOMATION",
        "title": "IT Ops Automation",
        "category": "Agents",
        "eval_metrics": ["incident_resolution"]
      },
      {
        "id": "SALES_AGENT",
        "title": "AI Sales Agent",
        "category": "Agents",
        "eval_metrics": ["conversion_rate"]
      },
      {
        "id": "DATA_PIPELINE_AGENT",
        "title": "Data Pipeline Automation",
        "category": "Agents",
        "eval_metrics": ["pipeline_success"]
      },
      {
        "id": "AUTONOMOUS_RESEARCH_AGENT",
        "title": "Autonomous Research Agent",
        "category": "Agents",
        "eval_metrics": ["insight_quality"]
      },
  
      // =========================
      // SECURITY, RISK, COMPLIANCE (45–50)
      // =========================
  
      {
        "id": "CONTENT_MODERATION",
        "title": "Content Moderation",
        "category": "Safety",
        "eval_metrics": ["precision", "recall"]
      },
      {
        "id": "PII_DETECTION",
        "title": "PII Detection",
        "category": "Security",
        "eval_metrics": ["recall"]
      },
      {
        "id": "FRAUD_DETECTION",
        "title": "Fraud Detection",
        "category": "Risk",
        "eval_metrics": ["roc_auc"]
      },
      {
        "id": "ANOMALY_DETECTION",
        "title": "Anomaly Detection",
        "category": "Risk",
        "eval_metrics": ["precision"]
      },
      {
        "id": "POLICY_ENFORCEMENT",
        "title": "Policy Enforcement",
        "category": "Compliance",
        "eval_metrics": ["violation_detection"]
      },
      {
        "id": "BIAS_DETECTION",
        "title": "Bias & Fairness Evaluation",
        "category": "Safety",
        "eval_metrics": ["bias_score"]
      },
  
      // =========================
      // INDUSTRY-SPECIFIC (51–56)
      // =========================
  
      {
        "id": "MEDICAL_SUMMARIZATION",
        "title": "Clinical Notes Summarization",
        "category": "Healthcare",
        "compliance_risk": "critical",
        "eval_metrics": ["clinical_accuracy"]
      },
      {
        "id": "MEDICAL_QA",
        "title": "Medical Q&A",
        "category": "Healthcare",
        "eval_metrics": ["factual_accuracy"]
      },
      {
        "id": "FINANCIAL_ADVISOR",
        "title": "Financial Advisory Assistant",
        "category": "Finance",
        "eval_metrics": ["regulatory_accuracy"]
      },
      {
        "id": "INSURANCE_CLAIMS",
        "title": "Insurance Claims Processing",
        "category": "Insurance",
        "eval_metrics": ["decision_accuracy"]
      },
      {
        "id": "LEGAL_RESEARCH",
        "title": "Legal Research Assistant",
        "category": "Legal",
        "eval_metrics": ["citation_accuracy"]
      },
      {
        "id": "SUPPLY_CHAIN_FORECAST",
        "title": "Supply Chain Forecasting",
        "category": "Operations",
        "eval_metrics": ["forecast_accuracy"]
      },
  
      // =========================
      // FINOPS, COST, GOVERNANCE (57–60)
      // =========================
  
      {
        "id": "MODEL_COST_OPTIMIZATION",
        "title": "Model Cost Optimization",
        "category": "FinOps",
        "eval_metrics": ["cost_per_request"]
      },
      {
        "id": "LATENCY_OPTIMIZATION",
        "title": "Latency Optimization",
        "category": "Performance",
        "eval_metrics": ["p95_latency"]
      },
      {
        "id": "MODEL_ROUTING",
        "title": "Dynamic Model Routing",
        "category": "Platform",
        "eval_metrics": ["cost_vs_quality"]
      },
      {
        "id": "DRIFT_DETECTION",
        "title": "Model Drift Detection",
        "category": "Monitoring",
        "eval_metrics": ["drift_score"]
      }
  
    ]
  }
  ```


  ## Using Scenarios

  WiseStackAI should translate heterogeneous signals into decision-grade rankings under constraints.

  Below is a production-grade scoring + ranking architecture you can implement.

  You’re right to focus here—**this is the core defensibility layer**. Most platforms stop at raw benchmarks; WiseStackAI should **translate heterogeneous signals into decision-grade rankings under constraints**.

Below is a **production-grade scoring + ranking architecture** you can implement.

---

# 🧠 1. Problem Framing

You are solving:

> Given a *scenario* + *enterprise constraints*, rank models/providers to recommend:

* 🥇 Performance
* 💰 Budget
* ⚖️ Balanced

This is a **multi-objective optimization problem with constraints + normalization challenges**.

---

# 🧱 2. Scoring Model Overview

## Core Idea

Each model gets a **composite score per scenario**:

```text
Final Score = Weighted(Performance, Cost, Latency, Reliability, Compliance)
```

But:

* Metrics are **heterogeneous** (accuracy %, latency ms, cost $)
* Some are **maximize**, others **minimize**
* Some are **hard constraints** (compliance)

So we break it down.

---

# ⚙️ 3. Metric Normalization Layer (Critical)

Normalize all metrics into a **0 → 1 utility score**.

## 3.1 Standard Normalization

### For "higher is better" (accuracy, F1, etc.)

```math
score = (x - min) / (max - min)
```

### For "lower is better" (cost, latency)

```math
score = (max - x) / (max - min)
```

---

## 3.2 Log Scaling (for cost/latency skew)

Use when distributions are heavy-tailed:

```math
score = 1 - log(x) / log(max)
```

---

## 3.3 Threshold Utility (enterprise-friendly)

Example:

```text
if latency < 300ms → score = 1
if latency > 2000ms → score = 0
else → interpolate
```

👉 This matches **real enterprise tolerances better than linear scaling**

---

# 🧩 4. Metric Groups (Abstraction Layer)

Group raw metrics into 5 pillars:

## 4.1 Performance Score

* accuracy
* F1
* groundedness (RAG)
* hallucination rate (inverted)

## 4.2 Cost Score

* cost per 1K tokens
* cost per request
* infra overhead (if applicable)

## 4.3 Latency Score

* p50 latency
* p95 latency
* cold start penalty

## 4.4 Reliability Score

* uptime
* error rate
* timeout rate

## 4.5 Compliance Score (special handling)

* PII handling
* certifications (SOC2, HIPAA)
* data residency

---

# 🚨 5. Hard Constraints Layer (Non-Negotiable)

Before scoring:

```pseudo
if model violates compliance:
    exclude from ranking
```

Examples:

* Healthcare scenario → must be HIPAA compliant
* EU org → must support data residency

👉 This is **binary gating, not scoring**

---

# ⚖️ 6. Weighted Scoring Engine

## 6.1 Scenario Weights

Each scenario defines baseline weights:

```json
{
  "performance": 0.4,
  "cost": 0.2,
  "latency": 0.2,
  "reliability": 0.1,
  "compliance": 0.1
}
```

---

## 6.2 Preset Overrides (WiseStack Core Feature)

### 🥇 Performance Mode

```json
{
  "performance": 0.6,
  "cost": 0.1,
  "latency": 0.15,
  "reliability": 0.1,
  "compliance": 0.05
}
```

### 💰 Budget Mode

```json
{
  "performance": 0.25,
  "cost": 0.5,
  "latency": 0.15,
  "reliability": 0.05,
  "compliance": 0.05
}
```

### ⚖️ Balanced Mode

```json
{
  "performance": 0.4,
  "cost": 0.25,
  "latency": 0.2,
  "reliability": 0.1,
  "compliance": 0.05
}
```

---

## 6.3 Final Score Formula

```math
Final Score =
w_p * Performance +
w_c * Cost +
w_l * Latency +
w_r * Reliability +
w_comp * Compliance
```

---

# 🧮 7. Advanced Layer (Your Differentiator)

## 7.1 Confidence-Weighted Scoring

Penalize weak evaluation coverage:

```math
Adjusted Score = Score * Confidence
```

Where:

```math
Confidence = log(dataset_size + 1) * freshness_factor
```

---

## 7.2 Freshness / Drift Adjustment

```math
Freshness Score = e^(-λ * days_since_eval)
```

👉 Prevents stale benchmarks dominating

---

## 7.3 Variance Penalty (Stability)

```math
Stability = 1 - std_dev(metric)
```

👉 Rewards consistent models over spiky ones

---

## 7.4 Composite Final Score

```math
Final =
BaseScore *
Confidence *
Freshness *
Stability
```

---

# 🏆 8. Ranking Algorithm

## Step-by-step

```pseudo
INPUT:
  scenario
  constraints
  preset (performance/budget/balanced)

STEP 1: Filter models
  remove non-compliant

STEP 2: Normalize metrics
  per scenario

STEP 3: Compute pillar scores
  performance, cost, latency, etc.

STEP 4: Apply weights
  based on preset

STEP 5: Apply adjustments
  confidence, freshness, stability

STEP 6: Rank models
  descending final score

STEP 7: Output top N
```

---

# 🧠 9. Multi-Scenario Aggregation (REAL POWER)

Enterprise workloads ≠ single scenario.

## Weighted Scenario Score

```math
Final Model Score =
Σ (scenario_weight_i * model_score_i)
```

Example:

```json
{
  "rag_qa": 0.5,
  "summarization": 0.3,
  "agent": 0.2
}
```

---

# 🧬 10. Model Routing (Next-Level Feature)

Instead of picking ONE model:

```pseudo
if request_type == "simple":
    use cheap_model
elif request_type == "complex":
    use high_perf_model
```

👉 Optimize:

* cost ↓ 40–70%
* same perceived quality

---

# 📊 11. Output Structure (API-ready)

```json
{
  "scenario": "RAG_QA",
  "preset": "balanced",
  "recommendations": [
    {
      "model": "X",
      "final_score": 0.89,
      "performance": 0.92,
      "cost": 0.75,
      "latency": 0.81,
      "confidence": 0.88,
      "rank": 1
    }
  ]
}
```

---

# 🚀 What Makes This a Moat

Most competitors:

* Show raw benchmarks
* Maybe simple rankings

You:

1. Normalize across **heterogeneous metrics**
2. Support **constraints + compliance gating**
3. Add **confidence + freshness + stability**
4. Enable **scenario composition**
5. Enable **dynamic routing**

👉 This becomes:

> “The Bloomberg Terminal for AI model decisions”

---

# If you want next (high ROI)

I’d strongly recommend building one of these next:

### 1. Golden Dataset System (CRITICAL)

How you store, version, and validate eval data

### 2. Model Registry Schema

Provider → model → capabilities → pricing → limits

### 3. UI Decision Flow

How users go from:

> “I need RAG” → “Here are 3 best models”

### 4. Real-time Cost Simulator

Huge enterprise hook

---

Tell me which one—you’re now at the **core architecture layer where most products fail or win**.
