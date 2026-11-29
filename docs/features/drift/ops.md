# Operations: Drift

## Trigger

`scanWatchedApprovedModels` runs at the end of a registry refresh with `trigger: "registry_refresh"`. `drift-scheduler` also takes a daily or weekly lease and then scans.

A member can re-evaluate one alert.

## Schedule

Daily or weekly, from `drift-scheduler`. The lease stops overlapping runs.

## Cancel

No cancel for a scan. A functional benchmark it starts is cancelled through the benchmarks feature.

## Failures

A scan error after ingest is logged and does not fail the refresh job. Alert state stays on `driftAlerts`. A functional check that exceeds `maxCreditsPerRun` does not start the benchmark.
