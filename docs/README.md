# WiseStackAI documentation

## Start here

- [System summary](00-llm-context/system-summary.md): what the product does, how it runs, the data model and the hard rules. Then [coding standards](00-llm-context/coding-standards.md).
- [PRD v3](00-product/product-requirements-document-v3.md): the current requirements.
- [Runbooks](runbooks/README.md): [run the platform](runbooks/README.md#run-the-platform) task by task (environments, settings, tracing, logs, mock or live, backups, tenants, invoices), and one page per product workflow with its code path, how to test it and how to debug it.

## Docs map

| Folder or file | What it holds |
| --- | --- |
| [application-features.md](application-features.md) | What the app does today, page by page |
| [production-readiness.md](production-readiness.md), [release/](release/staging-acceptance.md) | Release gates and the staging acceptance checklist |
| [00-llm-context/](00-llm-context/) | System summary, coding standards, [working with LLMs](00-llm-context/working-with-llms.md), [features and modules index](00-llm-context/main-modules-summary.md) |
| [00-product/](00-product/) | Problem, personas, user stories, system use cases, e2e scenarios, PRD v3 and its gap review, golden synthesis, Platform Ops |
| [02-architecture/](02-architecture/) | [Diagrams](02-architecture/arch-diagram.md), [containers](02-architecture/02-containers.md), [operations](02-architecture/04-infrastructure.md), [job lifecycle](02-architecture/05-eval-pipeline.md), [external agent access](02-architecture/06-external-agent-access.md), [benchmark scoring](02-architecture/07-benchmark-scoring.md), [datasets and criteria](02-architecture/08-datasets-and-criteria.md), [code navigation](02-architecture/code-navigation.md) |
| [features/](features/README.md) | One page per product feature (`lib/features/`) |
| [03-modules/](03-modules/) | One page per platform module (`lib/modules/`), plus the generated [permission and flag inventory](03-modules/rbac/permission-and-flag-inventory.md) |
| [runbooks/](runbooks/README.md) | Superadmin tasks for running an environment, and product workflows, numbered |
| [project-playbook.md](project-playbook.md) | Best practices for *another* project, written for an LLM: code structure, shared UI, deployment and operations. Copy the file there; it doesn't describe this app |
| [plans/](plans/) | Current plan, lessons learned |
| [archive/](archive/) | Old requirements, prompts, research and design notes. Not maintained; do not edit |

## Where code lives

- One app, at the repository root (`src/`). It runs as web, worker and scheduler from one image (`src/runtime/main.ts`).
- Pages and API routes: `src/pages/`. Request checks: `src/lib/middleware/`.
- Product features: `src/lib/features/`. Platform modules: `src/lib/modules/`. The [index](00-llm-context/main-modules-summary.md) maps each to its doc.
- Background jobs: `src/lib/modules/job-queue/`.
- Deployment: `deploy/` ([deploy/README.md](../deploy/README.md)). Browser tests: `test/e2e/`.

## Keeping docs true

- A change to a workflow's code path, data, settings or failure modes updates its runbook and its feature or module doc in the same commit.
- When a doc and the code disagree, the code wins: fix the doc.
- Cite code paths in backticks. `src/test/docs/doc-paths.test.ts` fails when a cited file no longer exists.
- The permission and flag inventory is generated (`pnpm docs:inventory`); do not edit it by hand.
