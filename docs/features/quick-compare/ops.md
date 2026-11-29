# Operations: Quick Compare

## Trigger

A member opens `/app/workspaces/:workspaceId/quick-compare` and starts a run. Legacy `/trials` redirects here.

## Schedule

None. Each match is started by a person.

## Cancel

Platform Ops can inspect jobs at `/api/admin/ops/quick-compare-jobs`. In-flight Execution Plane work is cancelled through that admin surface when the route supports it.

## Failures

Job status is stored on `quickCompares`. A missing OpenRouter key or a disabled flag stops the run before a live call. Mock fallback remains when the OpenRouter flag is off.
