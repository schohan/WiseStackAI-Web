# WiseStackAI — Project Plan Overview

This document organizes the full development plan into phases, tasks, and code-generation prompts. Each phase builds on the previous one. Tasks within a phase are ordered by dependency — complete them top to bottom.

---

## Phases

| Phase | Name | Goal | Depends On |
| --- | --- | --- | --- |
| **1** | Foundation & Scaffolding | Database schema, RBAC seed, superadmin, auth module, middleware, admin module, audit infrastructure | — |
| **2** | Tenant Lifecycle | Organization provisioning, user invites, teams, projects, system config, billing tiers, API keys | Phase 1 |
| **3** | MVP Features (Tier 1) | Model registry, presets, golden datasets, evaluations, recommendations, decision history, sharing/export, user management UI | Phase 2 |

---

## Phase → System Use Case Mapping

### Phase 1 — Foundation & Scaffolding

| Task | System Use Case | Description |
| --- | --- | --- |
| 1.1 | SYS-2 | Initialize database schema, collections, and indexes |
| 1.2 | SYS-3 | Seed RBAC roles and permissions |
| 1.3 | SYS-1 | Bootstrap superadmin account |
| 1.4 | SYS-12 | Initialize audit log infrastructure |
| 1.5 | — | Set up Better Auth integration (auth module) |
| 1.6 | — | Build middleware chain (auth, RBAC, tenant context, rate limiter, audit) |
| 1.7 | — | Build admin module (superadmin API routes) |

### Phase 2 — Tenant Lifecycle

| Task | System Use Case | Description |
| --- | --- | --- |
| 2.1 | SYS-5 | Organization module (provision tenant) |
| 2.2 | SYS-7 | Invite module (invite and onboard users) |
| 2.3 | SYS-6 | Team module |
| 2.4 | SYS-3 + SYS-7 | Membership module (role assignments) |
| 2.5 | SYS-8 | Project module |
| 2.6 | SYS-9 | System config module (feature flags, settings) |
| 2.7 | SYS-10 | Billing module (tier definitions, usage tracking) |
| 2.8 | SYS-11 | API key module |

### Phase 3 — MVP Features (Tier 1)

| Task | Application Use Case | Description |
| --- | --- | --- |
| 3.1 | SYS-4 | Seed global model registry (providers + models) |
| 3.2 | UC-1.2 | Model registry browsing and filtering (API + UI) |
| 3.3 | UC-1.1 | Organization onboarding UI flow |
| 3.4 | UC-1.10 | User management UI (invite, roles, teams) |
| 3.5 | UC-1.3 | Preset module (create, manage, match) |
| 3.6 | UC-1.4 | Multi-dimensional model analysis |
| 3.7 | UC-1.5 | Three-tier recommendation engine |
| 3.8 | UC-1.6 | Golden dataset upload and management |
| 3.9 | UC-1.7 | Custom evaluation against golden datasets |
| 3.10 | UC-1.8 | Share and export evaluation results |
| 3.11 | UC-1.9 | Decision history |
| 3.12 | — | App layout, dashboard, and navigation |

---

## File Organization

Each phase has its own detailed file:

| File | Contents |
| --- | --- |
| `phase-1-foundation.md` | Tasks 1.1–1.7 with context references and code-generation prompts |
| `phase-2-tenant-lifecycle.md` | Tasks 2.1–2.8 with context references and code-generation prompts |
| `phase-3-mvp-features.md` | Tasks 3.1–3.12 with context references and code-generation prompts |

---

## How to Use These Prompts

1. **Read the task description** to understand what is being built and why.
2. **Attach the listed context files** to your LLM prompt. These provide the architecture, coding standards, and module-specific details the LLM needs.
3. **Copy the prompt** and paste it into your LLM session (or Cursor agent).
4. **Review the generated code** before committing — verify it follows the patterns in `coding-standards.md`.
5. **Mark the task complete** and move to the next one.

### Context file quick reference

| File | When to include |
| --- | --- |
| `docs/04-llm-context/system-summary.md` | Always — architecture, stack, patterns |
| `docs/04-llm-context/coding-standards.md` | Always for code generation |
| `docs/02-architecture/system-context.md` | When building core infrastructure or cross-cutting concerns |
| `docs/00-platform/use-cases-system.md` | When implementing system use cases (SYS-x) |
| `docs/01-product/use-cases.md` | When implementing product features (UC-x.x) |
| `docs/03-modules/<module>/module-context.md` | When working on a specific module |
| `docs/04-llm-context/prompt-templates.md` | Reference for prompt structure |

---

## Definition of Done — Phase 1

- [ ] All collections and indexes exist in MongoDB
- [ ] RBAC roles and permissions are seeded
- [ ] Superadmin can log in via Better Auth
- [ ] Auth middleware validates sessions on protected routes
- [ ] RBAC middleware checks permissions against memberships
- [ ] Audit middleware logs state-changing operations
- [ ] Admin API routes are accessible only to superadmin
- [ ] All seed/migration scripts are idempotent

## Definition of Done — Phase 2

- [ ] Superadmin can provision a new organization via API
- [ ] Org Admin can invite users, who receive and accept invites
- [ ] Teams can be created within organizations
- [ ] Memberships link users to orgs/teams with roles
- [ ] Projects can be created within teams
- [ ] System config and feature flags are configurable
- [ ] Billing tiers are defined with usage limits
- [ ] API keys can be created and used for authentication

## Definition of Done — Phase 3 (MVP)

- [ ] Model registry is seeded and browsable (filtered, sorted, searchable)
- [ ] Engineers can create and manage presets
- [ ] Presets produce instant recommendations from registry matching
- [ ] Engineers can upload and version golden datasets
- [ ] Evaluations can be run against golden datasets
- [ ] Three-tier recommendations (Performance/Budget/Balanced) are generated
- [ ] Results can be shared within the platform and exported
- [ ] Decision history is viewable and searchable
- [ ] App has a functional layout with navigation and dashboard
