# Runbook: <task>

For a task an operator does on an environment (set up, read settings, back up), rather than a product
workflow with a code path. Product workflows use [_template.md](_template.md).
Write every path from the repository root in backticks; `pnpm test:run` checks that they exist.

One or two lines: what this task achieves and when you'd do it.

## Before you start

Access you need (server, Stripe, Atlas), and anything to do first, such as a backup.

## Steps

Numbered, one command or click each, with the result to expect. Where it differs, say what to do on a
laptop, on a server and on Cloud Run or Fargate.

## Check it

How to tell it worked.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |

## Undo

How to reverse it, or "Can't be undone".

## What's missing

What the app doesn't do yet that this task works around. Add it to `docs/plans/todo.md` too.
