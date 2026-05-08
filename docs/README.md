# WiseStackAI — Documentation

**Start here** when you're the single engineer building and managing this product. Use this page to re-orient quickly after a context switch or time away.

---

## 1. What to read first

- **Always:** [00-llm-context/system-summary.md](00-llm-context/system-summary.md), then [00-llm-context/coding-standards.md](00-llm-context/coding-standards.md).
- **Product orientation:** [00_-requirements/product-requirements-document.md](00_-requirements/product-requirements-document.md) and [00-llm-context/project-brief.md](00-llm-context/project-brief.md).
- **Evaluation architecture:** [02-architecture/05-eval-pipeline.md](02-architecture/05-eval-pipeline.md); build sequence in [tasks/eval-implementation-plan.md](../tasks/eval-implementation-plan.md) and [tasks/eval-phased-implementation-plan.md](../tasks/eval-phased-implementation-plan.md).
- **After time away:** Add [00-llm-context/main-modules-summary.md](00-llm-context/main-modules-summary.md) and the **one module** you are touching: `03-modules/<module>/module-context.md` and `03-modules/<module>/implementation-status.md`.

---

## 2. How to pick the next task

- Check **implementation-status.md** in `03-modules/` for "Gaps" and "Partially supported" — pick one module or one use case to advance.
- Or use the project plan in **04-project-plan/**.

---

## 3. What to attach for that task

See the **"Context by task"** section in [00-llm-context/system-summary.md](00-llm-context/system-summary.md) (or [00-llm-context/context-guide.md](00-llm-context/context-guide.md) if it exists).

**Summary:**

- **Any codegen:** Always attach `system-summary.md`, `coding-standards.md`.
- **Module work:** Also attach `03-modules/<module>/module-context.md` and the **tier excerpt** for that module from `00-product/use-cases/` (e.g. `tier1.md`, `tier2.md`) per the module → spec map in [00-product/use-cases/README.md](00-product/use-cases/README.md).
- **SYS-x work:** Also attach the relevant section of `01-platform/use-cases-system.md`.

---

## 4. Where code lives

- **Shared:** `src/lib/` (db, auth, middleware), `src/components/ui/`. Use for DB connection, auth client, RBAC helpers, audit logger, shared UI, email/notification client.
- **Module:** `src/lib/modules/<module>/`, `src/pages/api/...` for that module. Domain logic, repositories, and API routes for a capability live here.
- **Rule:** Change only the **target module** plus shared layers when the task explicitly requires it.
