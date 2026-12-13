# Feature: Benchmarks

## Purpose

Runs a dataset against selected models, scores every case, ranks the models, stores per-case results, and keeps the decision history for that run. How scoring and ranking work, with diagrams: [Benchmark scoring](../../02-architecture/07-benchmark-scoring.md).

## Non-goals

- Dataset storage is golden datasets. Synthesis of a dataset is golden synthesis.
- The job queue and worker loop stay in `apps/control-plane/src/lib/modules/job-queue/`; this feature supplies the `benchmark_run` handler.
- The scenario catalog stays in `apps/control-plane/src/lib/modules/benchmark-scenarios/`. Projects (`apps/control-plane/src/lib/modules/projects/`) own benchmarks, datasets and prompts.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Runs | A member starts or cancels a benchmark | `benchmarks` and `benchmarkResults` hold the run, progress, and scores | `apps/control-plane/src/lib/features/benchmarks/workflows/runs/` | [spec](workflows/runs/spec.md) |

Decision history is the same folder (`decision-history.service.ts`). It reads finished runs. It is not a separate module.

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Golden datasets | Supplies samples, field schema and criteria. |
| Model collections | Can supply the model list. |
| Billing | Credit guard before submitting the run. |
| Drift | May start a re-benchmark from an alert. |

## Status

Moved.
