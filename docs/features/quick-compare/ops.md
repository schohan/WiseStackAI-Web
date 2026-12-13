# Operations: Quick Compare

## Trigger

A member opens `/app/projects/:projectId/shortlist` and starts a run.

## Schedule

None. Each match is started by a person.

## Cancel

Platform Ops can inspect jobs at `/api/admin/ops/quick-compare-jobs`. `POST /api/admin/ops/quick-compare-jobs/:jobId` cancels a comparison's queue job; a running worker stops within a few seconds, and the comparison's credits are refunded.

## Failures

Job status is stored on `quickCompares`. A missing OpenRouter key or a disabled flag stops the run before a live call. Mock fallback remains when the OpenRouter flag is off.
