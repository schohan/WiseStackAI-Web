# Operations: Golden datasets

## Trigger

A member creates a dataset under `/api/orgs/:orgId/datasets` or commits a synthesis job into a new dataset.

## Schedule

None.

## Cancel

None for an upload. An in-flight synthesis job is cancelled by golden synthesis, not by this feature.

## Failures

Over-tier count or storage rejects the write. A failed parse does not create a version. Delete removes the dataset and its versions.
