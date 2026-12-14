# Features

A **feature** is a product capability you can explain in one sentence (benchmarks, billing, Quick Compare). A
**platform module** is shared plumbing every feature uses (auth, RBAC, audit, organizations, invites, system config,
job queue); those are documented in [`docs/03-modules/`](../03-modules/). For the user-facing tour, see the
[application feature inventory](../application-features.md).

## Where code lives

- Domain logic: `lib/features/<feature>/workflows/<workflow>/` (service, schema, repository, queue handler).
- Routes: `pages/api/` (tenant routes under `pages/api/orgs/[orgId]/`, superadmin under `pages/api/admin/`). A route
  parses input, checks access and calls the workflow.
- Pages: `pages/app/`. Components: `components/`. Migrations: `lib/db/migrations/`.
- Platform modules: `lib/modules/<module>/`.

## Feature docs

One file per feature, in the shape of [`_template.md`](_template.md).

| Feature | What it does |
| --- | --- |
| [Benchmarks](benchmarks.md) | Runs a golden dataset against models, scores and ranks them, records the decision |
| [Billing](billing.md) | Plans, Stripe subscription, credit balance and ledger, plan limits |
| [Drift](drift.md) | Watches a project's approved model for catalog changes and raises alerts |
| [FinOps](finops.md) | Cost projection from workload profiles, planning view, cost guardrails |
| [Golden datasets](golden-datasets.md) | Versioned test datasets per project |
| [Golden synthesis](golden-synthesis.md) | Drafts test cases and criteria from contexts, documents or images |
| [Model collections](model-collections.md) | Named, shareable lists of catalog models |
| [Model ingestion](model-ingestion.md) | Provider sources and registry refresh into staging |
| [Model registry](model-registry.md) | Global catalog: staged rows, live inference models, promote |
| [Model scoring](model-scoring.md) | Per-category model scores for ranking |
| [Quick Compare](quick-compare.md) | One prompt against top models, judged, with a winner |
| [Spend](spend.md) | Tenant credit spend, and provider cost for superadmins |
| [Marketing site](marketing-site.md) | Public pages, pricing, docs, auth entry points |

## Rules

- Update a feature doc in the same change as its code. Cite only paths that exist (`apps/control-plane/src/test/docs/doc-paths.test.ts`).
- New feature: copy `_template.md` to `<feature>.md` and add a row above.
- Moving code into `lib/features/<feature>/`: move one whole folder at a time, keep filenames, change only import
  paths, and leave no re-export at the old path.
