# Feature: <name>

## Purpose

One sentence: what this feature does for an operator.

## Non-goals

What this feature does not own. Name the neighbor that does own it.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| <workflow> | Who or what starts it | What is true when it finishes | `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/` | [spec](workflows/<workflow>/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| <module or feature> | What this feature calls, or what calls it |

## Status

`Not started` or `Moved`. Moved means the code folder matches this dossier.
