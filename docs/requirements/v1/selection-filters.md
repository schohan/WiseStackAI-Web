
# AI Stack Selection Filters – Requirement Specification

## 1. Purpose & Scope

The system SHALL provide a **typed, extensible, and composable filter model** to:

* Capture **customer constraints** (hard filters)
* Capture **optimization preferences** (soft filters / weights)
* Support **use-case presets**
* Enable **provider and model ranking**

The schema MUST:

* Be **provider-agnostic**
* Support **partial specification**
* Allow **future extensibility** without breaking compatibility
* Be usable in:

  * REST APIs
  * Rules engines
  * Scoring pipelines
  * UI-driven filter builders

---

## 2. Design Principles

### 2.1 Modeling Strategy

* **Hierarchical composition**, not a single flat model
* Separate:

  * Constraints (boolean / thresholds)
  * Preferences (weights)
  * Metadata (use-case intent)
* Explicit enums for **low-entropy fields**
* Numeric ranges where applicable

---

## 3. Core Model Structure

### Top-Level Filter Object

```text
AIStackFilter
├── reliability
├── cost
├── performance
├── model_capability
├── architecture
├── security_compliance
├── observability
├── lifecycle
├── vendor
├── use_case
├── optimization_preferences
```

Each sub-object SHALL be independently optional.

---

## 4. Pydantic Model Specification

### 4.1 Common Types

```python
from enum import Enum
from typing import Optional, List, Dict
from pydantic import BaseModel, Field
```

---

### 4.2 Reliability & SLA

```python
class ReliabilityFilter(BaseModel):
    min_sla_percent: Optional[float] = Field(
        None, ge=0, le=100, description="Minimum acceptable SLA percentage"
    )
    multi_region_required: Optional[bool] = None
    enterprise_sla_required: Optional[bool] = None
    max_incidents_per_quarter: Optional[int] = None
```

---

### 4.3 Cost & Commercials

```python
class CostFilter(BaseModel):
    max_cost_per_million_tokens_usd: Optional[float] = None
    pricing_model: Optional[List[str]] = Field(
        None, description="e.g. token-based, request-based"
    )
    hard_spend_limit_supported: Optional[bool] = None
    enterprise_discount_required: Optional[bool] = None
```

---

### 4.4 Performance

```python
class PerformanceFilter(BaseModel):
    max_p95_latency_ms: Optional[int] = None
    streaming_required: Optional[bool] = None
    min_tokens_per_second: Optional[int] = None
    batch_inference_supported: Optional[bool] = None
```

---

### 4.5 Model Capability

```python
class ModelCapabilityFilter(BaseModel):
    min_context_window_tokens: Optional[int] = None
    reasoning_optimized: Optional[bool] = None
    multimodal_required: Optional[bool] = None
    supported_tasks: Optional[List[str]] = Field(
        None, description="e.g. code, rag, agents, analysis"
    )
```

---

### 4.6 Architecture & Deployment

```python
class ArchitectureFilter(BaseModel):
    private_networking_required: Optional[bool] = None
    hybrid_deployment_supported: Optional[bool] = None
    model_routing_supported: Optional[bool] = None
    vendor_lock_in_tolerance: Optional[int] = Field(
        None, ge=1, le=5, description="1 = low tolerance, 5 = high tolerance"
    )
```

---

### 4.7 Security & Compliance

```python
class SecurityComplianceFilter(BaseModel):
    zero_data_retention_required: Optional[bool] = None
    training_opt_out_required: Optional[bool] = None
    required_certifications: Optional[List[str]] = Field(
        None, description="e.g. SOC2, ISO27001, HIPAA, GDPR"
    )
```

---

### 4.8 Observability & Governance

```python
class ObservabilityFilter(BaseModel):
    per_request_tracing_required: Optional[bool] = None
    prompt_versioning_required: Optional[bool] = None
    audit_logs_required: Optional[bool] = None
```

---

### 4.9 Model Lifecycle

```python
class LifecycleFilter(BaseModel):
    min_deprecation_notice_days: Optional[int] = None
    version_pinning_required: Optional[bool] = None
    public_roadmap_required: Optional[bool] = None
```

---

### 4.10 Vendor & Ecosystem

```python
class VendorFilter(BaseModel):
    hyperscaler_backed_required: Optional[bool] = None
    min_market_maturity_score: Optional[int] = Field(
        None, ge=1, le=5
    )
```

---

### 4.11 Use Case Intent (High-Value Abstraction)

```python
class UseCaseIntent(str, Enum):
    CUSTOMER_SUPPORT = "customer_support"
    DEV_COPILOT = "dev_copilot"
    AGENTIC_AI = "agentic_ai"
    ENTERPRISE_RAG = "enterprise_rag"
    REGULATED_WORKLOAD = "regulated_workload"


class UseCaseFilter(BaseModel):
    intent: Optional[UseCaseIntent] = None
    hallucination_tolerance: Optional[int] = Field(
        None, ge=1, le=5
    )
    latency_sensitivity: Optional[int] = Field(
        None, ge=1, le=5
    )
    cost_sensitivity: Optional[int] = Field(
        None, ge=1, le=5
    )
```

---

### 4.12 Optimization Preferences (Scoring Layer)

```python
class OptimizationPreferences(BaseModel):
    reliability_weight: Optional[float] = Field(None, ge=0, le=1)
    cost_weight: Optional[float] = Field(None, ge=0, le=1)
    performance_weight: Optional[float] = Field(None, ge=0, le=1)
    security_weight: Optional[float] = Field(None, ge=0, le=1)
    model_quality_weight: Optional[float] = Field(None, ge=0, le=1)
```

---

## 5. Top-Level Aggregate Model

```python
class AIStackFilter(BaseModel):
    reliability: Optional[ReliabilityFilter] = None
    cost: Optional[CostFilter] = None
    performance: Optional[PerformanceFilter] = None
    model_capability: Optional[ModelCapabilityFilter] = None
    architecture: Optional[ArchitectureFilter] = None
    security_compliance: Optional[SecurityComplianceFilter] = None
    observability: Optional[ObservabilityFilter] = None
    lifecycle: Optional[LifecycleFilter] = None
    vendor: Optional[VendorFilter] = None
    use_case: Optional[UseCaseFilter] = None
    optimization_preferences: Optional[OptimizationPreferences] = None
```

---

## 6. Example Usage

### 6.1 API Request Example

```python
filters = AIStackFilter(
    reliability=ReliabilityFilter(
        min_sla_percent=99.95,
        multi_region_required=True
    ),
    cost=CostFilter(
        max_cost_per_million_tokens_usd=15.0,
        hard_spend_limit_supported=True
    ),
    performance=PerformanceFilter(
        max_p95_latency_ms=800,
        streaming_required=True
    ),
    model_capability=ModelCapabilityFilter(
        reasoning_optimized=True,
        min_context_window_tokens=32000,
        supported_tasks=["agents", "rag"]
    ),
    security_compliance=SecurityComplianceFilter(
        zero_data_retention_required=True,
        required_certifications=["SOC2", "ISO27001"]
    ),
    use_case=UseCaseFilter(
        intent=UseCaseIntent.AGENTIC_AI,
        hallucination_tolerance=2,
        latency_sensitivity=4
    ),
    optimization_preferences=OptimizationPreferences(
        reliability_weight=0.35,
        performance_weight=0.25,
        cost_weight=0.20,
        security_weight=0.20
    )
)
```

---

### 6.2 Downstream Processing (Illustrative)

```python
def matches_hard_constraints(provider, filters: AIStackFilter) -> bool:
    if filters.reliability and provider.sla < filters.reliability.min_sla_percent:
        return False
    if filters.security_compliance and filters.security_compliance.zero_data_retention_required:
        if not provider.zero_data_retention:
            return False
    return True
```

---

## 7. Future Extensions (Designed-In)

This schema intentionally supports:

* Multi-provider routing
* Per-model overrides
* Auto-generated presets
* Learned scoring weights
* Policy-as-code integration

---

### If you want next:

* **JSON Schema generation**
* **Preset generator (e.g., “Regulated RAG”)**
* **Scoring & ranking algorithm**
* **UI filter-builder mapping**
* **Provider/model capability catalog schema**

Say the word and I’ll go deeper in that direction.
