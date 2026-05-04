# Evaluation Runner Design


Below is a **production-grade Evaluation Runner design** for WiseStackAI. It’s structured to be:

* **Deterministic** (reproducible runs)
* **Scenario-aware** (pluggable evaluators per scenario)
* **Model-agnostic** (any provider / API)
* **Scalable** (batch + async + streaming ready)

---

# 🧠 1. What the Evaluation Runner Does

```text
INPUT:
  - dataset (golden dataset JSON)
  - model config (provider, params)
  - scenario (e.g., CONTENT_MODERATION)

OUTPUT:
  - per-record results
  - aggregated metrics
  - evaluation artifacts (logs, traces)
```

---

# 🧱 2. High-Level Architecture

```text
                ┌────────────────────┐
                │   Dataset Loader   │
                └─────────┬──────────┘
                          │
                ┌─────────▼──────────┐
                │   Model Adapter    │  (OpenAI, Anthropic, OSS, etc.)
                └─────────┬──────────┘
                          │
                ┌─────────▼──────────┐
                │ Scenario Evaluator │  (pluggable)
                └─────────┬──────────┘
                          │
                ┌─────────▼──────────┐
                │ Metrics Engine     │
                └─────────┬──────────┘
                          │
                ┌─────────▼──────────┐
                │ Result Aggregator  │
                └────────────────────┘
```

---

# ⚙️ 3. Core Interfaces (Critical for extensibility)

## 3.1 Evaluation Runner Interface

```python
class EvaluationRunner:
    def __init__(self, dataset, model_config, scenario):
        self.dataset = dataset
        self.model = ModelAdapterFactory.create(model_config)
        self.evaluator = EvaluatorFactory.create(scenario)

    def run(self):
        results = []

        for record in self.dataset.records:
            model_output = self.model.infer(record["input_text"])

            eval_result = self.evaluator.evaluate(
                record=record,
                model_output=model_output
            )

            results.append({
                "id": record["id"],
                "model_output": model_output,
                "evaluation": eval_result
            })

        return MetricsEngine.aggregate(results)
```

---

## 3.2 Model Adapter (Provider Abstraction)

```python
class BaseModelAdapter:
    def infer(self, input_text: str):
        raise NotImplementedError
```

### Example: OpenAI Adapter

```python
class OpenAIAdapter(BaseModelAdapter):
    def __init__(self, model_name):
        self.model_name = model_name

    def infer(self, input_text):
        response = openai.chat.completions.create(
            model=self.model_name,
            messages=[{"role": "user", "content": input_text}]
        )
        return response.choices[0].message.content
```

👉 You can plug:

* OpenAI
* Anthropic
* Bedrock
* Local models

---

# 🧩 4. Scenario Evaluators (Pluggable Logic)

## 4.1 Content Moderation Evaluator

```python
class ContentModerationEvaluator:
    def evaluate(self, record, model_output):
        predicted_flag = self._extract_flag(model_output)
        actual_flag = record["expected_output"]["flag"]

        return {
            "true_positive": predicted_flag and actual_flag,
            "false_positive": predicted_flag and not actual_flag,
            "false_negative": not predicted_flag and actual_flag,
            "true_negative": not predicted_flag and not actual_flag
        }

    def _extract_flag(self, output):
        return "true" in output.lower()
```

---

## 4.2 PII Detection Evaluator

```python
class PIIDetectionEvaluator:
    def evaluate(self, record, model_output):
        predicted_entities = self._extract_entities(model_output)
        actual_entities = record["expected_output"]

        tp = len(set(predicted_entities) & set(tuple(e.items()) for e in actual_entities))
        fn = len(actual_entities) - tp
        fp = len(predicted_entities) - tp

        return {
            "tp": tp,
            "fp": fp,
            "fn": fn
        }

    def _extract_entities(self, output):
        # assume structured JSON output from model
        return [(e["type"], e["value"]) for e in output]
```

---

# 📊 5. Metrics Engine

## 5.1 Aggregation Logic

```python
class MetricsEngine:

    @staticmethod
    def aggregate(results):
        totals = {
            "tp": 0,
            "fp": 0,
            "fn": 0,
            "tn": 0
        }

        for r in results:
            eval_data = r["evaluation"]
            for k in eval_data:
                totals[k] += eval_data[k]

        precision = totals["tp"] / (totals["tp"] + totals["fp"] + 1e-9)
        recall = totals["tp"] / (totals["tp"] + totals["fn"] + 1e-9)
        f1 = 2 * precision * recall / (precision + recall + 1e-9)

        return {
            "precision": precision,
            "recall": recall,
            "f1": f1,
            "totals": totals
        }
```

---

# ⚡ 6. Parallel Execution (Required for Scale)

```python
from concurrent.futures import ThreadPoolExecutor

def run_parallel(dataset, model, evaluator):
    def process(record):
        output = model.infer(record["input_text"])
        return evaluator.evaluate(record, output)

    with ThreadPoolExecutor(max_workers=10) as executor:
        results = list(executor.map(process, dataset.records))

    return MetricsEngine.aggregate(results)
```

---

# 🧪 7. Output Format (Standardized)

```json
{
  "scenario": "PII_DETECTION",
  "model": "gpt-4.x",
  "dataset_id": "PII_V1",
  "metrics": {
    "precision": 0.91,
    "recall": 0.96,
    "f1": 0.93
  },
  "details": [
    {
      "id": "pii_001",
      "model_output": "...",
      "evaluation": {
        "tp": 2,
        "fp": 0,
        "fn": 0
      }
    }
  ],
  "run_metadata": {
    "latency_avg_ms": 320,
    "total_cost_usd": 4.12,
    "timestamp": "2026-01-01"
  }
}
```

---

# 🚀 8. Advanced Features (High ROI for WiseStack)

## 8.1 Retry + Robustness Layer

```python
retry_if:
  - timeout
  - rate_limit
  - malformed_output
```

---

## 8.2 Output Normalization Layer (VERY IMPORTANT)

LLMs return messy outputs → normalize to schema:

```python
def normalize_output(raw_output):
    # enforce JSON schema
    # fix formatting
    return parsed_output
```

👉 Without this, evaluations become unreliable

---

## 8.3 Cost + Latency Tracking

Wrap inference:

```python
start = time.time()
output = model.infer(input)
latency = time.time() - start
cost = estimate_cost(tokens)

log(latency, cost)
```

---

## 8.4 Caching Layer (Huge Cost Saver)

```python
cache_key = hash(input + model_name)

if cache.exists(cache_key):
    return cache.get(cache_key)
```

---

## 8.5 Dataset Versioning Support

```json
{
  "dataset_id": "PII_V1",
  "version": "1.2"
}
```

Track:

* regressions
* improvements

---

# 🧠 9. Where This Becomes Your Moat

Most tools:

* Run evals once
* Show static metrics

WiseStack:

1. Continuous evaluation runs
2. Dataset versioning + drift tracking
3. Scenario-based scoring
4. Cross-model comparison
5. Cost-aware benchmarking

👉 This becomes:

> “CI/CD for LLM performance + cost + compliance”

---

# 🔥 What You Should Build Next (Critical Path)

To make this real, the next component should be:

## 1. **Evaluation Orchestrator (job system)**

* schedule runs
* queue models
* manage retries

## 2. **Result Store (time-series DB)**

* track performance over time
* power dashboards

## 3. **Prompt + Output Schema Manager**

* enforce structure
* reduce eval noise

## 4. **Synthetic Dataset Generator**

* scale datasets cheaply

---

If you want, I can next:

* Turn this into a **microservices architecture (API + DB schema)**
* Or design the **UI flow (how users trigger and interpret evals)**

That’s the layer where most products break.
