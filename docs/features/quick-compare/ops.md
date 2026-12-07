# Operations: Quick Compare

## Trigger

A member opens `/app/projects/:projectId/shortlist` and starts a run.

## Schedule

None. Each match is started by a person.

## Cancel

Platform Ops can inspect jobs at `/api/admin/ops/quick-compare-jobs`. In-flight Execution Plane work is cancelled through that admin surface when the route supports it.

## Failures

Job status is stored on `quickCompares`. A missing OpenRouter key or a disabled flag stops the run before a live call. Mock fallback remains when the OpenRouter flag is off.
