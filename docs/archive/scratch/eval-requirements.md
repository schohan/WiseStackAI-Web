# `01-architecture-buckets.md`

> **Archived 2026-12-12.** A scratch draft from when jobs ran in the Python execution plane (removed 2026-12-11). Kept for its reasoning; it does not describe the current system ([job lifecycle](../../02-architecture/05-eval-pipeline.md)).

```md id="1ht8o7"
# WiseStackAI Architecture Buckets

This document reorganizes the system into four major architectural domains:

1. Frontend/UI → TypeScript
2. Control Plane → TypeScript
3. Execution Plane → Python
4. Sandbox Runtime → Isolated Containers

The goal is:
- clear ownership boundaries
- independent deployability
- clean contracts
- scalable execution
- future extensibility

---

# 1. Frontend/UI → TypeScript

## Responsibilities

The frontend is responsible for:
- user interaction
- visualization
- dataset management
- evaluation management
- trace inspection
- metrics dashboards

The frontend must NOT:
- execute evaluations
- compute metrics
- run tools
- manage sandbox internals

---

# Recommended Stack

- astro
- svelte
- TypeScript
- Tailwind
- WebSockets/SSE for streaming

---

# Frontend Modules

## A. Dataset Management UI

### Responsibilities
- upload datasets
- validate datasets
- preview datasets
- version management

### Views
- dataset list
- dataset details
- dataset validation errors

---

## B. Evaluation Run UI

### Responsibilities
- launch evals
- monitor evals
- cancel evals
- view status

### Views
- eval run dashboard
- live progress stream

---

## C. Trace Visualization UI

### Responsibilities
- show execution traces
- render tool calls
- show arguments/results
- show timing

### Features
- expandable steps
- graph/timeline view
- filters

---

## D. Diff Viewer UI

### Responsibilities
- compare expected vs actual traces

### Features
- missing tools
- extra tools
- argument mismatches
- order mismatches

---

## E. Metrics Dashboard

### Responsibilities
- render metrics
- trend analysis
- historical comparison

### Metrics
- tool_accuracy
- completion_rate
- task_success_rate
- latency
- token usage

---

# Frontend APIs

The frontend ONLY communicates with:
- Control Plane APIs

It NEVER talks directly to:
- Python execution services
- sandbox workers

---

# Frontend Deliverables

- modular component library
- reusable trace visualization
- reusable diff viewer
- typed API client
- streaming support
```

---

# `02-control-plane.md`

```md
# Control Plane → TypeScript

## Purpose

The Control Plane orchestrates the entire platform.

It is the central coordination layer.

Responsibilities:
- authentication
- orchestration
- scheduling
- persistence
- API exposure
- lifecycle management

The Control Plane NEVER executes evaluations directly.

---

# Recommended Stack

- Node.js
- TypeScript
- Astro/Svelte
- MongoDB
- BullMQ

---

# Core Responsibilities

## A. Dataset Service

### Responsibilities
- dataset storage
- dataset versioning
- validation orchestration

### Uses
- Dataset Module interfaces

---

## B. Evaluation Orchestrator

### Responsibilities
- queue evaluation jobs
- dispatch jobs to Python execution plane
- monitor job status
- retry failed jobs

---

## C. Trace Metadata Service

### Responsibilities
- store trace metadata
- index traces
- enable querying

NOTE:
Full traces may live in object storage or separate DB.

---

## D. Metrics Aggregation

### Responsibilities
- aggregate evaluation metrics
- historical trend analysis

---

## E. API Gateway

### Responsibilities
- expose REST APIs
- expose WebSocket streams
- manage auth

---

# Queue Architecture

Recommended:
- Redis + BullMQ

Example flow:

Frontend
  ↓
Control Plane API
  ↓
Job Queue
  ↓
Python Execution Plane

---

# Control Plane MUST NOT

- run tools
- execute agents
- compute low-level evaluation logic
- execute sandboxed code

---

# Public APIs

## Dataset APIs

POST /datasets
GET /datasets
GET /datasets/{id}

---

## Eval APIs

POST /evals/run
GET /evals/{id}
GET /evals/{id}/status

---

## Trace APIs

GET /traces/{id}

---

# Persistence

Recommended:
- MongoDB
- S3-compatible object store

---

# Control Plane Deliverables

- orchestration service
- job scheduler
- API layer
- persistence layer
- streaming infrastructure
```

---

# `03-execution-plane.md`

```md
# Execution Plane → Python

## Purpose

The Execution Plane performs:
- agent execution
- tool invocation
- trace generation
- evaluation metric computation

This layer is stateless and horizontally scalable.

---

# Recommended Stack

- Python
- FastAPI
- Celery or RQ
- Pydantic
- DeepEval
- TruLens (optional)

---

# Core Responsibilities

## A. Dataset Normalization

### Responsibilities
- normalize datasets into canonical schema

NOTE:
This logic can also be shared with Control Plane.

---

## B. Evaluation Runtime

### Responsibilities
- execute eval tasks
- coordinate sandbox workers
- capture traces

---

## C. Trace Recorder

### Responsibilities
- capture:
  - tool calls
  - outputs
  - timing
  - errors

---

## D. Evaluation Engine

### Responsibilities
- compute:
  - tool_accuracy
  - completion_rate
  - task_success_rate

### Matching Modes
- ordered
- flexible
- DAG-based (future)

---

## E. Framework Adapters

### Responsibilities
- DeepEval integration
- TruLens integration
- LangSmith trace ingestion

Adapters must be optional.

---

# Execution Plane MUST NOT

- manage frontend state
- own authentication
- directly expose user-facing APIs

---

# Public Interfaces

POST /internal/eval/run
POST /internal/eval/cancel
GET /internal/eval/status/{id}

---

# Execution Plane Deliverables

- evaluation runtime
- metric engine
- framework adapters
- trace processor
- orchestration hooks
```

---

# `04-sandbox-runtime.md`

```md
# Sandbox Runtime → Isolated Containers

## Purpose

Sandbox Runtime provides isolated execution environments for:
- agent runs
- tool execution
- deterministic evaluation

The sandbox is disposable and ephemeral.

---

# Recommended Runtime

- Docker
- Kubernetes Jobs (future)

---

# Core Principles

## Isolation

Sandbox MUST isolate:
- filesystem
- processes
- network
- memory
- CPU

---

## Determinism

Sandbox SHOULD support:
- fixed seeds
- replayable runs
- mocked tools

---

## Security

Sandbox MUST:
- disable privileged mode
- limit network access
- limit memory/CPU
- prevent host filesystem access

---

# Sandbox Lifecycle

Execution Plane
    ↓
Spawn Sandbox
    ↓
Inject Tools + Task
    ↓
Execute Agent
    ↓
Stream Trace Events
    ↓
Destroy Sandbox

---

# Sandbox Responsibilities

## A. Agent Execution

Run:
- LangChain agents
- OpenAI agents
- custom agents

---

## B. Tool Injection

Support:
- mock tools
- real tools
- hybrid tools

---

## C. Trace Streaming

Stream:
- tool calls
- outputs
- logs
- failures

---

# Sandbox MUST NOT

- store persistent state
- compute aggregate metrics
- expose public APIs

---

# Sandbox Deliverables

- ephemeral worker runtime
- secure execution environment
- trace event producer
```

---

# `05-cross-service-json-schemas.md`

````md
# Cross-Service JSON Schemas

This document defines message contracts between:

- TypeScript Control Plane
- Python Execution Plane
- Sandbox Runtime

These schemas are transport-agnostic.

They may be used over:
- REST
- gRPC
- queues
- WebSockets

---

# 1. Eval Run Request

## Control Plane → Execution Plane

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "EvalRunRequest",
  "type": "object",
  "required": [
    "run_id",
    "dataset",
    "agent_config"
  ],
  "properties": {
    "run_id": {
      "type": "string"
    },

    "dataset": {
      "type": "object"
    },

    "agent_config": {
      "type": "object"
    },

    "eval_config": {
      "type": "object",
      "properties": {
        "matching_mode": {
          "type": "string",
          "enum": [
            "ordered",
            "flexible",
            "dag"
          ]
        },

        "timeout_seconds": {
          "type": "integer"
        },

        "max_retries": {
          "type": "integer"
        }
      }
    }
  }
}
````

---

# 2. Execution Status Update

## Execution Plane → Control Plane

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ExecutionStatusUpdate",
  "type": "object",

  "required": [
    "run_id",
    "status"
  ],

  "properties": {
    "run_id": {
      "type": "string"
    },

    "status": {
      "type": "string",
      "enum": [
        "queued",
        "running",
        "completed",
        "failed",
        "cancelled"
      ]
    },

    "progress": {
      "type": "number"
    },

    "message": {
      "type": "string"
    },

    "timestamp": {
      "type": "string"
    }
  }
}
```

---

# 3. Trace Event Schema

## Sandbox Runtime → Execution Plane

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "TraceEvent",
  "type": "object",

  "required": [
    "run_id",
    "event_type",
    "timestamp"
  ],

  "properties": {
    "run_id": {
      "type": "string"
    },

    "event_type": {
      "type": "string",
      "enum": [
        "tool_call",
        "tool_result",
        "agent_message",
        "error",
        "state_update"
      ]
    },

    "timestamp": {
      "type": "string"
    },

    "payload": {
      "type": "object"
    }
  }
}
```

---

# 4. Tool Call Event Payload

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ToolCallPayload",
  "type": "object",

  "required": [
    "tool_name",
    "arguments"
  ],

  "properties": {
    "tool_name": {
      "type": "string"
    },

    "arguments": {
      "type": "object"
    },

    "call_id": {
      "type": "string"
    }
  }
}
```

---

# 5. Tool Result Event Payload

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ToolResultPayload",
  "type": "object",

  "required": [
    "tool_name",
    "result"
  ],

  "properties": {
    "tool_name": {
      "type": "string"
    },

    "result": {
      "type": "object"
    },

    "success": {
      "type": "boolean"
    },

    "duration_ms": {
      "type": "number"
    }
  }
}
```

---

# 6. Evaluation Result Schema

## Execution Plane → Control Plane

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "EvaluationResult",
  "type": "object",

  "required": [
    "run_id",
    "metrics",
    "status"
  ],

  "properties": {
    "run_id": {
      "type": "string"
    },

    "status": {
      "type": "string"
    },

    "metrics": {
      "type": "object",
      "properties": {
        "tool_accuracy": {
          "type": "number"
        },

        "completion_rate": {
          "type": "number"
        },

        "task_success_rate": {
          "type": "number"
        }
      }
    },

    "summary": {
      "type": "object"
    },

    "trace_id": {
      "type": "string"
    }
  }
}
```

---

# 7. Sandbox Spawn Request

## Execution Plane → Sandbox Runtime

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "SandboxSpawnRequest",
  "type": "object",

  "required": [
    "sandbox_id",
    "agent_config",
    "task"
  ],

  "properties": {
    "sandbox_id": {
      "type": "string"
    },

    "agent_config": {
      "type": "object"
    },

    "task": {
      "type": "object"
    },

    "tool_registry": {
      "type": "array"
    },

    "limits": {
      "type": "object",
      "properties": {
        "memory_mb": {
          "type": "integer"
        },

        "cpu_limit": {
          "type": "number"
        },

        "timeout_seconds": {
          "type": "integer"
        }
      }
    }
  }
}
```
