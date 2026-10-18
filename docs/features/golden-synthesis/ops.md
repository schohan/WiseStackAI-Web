# Operations: Golden synthesis

## Trigger

A member starts a job from dataset intake. Superadmin watches `/app/admin/ops` synthesis tab.

## Schedule

None. Each job is started by a person.

## Cancel

Tenant cancel uses `dataset.create`. Superadmin cancel is `POST /api/admin/ops/synthesis-jobs/:jobId?action=cancel`, which also cancels the Execution Plane job.

## Failures

Status and error are stored on `goldenSynthesisJobs`. A failed job does not create a dataset. Commit is the only step that writes a golden dataset.
