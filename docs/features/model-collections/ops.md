# Operations: Model collections

## Trigger

A member opens `/app/registry?tab=collections`. Legacy `/app/collections` redirects there.

## Schedule

None.

## Cancel

None. Create, update, and delete are request-scoped.

## Failures

A missing catalog id fails resolution for that member and does not delete the list. Shared read-only links use `/app/collections/shared/:token`.
