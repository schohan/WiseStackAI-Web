# Project plan for marketing website prompts
_Exported on 2/19/2026 at 09:51:11 EST from Cursor (2.4.27)_

---

**User**

Using project documentation from docs/platform,  docs/product, and docs/llm-context folders, create a set of files containing a project plan and task lists to organize prompts for code generation for marketing website feautre of this application.
We have already created project plan for application part of it so do not generate anything related to it.

Purpose of this new plan and prompts will be to generate a very good looking marketing website that will contain product features, blogs, pricing, terms and conditions, etc. 

It will also contain nav item to allow organization and individuals to register and login. 

once they login, they switch to /app flows. 

These prompts will be using context from application and modules that they will be generating code for.

Use styles from /styles folder. Do not use anything from 'old' folders.



---

**Cursor**

Let me start by exploring the project documentation and structure to understand the application and create a comprehensive marketing website plan.

Now let me read the key files I need for detailed context.

Now I have a thorough understanding of the project. Let me create the marketing website project plan and task files.

Let me verify all files were created correctly.

All five files are created. Here's a summary of what was built:

---

## Files Created

| File | Purpose |
|------|---------|
| `docs/06-project-plan/marketing-overview.md` | Master overview — phases, file organization, route mapping, context file reference, definitions of done |
| `docs/06-project-plan/marketing-m1-foundation.md` | Phase M1 — Marketing CSS, MarketingLayout, Navbar (responsive + mobile), Footer, Section/Container primitives (5 tasks) |
| `docs/06-project-plan/marketing-m2-core-pages.md` | Phase M2 — Homepage (7 section components), Features page (interactive tier tabs), Pricing page (cards + comparison table + FAQ accordion) (3 tasks) |
| `docs/06-project-plan/marketing-m3-auth-conversion.md` | Phase M3 — Login page (email + OAuth), Register page (with password strength), Auth-aware navigation (3 tasks) |
| `docs/06-project-plan/marketing-m4-content-legal.md` | Phase M4 — Blog infrastructure (Astro content collections), Terms of service, Privacy policy, About page (4 tasks) |

## Structure

The plan follows the same format as your existing app project plan (`phase-1-foundation.md`, etc.), with:

- **15 total tasks** across 4 phases, each with dependency graphs
- **Context file references** — every prompt lists exactly which docs to attach
- **Copy-paste prompts** — each prompt includes product context from `personas-for-marketing.md`, `use-cases.md`, and the system summary so the LLM understands what it's building
- **Verification checklists** after every task
- **Constraints blocks** enforcing Svelte 5 runes, theme tokens from `src/styles/theme.css`, `mkt-*` CSS naming, dark mode, and the marketing/app import boundary from `coding-standards.md`

## Key Design Decisions

- **Route separation maintained** — marketing at `/`, app at `/app/*`, auth pages at `/login` and `/register`
- **Auth bridge** — login/register pages use Better Auth client and redirect to `/app` on success; SSR checks redirect already-authenticated users
- **Reuses existing styles** — all prompts reference `theme.css`, `components.css`, and use `mkt-*` prefixed classes in a new `src/styles/features/marketing.css` file
- **No app domain imports in marketing** — enforced in every prompt's constraints section
- **Blog uses Astro content collections** — Markdown files in `src/marketing/content/blog/` with a typed schema

