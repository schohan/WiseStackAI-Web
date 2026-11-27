# Workflow: Watch

## Trigger and actor

The refresh worker or the scheduler starts a scan. A member with `drift.view` reads alerts. A member with `drift.configure` and `evaluation.run` re-evaluates.

## Steps

1. Diff the catalog against `driftWatchSnapshots`.
2. Write price or quality alerts.
3. When functional alerts are enabled, pick a similar model and submit an evaluation under the credit cap.
4. Re-evaluate from an alert creates an evaluation and stores its id on the alert.

## Invariants

- A scan reads registry metadata. It does not deduct recurring evaluation credits by itself. The functional runner does, under the configured cap.
- Alerts are org-scoped.
- Config changes require `org.manage`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/drift/config` | Read config |
| PUT | `/api/orgs/:orgId/drift/config` | Update config |
| GET | `/api/orgs/:orgId/drift/alerts` | List alerts |
| GET | `/api/orgs/:orgId/drift/alerts/:alertId` | Alert detail |
| PUT | `/api/orgs/:orgId/drift/alerts/:alertId` | Update alert status |
| POST | `/api/orgs/:orgId/drift/alerts/:alertId/re-evaluate` | Start a re-evaluation |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift.service.ts` | Alert lifecycle and re-evaluate |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift.schema.ts` | Alerts, config, snapshots |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scanner.ts` | Registry diff |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scheduler.ts` | Daily or weekly lease |
| `apps/control-plane/src/lib/features/drift/workflows/watch/drift-functional-runner.ts` | Functional check via evaluations |
| `apps/control-plane/src/pages/api/orgs/[orgId]/drift/` | Routes. Stay under `apps/control-plane/src/pages/` |
