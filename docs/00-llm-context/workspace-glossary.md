# Workspace glossary

Product and engineering terminology for **workspaces** in WiseStackAI.

## Workspace (scenario workspace)

A **workspace** is the org’s living record for one **application scenario**: requirements, shortlist, evaluation history, production model choice (`validatedSelection`), and optional **drift watch**.

- **Persistence:** `presets` collection document with non-empty `scenarioId`
- **UI routes:** `/app/find`, `/app/find/[workspaceId]/candidates`, `evaluate`, `saved`
- **Not a workspace:** presets without `scenarioId` (legacy requirement-only profiles) — excluded from workspace lists and dashboard counts

See also: [ui-flow-for-evaluation.md](../03-modules/evaluation/ui-flow-for-evaluation.md).

## Scenario

Catalog entry from `GET /api/orgs/:orgId/evaluation-scenarios` (~60 evaluation types). Starting a scenario creates or reopens a workspace for that `scenarioId`.

## Evaluation

Run stored in `evaluations`, linked via `presetId` (workspace id). Accepting a winner updates `validatedSelection` on the workspace.

## Progress stages

| Stage | Meaning |
| --- | --- |
| Discovering | No shortlist yet |
| Shortlisted | `shortlistedModelIds` set |
| Evaluated | `lastEvaluationId` set |
| Saved | `validatedSelection` set |
| Monitoring | Saved + `driftWatch.enabled` |

## Project (team container)

**Project** is a separate concept: team-scoped folder for presets, datasets, and evaluations (`projects` collection). Do not call projects “workspaces” in the UI.

## Code references

| Concept | Type / module |
| --- | --- |
| UI type | `ScenarioWorkspace` in `src/lib/find/types.ts` |
| List filter | `listWorkspaces()` → presets with `scenarioId` |
| Stats | `computeWorkspaceStats()` in `src/lib/find/workspace-stats.ts` |
| Dashboard API | `stats.workspaces` on `GET /api/orgs/:orgId/dashboard` |
