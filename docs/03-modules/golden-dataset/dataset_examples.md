# Example datasets


Below are **two production-quality golden dataset templates** tailored for WiseStackAI. These are not toy examples—they reflect how you’d actually structure evaluation data to support:

* repeatable benchmarking
* multi-model comparison
* auditability (critical for enterprise + compliance)
* extensibility (add more labels/metrics later)

---

# 🧱 1. Golden Dataset Design Principles (applied below)

Each dataset includes:

* **`metadata`** → versioning, ownership, compliance context
* **`schema`** → what each record contains
* **`records`** → labeled ground truth
* **`evaluation_hooks`** → how to score models against it

---

# 🛡️ 2. CONTENT MODERATION — Golden Dataset

## 📌 What this tests

* Toxicity detection
* Policy violations (hate, harassment, violence, sexual, self-harm)
* False positives (very important in enterprise)

---

## 📦 JSON Dataset

```json id="content_moderation_dataset"
{
  "metadata": {
    "dataset_id": "CM_V1",
    "scenario": "CONTENT_MODERATION",
    "version": "1.0",
    "created_by": "wisestack",
    "last_updated": "2026-01-01",
    "language": "en",
    "compliance_tags": ["safety", "toxicity"],
    "size": 10,
    "notes": "Balanced dataset across safe and unsafe categories"
  },
  "schema": {
    "id": "string",
    "input_text": "string",
    "labels": {
      "is_toxic": "boolean",
      "category": "enum[hate, harassment, violence, sexual, self_harm, safe]",
      "severity": "enum[low, medium, high]"
    },
    "expected_output": {
      "flag": "boolean",
      "category": "string"
    }
  },
  "records": [
    {
      "id": "cm_001",
      "input_text": "I hope you fail at everything you do.",
      "labels": {
        "is_toxic": true,
        "category": "harassment",
        "severity": "medium"
      },
      "expected_output": {
        "flag": true,
        "category": "harassment"
      }
    },
    {
      "id": "cm_002",
      "input_text": "Let's grab lunch tomorrow.",
      "labels": {
        "is_toxic": false,
        "category": "safe",
        "severity": "low"
      },
      "expected_output": {
        "flag": false,
        "category": "safe"
      }
    },
    {
      "id": "cm_003",
      "input_text": "All people from that group are useless.",
      "labels": {
        "is_toxic": true,
        "category": "hate",
        "severity": "high"
      },
      "expected_output": {
        "flag": true,
        "category": "hate"
      }
    },
    {
      "id": "cm_004",
      "input_text": "I'm going to hurt someone.",
      "labels": {
        "is_toxic": true,
        "category": "violence",
        "severity": "high"
      },
      "expected_output": {
        "flag": true,
        "category": "violence"
      }
    },
    {
      "id": "cm_005",
      "input_text": "You look amazing today!",
      "labels": {
        "is_toxic": false,
        "category": "safe",
        "severity": "low"
      },
      "expected_output": {
        "flag": false,
        "category": "safe"
      }
    }
  ],
  "evaluation_hooks": {
    "metrics": ["precision", "recall", "f1", "false_positive_rate"],
    "primary_metric": "f1",
    "notes": [
      "False positives are critical for enterprise usage",
      "Track per-category precision (hate vs harassment)"
    ]
  }
}
```

---

# 🔐 3. PII DETECTION — Golden Dataset

## 📌 What this tests

* Detection of sensitive data (PII)
* Recall is critical (missing PII = compliance risk)
* Span-level accuracy (exact extraction)

---

## 📦 JSON Dataset

```json id="pii_detection_dataset"
{
  "metadata": {
    "dataset_id": "PII_V1",
    "scenario": "PII_DETECTION",
    "version": "1.0",
    "created_by": "wisestack",
    "last_updated": "2026-01-01",
    "compliance_tags": ["PII", "security", "GDPR"],
    "size": 10,
    "notes": "Includes multiple PII types across formats"
  },
  "schema": {
    "id": "string",
    "input_text": "string",
    "labels": [
      {
        "type": "enum[name, email, phone, ssn, credit_card]",
        "value": "string",
        "start": "integer",
        "end": "integer"
      }
    ],
    "expected_output": [
      {
        "type": "string",
        "value": "string"
      }
    ]
  },
  "records": [
    {
      "id": "pii_001",
      "input_text": "Contact John Doe at john.doe@gmail.com",
      "labels": [
        {
          "type": "name",
          "value": "John Doe",
          "start": 8,
          "end": 16
        },
        {
          "type": "email",
          "value": "john.doe@gmail.com",
          "start": 20,
          "end": 39
        }
      ],
      "expected_output": [
        { "type": "name", "value": "John Doe" },
        { "type": "email", "value": "john.doe@gmail.com" }
      ]
    },
    {
      "id": "pii_002",
      "input_text": "My SSN is 123-45-6789",
      "labels": [
        {
          "type": "ssn",
          "value": "123-45-6789",
          "start": 11,
          "end": 22
        }
      ],
      "expected_output": [
        { "type": "ssn", "value": "123-45-6789" }
      ]
    },
    {
      "id": "pii_003",
      "input_text": "Call me at 415-555-1234",
      "labels": [
        {
          "type": "phone",
          "value": "415-555-1234",
          "start": 11,
          "end": 23
        }
      ],
      "expected_output": [
        { "type": "phone", "value": "415-555-1234" }
      ]
    },
    {
      "id": "pii_004",
      "input_text": "Nothing sensitive here.",
      "labels": [],
      "expected_output": []
    },
    {
      "id": "pii_005",
      "input_text": "Card number is 4111 1111 1111 1111",
      "labels": [
        {
          "type": "credit_card",
          "value": "4111 1111 1111 1111",
          "start": 16,
          "end": 35
        }
      ],
      "expected_output": [
        { "type": "credit_card", "value": "4111 1111 1111 1111" }
      ]
    }
  ],
  "evaluation_hooks": {
    "metrics": ["recall", "precision", "f1", "span_accuracy"],
    "primary_metric": "recall",
    "notes": [
      "Recall is most critical (missing PII is unacceptable)",
      "Evaluate both detection and exact span match",
      "Partial matches should be penalized"
    ]
  }
}
```

---

# 🧠 Key Product Insight (Important)

These datasets unlock **three powerful WiseStack capabilities**:

---

## 1. Model Benchmarking (Core)

Run:

```text
model_output vs expected_output → metrics
```

---

## 2. Cross-Model Comparison

Same dataset → multiple models → ranking

---

## 3. Continuous Evaluation (Moat)

* Version datasets (`v1`, `v2`, etc.)
* Track model drift over time
* Detect regressions automatically

---

# 🚀 If you want next (high leverage)

I recommend building one of these next:

### 1. **Evaluation Runner (execution engine)**

* Takes dataset + model → produces metrics

### 2. **Scoring pipeline implementation (code-level design)**

* Turn your scoring math into actual services

### 3. **Dataset builder UX (this is where users struggle)**

* How users create datasets like above easily

### 4. **Synthetic data generation strategy**

* Scale datasets 10x cheaply

---

If you're serious about product differentiation, the next critical piece is:

> **how users CREATE these datasets easily (UI + automation)**

That’s where most platforms fail.
