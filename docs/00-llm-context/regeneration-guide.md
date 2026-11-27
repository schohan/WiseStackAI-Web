# WiseStackAI — Regeneration Guide

> How to safely regenerate, update, or replace module code after weeks or months away from the codebase. This guide prevents knowledge loss and ensures consistency when using LLMs for ongoing development.

---

## Before You Touch Any Code

**When returning after time away:** read system-summary, main-modules-summary, then the one place you are touching. For a product capability, open `docs/features/<feature>/README.md` (index: `docs/features/README.md`). For a platform module, open module-context + implementation-status. Also read the relevant slice of `docs/00-product/user-stories-by-module.md` (and `system-use-cases.md` for SYS-x).

Read these files in this order. Total time: 10–15 minutes.

| Step | File | Why |
| --- | --- | --- |
| 1 | `docs/00-llm-context/system-summary.md` | Recall the product, stack, architecture, and module map |
| 2 | `docs/00-llm-context/main-modules-summary.md` | Understand current module boundaries, status, and dependencies |
| 3 | `docs/00-llm-context/coding-standards.md` | Refresh the patterns and conventions before generating code |
| 4 | `docs/features/<feature>/README.md`, or `docs/03-modules/<module>/module-context.md` | Feature dossier for a product capability. Module context for a platform module |
| 5 | The relevant section of `docs/00-product/user-stories-by-module.md` and/or `docs/00-product/system-use-cases.md` | Understand the feature requirements and business rules |

---

## Regeneration Scenarios

### Scenario 1: Add a New Module

**When:** A new system use case or application feature needs its own module.

**Steps:**

1. **Define the module context.** Create `docs/03-modules/<module>/module-context.md` using Template 7 from `prompt-templates.md`. Define responsibility, public API, collections, dependencies, permissions, and invariants.

2. **Generate the code.** Use Template 1 from `prompt-templates.md`. Attach `system-summary.md`, `coding-standards.md`, and the new `module-context.md`.

3. **Wire up routes.** Generated API routes go in `apps/control-plane/src/pages/api/`. Verify the file-based routing matches the paths defined in the module context.

4. **Update `main-modules-summary.md`.** Add the new module to the module index table and add a detail section. Change status from "Planned" to "Implemented".

5. **Test.** Generate tests using Template 4 from `prompt-templates.md`.

---

### Scenario 2: Modify an Existing Module

**When:** A feature needs to change — new field, new endpoint, changed business rule.

**Steps:**

1. **Read the module context.** Open `docs/03-modules/<module>/module-context.md`. Understand current API, invariants, and dependencies.

2. **Read the existing code.** Attach the source files to your LLM prompt so it sees the current implementation.

3. **Generate the change.** Use Template 5 from `prompt-templates.md`. Be explicit about current vs. desired behavior.

4. **Update the module context.** If the public API, collections, permissions, or invariants changed, update `module-context.md`.

5. **Update `main-modules-summary.md`** if the module's route paths, collections, or dependencies changed.

6. **Run existing tests.** Ensure nothing broke. Add new tests for the changed behavior.

---

### Scenario 3: Regenerate a Module from Scratch

**When:** The implementation has drifted too far from the design, or a major refactor is needed.

**Steps:**

1. **Preserve the module context.** The `module-context.md` is the source of truth. Do NOT regenerate it — update it first if the design has changed.

2. **Snapshot the current code** (git commit or branch) so you can diff later.

3. **Regenerate.** Use Template 1 from `prompt-templates.md` with the updated `module-context.md`. This produces a clean implementation from the context.

4. **Diff against the snapshot.** Review what changed. Ensure no business logic was lost.

5. **Migrate data if needed.** If the schema changed, write a migration using Template 6 from `prompt-templates.md`.

6. **Run all tests.** Both module tests and integration tests.

---

### Scenario 4: Upgrade a Dependency

**When:** Astro, Svelte, Better Auth, MongoDB driver, or another dependency gets a major version bump.

**Steps:**

1. **Read the migration guide** for the dependency (check release notes, changelog).

2. **Update `system-summary.md`** with the new version number.

3. **Update `coding-standards.md`** if API patterns changed (e.g., a new Svelte rune, a changed Astro API).

4. **Identify affected modules.** Use `main-modules-summary.md` to find modules that use the upgraded dependency.

5. **Regenerate affected code** using the updated context files. LLMs will follow the new patterns from the updated standards.

6. **Run all tests.**

---

## What to Update and When

| Event | Update `system-summary.md` | Update `main-modules-summary.md` | Update `coding-standards.md` | Update `module-context.md` |
| --- | :---: | :---: | :---: | :---: |
| New module added | — | Yes (add entry **and set Status to match code**) | — | Yes (create) |
| Module API changed | — | Yes (if routes/collections changed) | — | Yes |
| New dependency | Yes (tech stack table) | — | Maybe (if patterns change) | — |
| Dependency upgraded | Yes (version) | — | Maybe (if API changed) | — |
| New business rule | — | — | — | Yes (invariants) |
| Architecture change | Yes | Maybe | Maybe | Maybe |
| New coding pattern adopted | — | — | Yes | — |
| New persona or use case | — | Maybe (if new module needed) | — | — |

---

## Module Context Is the Contract

The most important rule for long-term maintenance:

> If a module's `module-context.md` is accurate, the code can always be regenerated. If the context is stale, regenerated code will be wrong.

**Keep module context files up to date.** They are more important than the code itself.

### What belongs in module-context.md

- **Responsibility:** What the module does (one sentence).
- **Public API:** Every route with method, path, input, and output.
- **Collections:** Every collection the module reads or writes.
- **Dependencies:** Other modules or external services it calls.
- **Permissions:** Every permission it checks.
- **Invariants:** Business rules that must always hold (uniqueness, limits, ordering).
- **Key files:** Main source files with one-line descriptions.

### What does NOT belong in module-context.md

- Implementation details (algorithm steps, internal data structures).
- Framework-specific code patterns (those go in `coding-standards.md`).
- Deployment or infrastructure concerns (those go in `02-architecture/`).

---

## Quarterly Maintenance Checklist

Run through this every 3 months (or when returning to the project after a break):

- [ ] `system-summary.md` — Tech stack versions still accurate? Any new external services?
- [ ] `main-modules-summary.md` — Module statuses match code (Implemented / Partial / Planned / Phase A)? Any new modules to add? Any deprecated?
- [ ] `coding-standards.md` — Any new patterns adopted? Any old patterns deprecated?
- [ ] `docs/03-modules/*/module-context.md` — For each implemented module: does the context match the code?
- [ ] `docs/00-product/user-stories-by-module.md` — Any new UCs or stories added? Priorities shifted?
- [ ] `docs/00-product/system-use-cases.md` — Any system use cases completed or changed?

---

## Anti-Patterns

| Do not | Why | Instead |
| --- | --- | --- |
| Regenerate the entire codebase at once | Risk of losing business logic, edge cases, and bug fixes | Regenerate one module at a time |
| Skip reading the context files | LLM will generate code that doesn't match the architecture | Always read system-summary + module-context first |
| Let module-context.md go stale | Regenerated code will be wrong | Update context immediately when the API or invariants change |
| Generate code without coding-standards.md | Style will drift across modules | Always attach coding-standards.md to code generation prompts |
| Modify generated code without updating context | Creates a gap between documentation and reality | Update context, then regenerate if needed |
| Trust LLM output without review | LLMs can hallucinate APIs, miss edge cases, break tenant isolation | Always review generated code against the module context and test |
