# Operations: FinOps

## Trigger

A member opens Planning or saves a workload profile or guardrail. Selection flows call the guardrail check when an approved model or recommendation is chosen.

## Schedule

None.

## Cancel

None. Policies and overrides are request-scoped records.

## Failures

A disabled flag returns the feature-disabled error and does not write a profile or policy. A guardrail breach warns first. An override is stored. The selection is not hard-blocked by this feature.
