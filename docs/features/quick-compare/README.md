# Feature: Quick Compare

## Purpose

Runs a project bake-off: rank catalog models for a prompt, collect judgments, and record a winner.

## Non-goals

- Catalog scores are model scoring. Quick Compare reads them and adds pairwise judgments.
- Full dataset benchmarks are the benchmarks feature.
- Runs are queued as `quick_compare` jobs and run by the worker (`quick-compare-job.ts`), which calls models through `apps/control-plane/src/lib/modules/model-run/`.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Quick Compare | A member starts a match from a project | A `quickCompares` job stores the shortlist, judgments, and optional winner | `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/` | [spec](workflows/quick-compare/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model scoring | Preview ranking and `enableQuickCompare`. |
| Model ingestion | Supplies credentials resolved for a live OpenRouter run. |
| Benchmarks | A winner can be written onto a benchmark shortlist. |
| Billing | Live runs spend credits. |

## Status

Moved.
