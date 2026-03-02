# Project plan and task lists for code generation
_Exported on 2/19/2026 at 09:34:09 EST from Cursor (2.4.27)_

---

**User**

Using project documentation from 01-platform, 00-product, and 02-architecture folders, create a set of files containing a project plan and task lists to organize prompts for code generation.
These prompts will be using context from application and modules that they will be generating code for.

Application needs to be developed in this manner:
1. Setup schema and 'superadmin' user so that scaffoling for the application is built. This include all necessary modules like auth and admin modules to have basic features.

2. Add features to complete an MVP as described in one of the product documents.  

---

**Cursor**

Let me start by reading all the relevant documentation to understand the project scope, product requirements, and architecture.

Now let me read all the key documentation files in parallel.

Now let me read the remaining product and architecture docs.

Let me also read the remaining architecture, prompt templates, and coding standards docs.

Let me also check the existing project structure and any existing prompts.

Now I have a thorough understanding of the entire project. Let me create the project plan and task list files. I'll organize them into phases that match your two priorities: (1) scaffolding with schema + superadmin, and (2) MVP features.

All four files are created. Here's a summary of what was generated:

## Files Created

| File | Description |
| --- | --- |
| `docs/05-project-plan/00-overview.md` | Master plan with phase mapping, definitions of done, and context file reference |
| `docs/05-project-plan/phase-1-foundation.md` | 7 tasks + 1 CSS task — schema, RBAC, superadmin, audit, auth, middleware, admin module |
| `docs/05-project-plan/phase-2-tenant-lifecycle.md` | 8 tasks — organizations, invites, teams, memberships, projects, system config, billing, API keys |
| `docs/05-project-plan/phase-3-mvp-features.md` | 12 tasks — model registry, presets, golden datasets, evaluations, recommendations, decision history, app UI |

## Structure

**Phase 1 (Scaffolding)** covers your first priority — building the database schema, seeding RBAC roles/permissions, bootstrapping the superadmin, setting up Better Auth, building the middleware chain, and creating the admin module. After this phase, the application skeleton is functional: superadmin can log in, middleware protects routes, and audit logging is active.

**Phase 2 (Tenant Lifecycle)** builds multi-tenant infrastructure so organizations can be provisioned, users invited, teams created, and projects started. This is the prerequisite wiring before any product features.

**Phase 3 (MVP Features)** implements Tier 1 from the product use cases — everything from the model registry through golden dataset evaluation and three-tier recommendations.

## How Each Task Is Structured

Every task includes:
- **Which system/application use case it implements** (SYS-x or UC-x.x)
- **What gets built** — specific files and their paths
- **Context files to attach** — the exact documentation to include in the prompt
- **A copy-paste prompt** — ready for an LLM code generation session
- **Verification steps** — how to confirm the task is done

The tasks reference all 23 module context files in `docs/03-modules/`, the system use cases from `use-cases-system.md`, the product use cases from `use-cases.md`, and the coding standards — so each prompt carries the right architectural context for consistent code generation.

---

**User**

Update @README.md  to reflect new project structure including how folders inside 'docs' are structured and created.
A future developer should be able to read this file and clearly understand how requirements, architecture, and other decisions were made. How files are structured? And how a new feature can be added by updating and regenerating the appropriate files.

Provide links to the necessary documents when possible.   

---

**Cursor**

Let me read the current README and the key documentation files to understand the full structure.

Now I have the full picture. Let me write a comprehensive README.

The README has been rewritten from the ground up. Here's what it now covers:

**For a new developer joining the project:**
- What WiseStackAI is and its core workflow
- Complete tech stack table
- Architecture overview (modular monolith, multi-tenancy)
- Full project structure tree (`src/` and `docs/`)

**For understanding the documentation:**
- Each `docs/` subfolder (`01-platform`, `00-product`, through `05-project-plan`) has its own section explaining what it contains, with a file-by-file table and links
- A "How the Documentation Was Built" section shows the top-down creation process from problem statement through to project plan, so a future developer understands the reasoning chain
- The `03-modules/` section explains the module context template and why these files are the regeneration anchors

**For adding new features:**
- A step-by-step "How to Add a New Feature" walkthrough: define the use case, identify the module, update the context, generate code with the right context files attached, update the summaries, test
- A "Returning After a Break" section with a 5-step reading order
- Links to the regeneration guide for all scenarios (new module, modify, regenerate, upgrade)

**Practical reference:**
- Commands table, environment variables table, key principles summary
- Every important document is linked with a relative path so it's clickable from GitHub or the IDE

---

**User**

update project structure to include 'marketing' website pages and components that will be organized separately from 'app' routes and components.

---

**Cursor**

Let me check the current project structure docs to understand the existing marketing/app separation conventions.

The architecture doc in `project-organization-ext.md` already envisions a `src/marketing/` folder for marketing concerns separate from the app. I'll update the README project structure and the route separation table to reflect this clearly.

Now let me also update the architecture reference in `system-context.md` to reflect the same structure, since that's the primary architecture doc used in LLM prompts.

Now let me also update the coding standards to include marketing rules, since that file is attached to every code generation prompt.

Now add the marketing import rule to the "What Not to Do" list at the bottom of the same file.

Finally, update the system summary (the file included in every LLM prompt) to reflect the marketing layer.

Let me verify all edits are clean.

Here's a summary of all changes made across four files:

**README.md** — The project structure tree now shows:
- `src/marketing/` as a top-level folder with its own `components/`, `layouts/`, and `content/` subfolders, clearly separated from app code
- Marketing pages (`index.astro`, `pricing.astro`, `features.astro`, `blog/`) labeled at the route level in `src/pages/`
- `src/styles/features/marketing.css` for marketing-scoped CSS
- A new **Route Separation** table mapping every route to its layer, layout, and auth requirement
- A new **Marketing vs App Separation Rules** section with explicit import boundaries

**docs/02-architecture/system-context.md** (Section 4) — The primary architecture reference now mirrors the same structure: `src/marketing/` folder, marketing routes in `src/pages/`, three layouts (`Layout`, `MarketingLayout`, `AppLayout`), and a route separation table.

**docs/00-llm-context/coding-standards.md** — The File Organization table now includes marketing-specific rows (`marketing components`, `marketing layouts`, `marketing content`, `marketing pages`, `marketing-scoped CSS`). A new **Marketing vs App Import Rules** table defines what each layer can and cannot import. Two rules were added to "What Not to Do": marketing cannot import domain logic, and app cannot import marketing code.

**docs/00-llm-context/system-summary.md** — The Key Files table now lists `src/marketing/components/`, `src/components/ui/`, and `MarketingLayout.astro`. A new Route Separation section summarizes the boundary in the condensed format that gets included in every LLM prompt.

