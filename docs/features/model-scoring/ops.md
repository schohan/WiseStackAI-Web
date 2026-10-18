# Operations: Model scoring

## Trigger

Superadmin opens the Scoring tab on `/app/admin/registry` and saves the profile, sets a manual boost, or asks for a recompute. A finished registry refresh also calls `recomputeAll`.

## Schedule

None of its own. Recompute rides the ingestion job.

## Cancel

None. Recompute is in-process inside the refresh worker or the admin request.

## Failures

A recompute failure during ingest is appended to the refresh run's `stats.errors` and does not mark the ingest failed. Profile validation rejects weights that do not sum to 1.
