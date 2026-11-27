# Workflow: <name>

## Trigger and actor

Who starts it, and the entry point (screen, API, or schedule).

## Steps

1. First step, in the order the code runs.

## Invariants

- A rule the workflow must keep true.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/...` | What it does |

Write "none" when the workflow has no HTTP route.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/<file>.ts` | What this file is responsible for |
| `apps/control-plane/src/pages/api/...` | Route. Stays under `apps/control-plane/src/pages/` |
