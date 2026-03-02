# Marketing foundation document sections
_Exported on 2/19/2026 at 11:13:18 EST from Cursor (2.4.27)_

---

**User**

@marketing-m1-foundation.md (311-417) 

---

**Cursor**

Let me read the context files referenced in the task before building the components.

Good, I have the context I need. The `src/marketing/components/` directory already exists with other components. Let me create the three primitives now.

All three components are created with no linter errors. Here's a summary:

**`Container.astro`** — wraps content in a `mkt-container` div with max-width, auto margins, and responsive padding. Accepts an optional `class` prop for additional styling.

**`Section.astro`** — full-width section wrapper that composes `Container` internally. Supports four `variant` values (`default`, `alt`, `dark`, `gradient`) which map to the corresponding `mkt-section--*` CSS classes, plus an optional `id` for anchor navigation.

**`SectionHeading.astro`** — renders an optional eyebrow label, a required `title` headline, and an optional `subtitle`. Supports `align` (`center`/`left`) and a `dark` flag for sections with dark backgrounds.

All three are pure Astro components with no client JS, use the marketing CSS classes from `marketing.css`, and compose together naturally:

```astro
<Section variant="alt" id="features">
  <SectionHeading
    eyebrow="Features"
    title="Built for engineering leaders"
    subtitle="Tools to help you ship better software, faster."
  />
  <!-- feature cards here -->
</Section>
```

---

**User**

Verify that all these steps and ensure they are all done well.
---
@marketing-m1-foundation.md (420-424) 
 

---

**Cursor**

Let me read the full milestone document and then systematically verify each task.

I'll now systematically verify every M1 task. Let me read all the relevant files in parallel.

Now let me check the NavbarMobile component (imported by Navbar) and verify supporting files exist.

Now let me run the build to verify everything compiles cleanly.

The build error is a pre-existing project config issue (SSR adapter not installed for production builds, unrelated to M1 work). Let me verify via the dev server and type-checking instead.

All type errors are in pre-existing `old/` directories and test files — none in any M1 marketing files. The only M1-related diagnostic is a benign Astro hint on the JSON-LD `<script>` tag in `MarketingLayout.astro`, which is expected behavior (it should be inline). Let me quickly start the dev server to confirm the page renders.

The page renders successfully with a 200 status. Let me stop the dev server and provide the full audit.

Here is the full M1 audit. All tasks pass.

---

## M1.1 — Marketing CSS

**File:** `src/styles/features/marketing.css` (154 lines)

| Required Class Group | Classes | Status |
|---|---|---|
| Sections | `.mkt-section`, `--alt`, `--dark`, `--gradient` | Present, matches spec |
| Container | `.mkt-container` | Present |
| Typography | `.mkt-headline`, `.mkt-subheadline`, `.mkt-eyebrow` | Present |
| Feature cards | `.mkt-feature-card`, `-icon`, `-title`, `-desc` | Present |
| Pricing cards | `.mkt-pricing-card`, `--featured`, `-badge`, `-amount`, `-period` | Present |
| Blog cards | `.mkt-blog-card`, `-image`, `-meta` | Present |
| Navigation | `.mkt-nav`, `.mkt-nav-link` | Present |
| Footer | `.mkt-footer`, `-heading`, `-link` | Present |
| Stats | `.mkt-stat`, `-number`, `-label` | Present |
| CTA | `.mkt-cta-section`, `.mkt-cta-button` | Present |

**`global.css` import:** Line 5 has `@import "./features/marketing.css";` — confirmed.

**Constraints:** All colors use theme tokens, BEM `mkt-` naming, light+dark mode on every class, `@apply` composition, no duplicates with `components.css`.

---

## M1.2 — MarketingLayout

**File:** `src/marketing/layouts/MarketingLayout.astro` (91 lines)

| Requirement | Status |
|---|---|
| Props: `title`, `description?`, `ogImage?`, `canonicalUrl?`, `noindex?` | All present with typed interface |
| Title: `{title} \| WiseStackAI` | Confirmed |
| OG tags (title, description, image, url, type) | All present |
| Twitter card tags (card, title, description, image) | All present |
| Canonical URL | Present with fallback to `Astro.url.href` |
| Robots noindex | Conditional on prop |
| Favicon | SVG favicon link |
| Google Fonts (Inter + JetBrains Mono) with preconnect | Present |
| `global.css` import | Present |
| Body structure: Navbar + `<main class="flex-1"><slot /></main>` + Footer | Correct |
| JSON-LD Organization schema | Present with name, url, logo, description |

**Rendered HTML verified** via `curl` — all meta tags, structured data, and fonts render correctly.

---

## M1.3 — Navbar

**Files:** `src/marketing/components/Navbar.astro` (51 lines) + `NavbarMobile.svelte` (159 lines)

| Requirement | Status |
|---|---|
| Fixed nav with `mkt-nav` class | Present |
| Logo (WiseStack + AI branding) | Present |
| Desktop links: Features, Pricing, Blog, About | Present |
| `mkt-nav-link` styling with active state | Present via `isActive()` + brand color |
| `aria-current="page"` for accessibility | Present |
| Login + CTA "Get Started Free" | Present |
| Height spacer below fixed nav | Present (`<div class="h-16">`) |
| Mobile hamburger menu (Svelte 5) | Full implementation |
| Mobile: animated hamburger icon | Present with CSS transitions |
| Mobile: backdrop overlay with click-to-close | Present |
| Mobile: slide-in panel with links + CTA | Present |
| Mobile: body scroll lock | `$effect` toggles `overflow: hidden` |
| Mobile: Escape key closes menu | `handleKeydown` handler |
| Svelte 5 syntax (`$state`, `$effect`) | Correct |

---

## M1.4 — Footer

**File:** `src/marketing/components/Footer.astro` (143 lines)

| Requirement | Status |
|---|---|
| `mkt-footer` wrapper | Present |
| `mkt-container` inner | Present |
| Grid: `grid-cols-2 md:grid-cols-4 lg:grid-cols-5` | Present |
| Brand column: logo + tagline + social icons | Present |
| Product column (5 links) | Features, Pricing, Model Registry, Evaluations, Drift Monitoring |
| Resources column (5 links) | Blog, Documentation, API Reference, Changelog, Status |
| Company column (4 links) | About, Careers, Contact, Partners |
| Legal column (4 links) | Terms of Service, Privacy Policy, Cookie Policy, Acceptable Use |
| Social icons: LinkedIn, X, GitHub (inline SVG, w-5 h-5) | Present with hover transitions |
| Bottom bar: copyright + Terms/Privacy | Dynamic year, responsive flex |
| Pure Astro, no client JS | Confirmed |
| `mkt-footer-heading` / `mkt-footer-link` classes | Used throughout |

---

## M1.5 — Reusable Marketing Primitives

**Container.astro** (12 lines)
- Props: `class?: string` — confirmed
- Renders `<div class:list={["mkt-container", className]}>` with `<slot />` — confirmed

**Section.astro** (27 lines)
- Props: `variant?` (default/alt/dark/gradient), `id?`, `class?` — confirmed
- Variant defaults to `"default"` — confirmed
- Variant-to-CSS mapping: `alt`→`mkt-section--alt`, etc. — confirmed
- Composes `Container` internally — confirmed

**SectionHeading.astro** (43 lines)
- Props: `eyebrow?`, `title`, `subtitle?`, `align?` (default: center), `dark?` (default: false) — confirmed
- Conditional eyebrow/subtitle rendering — confirmed
- Alignment classes (`text-center`/`text-left`, `max-w-3xl mx-auto`) — confirmed
- Dark background support (`text-white` / `text-slate-300`) — confirmed

---

## Build Verification

- **Dev server:** Starts cleanly, `index.astro` renders HTTP 200
- **Type check (`astro check`):** Zero errors in any M1 file. All 39 errors are in pre-existing `old/` and `test/` directories
- **Production build:** Fails due to missing SSR adapter — pre-existing infrastructure issue, unrelated to M1

---

**Summary:** All four M1 deliverables from the checklist are complete and well-implemented:

1. A polished marketing layout with responsive nav and footer
2. A marketing CSS system with consistent, themed component classes
3. Reusable layout primitives for building any marketing page quickly
4. SEO meta tags and structured data on every page

The codebase is ready to proceed to **Phase M2**.

