# Operations: Spend

## Trigger

A member opens `/app/spend`. A superadmin opens `/app/admin/spend`, or a tenant's Spend tab, which links to that page for the organization. Reports are read on request. Provider rows are written when an evaluation, model match, or prompt completion includes a provider dollar amount.

## Schedule

None. Migration `030-spend-member-and-provider-cost` backfills evaluation provider dollars once.

## Cancel

Spend has no in-flight job of its own. Cancelling an evaluation or match refunds tenant credits and does not delete the provider bill.

## Failures

A report query that fails returns `INTERNAL_ERROR` and does not write. A provider-cost upsert that fails leaves the credit charge in place. The next completion with the same `sourceKey` replaces that bill.
