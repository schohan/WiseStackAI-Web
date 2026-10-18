# Operations: Model registry

## Trigger

Tenants browse `/app/registry`. Superadmins manage staged and live rows at `/app/admin/registry`.

A refresh does not promote. Promote is a separate superadmin action after staging has rows.

## Schedule

None. The catalog does not run on a clock. Refresh schedule is model ingestion.

## Cancel

None. Promote and demote are request-scoped writes.

## Failures

Promote validation failures stay on the staged row and do not change `inferenceModels`. Deprecated live models stay visible for history and are excluded from new selection.
