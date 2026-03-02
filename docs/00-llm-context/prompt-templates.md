# WiseStackAI — Prompt Templates

> Copy-paste these templates when asking an LLM to generate or modify code. Fill in the bracketed placeholders. Attach the referenced context files.

---

## Template 1: Generate a New Module (Service + Repository + Routes)

```
## Context files (attach these)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/03-modules/[module]/module-context.md (if it exists)
- The **tier excerpt** for that module (e.g. docs/00-product/use-cases/tier1.md) or docs/00-product/use-cases.md with instruction to focus on the relevant UC IDs (from docs/00-product/use-cases/README.md). For SYS-x: docs/01-platform/use-cases-system.md (only the relevant SYS section).

## Task
Generate the [module name] module for the WiseStackAI platform.

This module implements system use case [SYS-x] / application use case [UC-x.x].

### What to generate

1. **Schema** at `src/lib/modules/[module]/[module].schema.ts`
   - TypeScript interfaces for the document shape and input types
   - Collection name constant

2. **Repository** at `src/lib/modules/[module]/[module].repository.ts`
   - Constructor takes `Db` and `organizationId` (if tenant-scoped)
   - Methods: findAll, findById, create, update, delete
   - Every query includes organizationId for tenant-scoped collections

3. **Service** at `src/lib/modules/[module]/[module].service.ts`
   - Business logic, validation, cross-module coordination
   - Calls repository for data access
   - Enforces business rules (uniqueness, tier limits, etc.)

4. **API routes** at `src/pages/api/orgs/[orgId]/[module]/index.ts` and `[id].ts`
   - GET (list), POST (create) in index.ts
   - GET (by id), PUT (update), DELETE in [id].ts
   - Auth check, RBAC permission check, audit log on mutations
   - Proper HTTP status codes and error responses

### Constraints
- Follow coding standards from coding-standards.md exactly
- Use Astro API route conventions (export named GET, POST, PUT, DELETE)
- Use MongoDB native driver (no Mongoose)
- Include organizationId in all queries
- Write audit log entries for all mutations
- Use TypeScript strict mode throughout
```

---

## Template 2: Generate a Svelte 5 Component

```
## Context files (attach these)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md

## Task
Generate a Svelte 5 component: [ComponentName].svelte

### Purpose
[Describe what the component does, what data it displays, what interactions it supports]

### Props (input)
- [propName]: [type] — [description]
- [propName]: [type] — [description]

### Behavior
- [Describe interactive behavior, state changes, API calls]

### Constraints
- Use Svelte 5 runes only ($state, $derived, $effect, $props)
- Do NOT use Svelte 4 syntax ($:, export let, writable)
- Use Tailwind CSS for styling
- Use TypeScript (lang="ts" in script block)
- Define a Props interface and destructure from $props()
```

---

## Template 3: Add an API Endpoint to an Existing Module

```
## Context files (attach these)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/03-modules/[module]/module-context.md
- [existing route file to reference]

## Task
Add a new API endpoint to the [module] module.

### Endpoint
- Method: [GET/POST/PUT/DELETE]
- Path: `/api/orgs/[orgId]/[resource]/[specifics]`
- Purpose: [what it does]

### Input
- URL params: [list]
- Query params: [list]
- Request body: [shape]

### Output
- Success: [status code] + [response shape]
- Errors: [list error cases and status codes]

### Permission required
- `[resource].[action]`

### Constraints
- Follow the existing route patterns in this module
- Include auth check, RBAC check, audit log
- Scope all queries to organizationId
```

---

## Template 4: Write Tests for a Module

```
## Context files (attach these)
- docs/00-llm-context/coding-standards.md
- [source file(s) being tested]

## Task
Write tests for [module/file name].

### What to test
- [List specific behaviors, edge cases, error conditions]

### Test framework
- Vitest
- For API routes: test the exported functions with mocked APIContext
- For services: mock the repository/database
- For components: @testing-library/svelte

### Constraints
- Descriptive test names: it("should [expected behavior] when [condition]")
- Test both success and error paths
- Test permission enforcement (403 when lacking required permission)
- Test tenant isolation (no cross-org data leakage)
```

---

## Template 5: Modify an Existing Module

```
## Context files (attach these)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/03-modules/[module]/module-context.md
- [existing files being modified]

## Task
Modify the [module] module to [describe the change].

### Current behavior
[Describe what the code does now]

### Desired behavior
[Describe what should change]

### Files to modify
- [file path] — [what changes]

### Constraints
- Do not break existing functionality
- Maintain all existing patterns (auth, RBAC, audit, tenant scoping)
- Update the module-context.md if the public API or invariants change
```

---

## Template 6: Generate Database Migration / Seed Script

```
## Context files (attach these)
- docs/00-llm-context/system-summary.md
- docs/01-platform/use-cases-system.md (relevant SYS-x section)

## Task
Generate a [migration / seed] script for [SYS-x: description].

### What it should do
- [List collections to create, indexes to add, data to seed]

### Constraints
- Script must be idempotent (safe to re-run)
- Use MongoDB native driver
- Check if data already exists before inserting
- Track migration version to prevent re-execution
- Log each step for debugging
- Never delete or modify existing data in a migration
```

---

## Template 7: Create Module Context Documentation

```
## Context files (attach these)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/main-modules-summary.md
- [source files for the module]

## Task
Generate a module-context.md for the [module] module at docs/03-modules/[module]/module-context.md.

### Template to follow

# Module: [Name]

## Responsibility
One-sentence description.

## Public API
- List all routes with HTTP method, path, and purpose

## Collections
- List all collections this module reads/writes

## Dependencies
- List other modules or services this module depends on

## Permissions Required
- List all permissions this module checks

## Invariants
- List business rules that must always hold

## Key Files
- List the main source files with one-line descriptions
```

---

## Prompt Composition Rules

1. **Always include `system-summary.md`** — it provides architecture, stack, and patterns.
2. **Always include `coding-standards.md`** for code generation — it prevents style drift.
3. **Include `main-modules-summary.md`** when the task touches multiple modules or needs to understand boundaries.
4. **Include the specific `module-context.md`** when working on a single module.
5. **Include the relevant use case section** (SYS-x or UC-x.x) when implementing a feature.
6. **Include existing source files** when modifying code, so the LLM sees the current implementation.
7. **Be specific about file paths** — tell the LLM exactly where to create or modify files.
8. **State constraints explicitly** — LLMs follow explicit instructions better than implicit conventions.
