# Feature: Model matcher

## Purpose

Runs a workspace bake-off: rank catalog models for a prompt, collect judgments, and record a winner.

## Non-goals

- Catalog scores are model scoring. Matcher reads them and adds pairwise judgments.
- Full dataset evaluations are the evaluations feature.
- The Execution Plane HTTP client stays in `apps/control-plane/src/lib/modules/model-matcher-backend-client/`.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Matcher | A member starts a match from a workspace | A `modelMatchers` job stores the shortlist, judgments, and optional winner | `apps/control-plane/src/lib/features/model-matcher/workflows/matcher/` | [spec](workflows/matcher/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model scoring | Preview ranking and `enableModelMatcher`. |
| Model ingestion | Supplies credentials resolved for a live OpenRouter run. |
| Evaluations | A winner can be written onto an evaluation shortlist. |
| Billing | Live runs spend credits. |

## Status

Moved.
