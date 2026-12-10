# Runbook: <workflow>

Keep this to about 80 lines. Link to deeper docs instead of repeating them.
Write every path from the repository root in backticks; `pnpm test:run` checks that they exist.

## What and when

Two lines: what the workflow does, who triggers it, and which permission it needs.

## Code path

1. `path/to/entry` (UI or route) — what happens here.
2. `path/to/service.ts` `functionName` — what it does.
3. Where it leaves the control plane (execution plane, Stripe, email), and how the result comes back.

## Data

| Collection or key | Read or written | Notes |
| --- | --- | --- |

## Settings

Environment variables, feature flags, limits and config keys that change the behavior.

## Test it

- Unit: `npx vitest run <path>`
- E2E: `pnpm test:e2e <spec>`
- Manual (local): 3–5 steps, with the result to expect.

## Debug it

- `mongosh` queries, admin pages and log lines to check, in the order you'd check them.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |

## Undo

How to reverse it, or "Can't be undone".
