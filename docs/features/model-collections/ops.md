# Operations: Model collections

## Trigger

A member opens **Model Collections** at `/app/collections`. Legacy `/app/registry?tab=collections` redirects there.

## Schedule

None.

## Cancel

None. Create, update, and delete are request-scoped.

## Failures

A missing catalog id fails resolution for that member and does not delete the list. Shared read-only links use `/app/collections/shared/:token`.
