# WiseStackAI — Documentation

> **Operating or debugging the app?** Start at [runbooks/](runbooks/README.md): one page per workflow, with the code path, how to test it and how to debug it.

## Contents

- [What to read first](#1-what-to-read-first)
- [Docs map](#2-docs-map)
- [How to pick the next task](#3-how-to-pick-the-next-task)
- [What to attach for that task](#4-what-to-attach-for-that-task)
- [Where code lives](#5-where-code-lives)
- [All documentation files](file-index.md)
- **Current application** — [feature inventory](application-features.md) and [production readiness](production-readiness.md).
- **Onboarding** — [product workflow and runtime diagrams](02-architecture/arch-diagram.md).
- **Maintenance** — [code navigation diagram](02-architecture/code-navigation.md), [runtime containers](02-architecture/02-containers.md), [job lifecycle](02-architecture/05-eval-pipeline.md), [benchmark scoring](02-architecture/07-benchmark-scoring.md), and [datasets, task types and criteria](02-architecture/08-datasets-and-criteria.md).
- **Operations** — [local setup, deployment boundaries, and stuck-job triage](02-architecture/04-infrastructure.md), plus [Platform Ops](00-product/platform-ops.md).

Requirements, plans, research, and historical discussions provide design context. Use the architecture walkthrough and feature guides for the runtime behavior described here.

---

## 1. What to read first

- **Always:** [00-llm-context/system-summary.md](00-llm-context/system-summary.md), then [00-llm-context/coding-standards.md](00-llm-context/coding-standards.md).
- **New multi-tenant SaaS (separate repo):** personal skill `multi-tenant-saas` at `~/.cursor/skills/multi-tenant-saas/SKILL.md`. Invoke that skill when scaffolding a new product. It does not apply to feature work in this repository.
- **Executive product:** [00_-requirements/product-requirements-document.md](00_-requirements/product-requirements-document.md) and [00-llm-context/project-brief.md](00-llm-context/project-brief.md).
- **Web vs backend workflow split:** [00_-requirements/requirement-summary.md](00_-requirements/requirement-summary.md).
- **Canonical product behavior:** [00-product/problem.md](00-product/problem.md), [00-product/personas.md](00-product/personas.md), [00-product/user-stories-by-module.md](00-product/user-stories-by-module.md), [00-product/system-use-cases.md](00-product/system-use-cases.md), [00-product/e2e-test-scenarios.md](00-product/e2e-test-scenarios.md).
- **Feature specs:** [00-product/golden-synthesis.md](00-product/golden-synthesis.md) (UC-1.12), [00-product/platform-ops.md](00-product/platform-ops.md) (UC-0.6).
- **Benchmark architecture:** [02-architecture/05-eval-pipeline.md](02-architecture/05-eval-pipeline.md) (job transport), [02-architecture/07-benchmark-scoring.md](02-architecture/07-benchmark-scoring.md) (scoring, judge metrics, ranking) and [02-architecture/08-datasets-and-criteria.md](02-architecture/08-datasets-and-criteria.md) (task types, criteria, synthesis).
- **External agent access (MCP, REST docs, DNS-AID, ANS):** [02-architecture/06-external-agent-access.md](02-architecture/06-external-agent-access.md); build sequence in [docs/plans/agent-access-implementation-plan.md](plans/agent-access-implementation-plan.md); ANS ops checklist in [02-architecture/ans-registration-checklist.md](02-architecture/ans-registration-checklist.md).
- **After time away:** Add [00-llm-context/main-modules-summary.md](00-llm-context/main-modules-summary.md). For a product capability, open [features/README.md](features/README.md) and that feature's dossier. For a platform module, open `03-modules/<module>/module-context.md` and `implementation-status.md`. For projects, datasets and benchmarks, start with [application-features.md](application-features.md). Saved prompts (UC-1.14, per project at `/app/projects/:id/prompt`): [03-modules/prompts/module-context.md](03-modules/prompts/module-context.md).

---

## 2. Docs map

Live folders only. Skip `archive/`, `chat-history/`, `scratch/`, and `research/` unless you need historical or research context.

| Folder | What it is |
| --- | --- |
| [00-llm-context/](00-llm-context/) | Agent/engineer orientation: system summary, coding standards, module index |
| [00-product/](00-product/) | Canonical product behavior: problem, personas, user stories, SYS use cases, e2e, golden synthesis, Platform Ops |
| [00_-requirements/](00_-requirements/) | PRD and developer requirement summary (web vs backend split) |
| [02-architecture/](02-architecture/) | C4 diagrams, the eval pipeline (Control Plane vs Execution Plane), benchmark scoring, datasets and criteria, and [external agent access](02-architecture/06-external-agent-access.md) |
| [03-modules/](03-modules/) | Per-module context and implementation status, including **golden-synthesis**. Gaps: [unimplemented-modules.md](03-modules/unimplemented-modules.md) |
| [features/](features/) | Product capabilities grouped by feature, then workflow. Template: [_template/](features/_template/). Queue: [features/README.md](features/README.md) |
| [04-marketing-website/](04-marketing-website/) | Public marketing site |
| [00-prompts/](00-prompts/) | Doc/codegen prompt helpers |
| [plans/](plans/) | Implementation plans, checklists, and lessons learned |

---

## 3. How to pick the next task

- Check **implementation-status.md** in `03-modules/` for "Gaps" and "Partially supported" — pick one module or one use case to advance.
- Scan [03-modules/unimplemented-modules.md](03-modules/unimplemented-modules.md) for designed-but-unbuilt modules.
- Or use the current plan in [docs/plans/todo.md](plans/todo.md) (external agent access: [agent-access-implementation-plan.md](plans/agent-access-implementation-plan.md)).

---

## 4. What to attach for that task

See the **"Context by task"** section in [00-llm-context/system-summary.md](00-llm-context/system-summary.md).

**Summary:**

- **Any codegen:** Always attach `system-summary.md`, `coding-standards.md`.
- **Module work:** Also attach `03-modules/<module>/module-context.md` and the relevant sections of [00-product/user-stories-by-module.md](00-product/user-stories-by-module.md) for the UC IDs that module implements.
- **SYS-x work:** Also attach the relevant section of [00-product/system-use-cases.md](00-product/system-use-cases.md).
- **Golden synthesis:** Also attach [00-product/golden-synthesis.md](00-product/golden-synthesis.md) and `03-modules/golden-synthesis/` (`module-context.md`, `implementation-status.md`). If the wire format changes, attach [contracts/README.md](../contracts/README.md).
- **Platform Ops:** Also attach [00-product/platform-ops.md](00-product/platform-ops.md) and `03-modules/admin/` (`module-context.md`, `implementation-status.md`).

---

## 5. Where code lives

- The [Control Plane](../apps/control-plane/README.md) keeps Astro routes and platform modules in its app. The [benchmarks feature](../apps/control-plane/src/lib/features/benchmarks/) groups feature UI, workflows, and tests.
- **Cross-service contracts:** canonical JSON Schemas in `contracts/`; TypeScript validators in `apps/control-plane/src/lib/modules/cross-service-contracts/`.
- The [Execution Plane](../apps/execution-plane/README.md) owns Python jobs. The [local mock](../test/support/execution-plane/README.md) uses the same HTTP surface.
- **Rule:** Change only the **target module** plus shared layers when the task explicitly requires it.


