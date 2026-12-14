# Feature: <name>

## Purpose

One or two sentences: what this feature does for a user or operator. Then a short Non-goals list naming the
feature or module that owns each excluded concern.

## Workflows

One `###` per workflow (one task a person, schedule or job starts). Give its trigger (screen, route, schedule),
numbered steps in the order the code runs, and the invariants that must stay true.

### <workflow>

Trigger: ...

Steps:

1. ...

Invariants:

- ...

## Access

The checks that actually run (permission any-of lists, `requireSuperadmin`, feature flag) and the routes they guard.

## Data

Collections written, then collections only read (name the owner of each read).

## Config and flags

Env vars, feature flags and `systemConfig` keys, with what the code does when each is unset.

## Operations

Schedule, how a run is cancelled, where failures are recorded, and the runbook in `docs/runbooks/`.

## Code map

Key files under `lib/features/<feature>/workflows/<workflow>/`, plus the route folder in `pages/api/`, pages and
components. Cite only paths that exist.

## Not built

One line per idea worth keeping that the code does not do yet.
