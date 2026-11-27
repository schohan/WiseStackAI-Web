# WiseStackAI — Marketing Website Project Plan

This document organizes the marketing website development into phases, tasks, and code-generation prompts. The marketing site lives at the root routes (`/`, `/pricing`, `/features`, `/blog/*`, `/login`, `/register`, etc.) and is completely separate from the application at `/app/*`.

---

## Goal

Build a modern, conversion-optimized marketing website that:
- Communicates the product value proposition to five personas (Strategic Technologist, Practitioner, Guardian, Optimizer, Risk Officer)
- Showcases features organized by tier (Team, Platform/FinOps, Enterprise Governance)
- Provides transparent pricing tied to tier value
- Hosts a blog for SEO and thought leadership
- Includes legal/compliance pages (terms, privacy, acceptable use)
- Provides seamless registration and login flows that bridge to `/app`
- Is fully responsive, dark-mode ready, and SEO-optimized
- Uses existing theme tokens and component classes from `apps/control-plane/src/styles/`

---

## Architecture Context

The marketing site follows the route separation strategy defined in `docs/01-platform/project-organization-ext.md`:

| Route | Purpose | Layout | Auth |
| --- | --- | --- | :---: |
| `/` | Marketing home | MarketingLayout | No |
| `/features` | Feature showcase | MarketingLayout | No |
| `/pricing` | Pricing tiers | MarketingLayout | No |
| `/blog/*` | Blog articles | MarketingLayout | No |
| `/about` | About / company | MarketingLayout | No |
| `/terms` | Terms of service | MarketingLayout | No |
| `/privacy` | Privacy policy | MarketingLayout | No |
| `/login` | Login form | Layout (minimal) | No |
| `/register` | Registration form | Layout (minimal) | No |
| `/app/*` | Application (existing plan) | AppLayout | Yes |

**Import rules (from coding-standards.md):**
- Marketing components import only from `apps/control-plane/src/marketing/` and `apps/control-plane/src/components/ui/`
- Marketing components NEVER import from `apps/control-plane/src/lib/modules/`, `apps/control-plane/src/components/app/`, or `apps/control-plane/src/lib/middleware/`
- Auth pages (`/login`, `/register`) use the Better Auth client (`apps/control-plane/src/lib/auth-client.ts`) — this is the only domain import allowed

---

## Phases

| Phase | Name | Goal | Depends On |
| --- | --- | --- | --- |
| **M1** | Marketing Foundation | Layout, navigation, footer, marketing CSS, SEO utilities | Styles (already done) |
| **M2** | Core Marketing Pages | Homepage, features page, pricing page | Phase M1 |
| **M3** | Auth & Conversion | Login, register pages, auth-aware nav, /app bridge | Phase M1, Auth module (Phase 1 of app plan) |
| **M4** | Content & Legal | Blog infrastructure, terms, privacy, about page | Phase M1 |

---

## Phase → Page Mapping

### Phase M1 — Marketing Foundation

| Task | Description |
| --- | --- |
| M1.1 | Marketing CSS — feature-scoped classes for marketing components |
| M1.2 | MarketingLayout.astro — base layout with meta, OG tags, structured data |
| M1.3 | Navbar component — responsive, mobile menu, auth-aware CTA |
| M1.4 | Footer component — links, social, newsletter |
| M1.5 | Shared marketing UI primitives — Section, Container, SectionHeading |

### Phase M2 — Core Marketing Pages

| Task | Description |
| --- | --- |
| M2.1 | Homepage — hero, problem/solution, feature highlights, persona-based CTAs, social proof, final CTA |
| M2.2 | Features page — tier-based feature showcase, interactive tabs/filters, persona mapping |
| M2.3 | Pricing page — tier cards, feature comparison table, FAQ, CTA |

### Phase M3 — Auth & Conversion

| Task | Description |
| --- | --- |
| M3.1 | Login page — email/password + OAuth, redirect to /app on success |
| M3.2 | Register page — individual + organization signup, redirect to /app on success |
| M3.3 | Auth-aware navigation — show Login/Register for anonymous, show Dashboard CTA for authenticated |

### Phase M4 — Content & Legal

| Task | Description |
| --- | --- |
| M4.1 | Blog infrastructure — content collection, blog index, blog post template |
| M4.2 | Terms of service page |
| M4.3 | Privacy policy page |
| M4.4 | About page — company story, mission, team |

---

## File Organization

```
src/
├── marketing/
│   ├── components/
│   │   ├── Navbar.astro              # Site-wide marketing navigation
│   │   ├── NavbarMobile.svelte       # Mobile menu (interactive)
│   │   ├── Footer.astro              # Site-wide footer
│   │   ├── Hero.astro                # Homepage hero section
│   │   ├── ProblemSection.astro      # Problem/pain points
│   │   ├── SolutionSection.astro     # How WiseStackAI solves it
│   │   ├── FeatureHighlights.astro   # Feature overview cards
│   │   ├── PersonaCTA.astro          # Persona-targeted CTA blocks
│   │   ├── SocialProof.astro         # Testimonials / stats
│   │   ├── FinalCTA.astro            # Bottom-of-page conversion CTA
│   │   ├── FeatureShowcase.astro     # Features page tier showcase
│   │   ├── FeatureTabs.svelte        # Interactive tier tabs (Svelte 5)
│   │   ├── PricingCards.astro        # Pricing tier cards
│   │   ├── PricingComparison.astro   # Feature comparison table
│   │   ├── PricingFAQ.svelte         # Accordion FAQ (Svelte 5)
│   │   ├── BlogCard.astro            # Blog post preview card
│   │   ├── BlogList.astro            # Blog index listing
│   │   ├── Section.astro             # Reusable section wrapper
│   │   ├── SectionHeading.astro      # Reusable section title + subtitle
│   │   └── Container.astro           # Max-width centered container
│   ├── content/
│   │   └── blog/                     # Markdown blog posts
│   │       └── .gitkeep
│   └── layouts/
│       └── MarketingLayout.astro     # Marketing page layout (nav + footer + SEO)
│
├── pages/
│   ├── index.astro                   # Homepage
│   ├── features.astro                # Features page
│   ├── pricing.astro                 # Pricing page
│   ├── about.astro                   # About page
│   ├── terms.astro                   # Terms of service
│   ├── privacy.astro                 # Privacy policy
│   ├── login.astro                   # Login page
│   ├── register.astro                # Registration page
│   └── blog/
│       ├── index.astro               # Blog listing
│       └── [...slug].astro           # Blog post template
│
├── styles/
│   └── features/
│       └── marketing.css             # Marketing-scoped CSS classes
```

---

## How to Use These Prompts

1. **Read the task description** to understand what is being built and why.
2. **Attach the listed context files** to your LLM prompt. These provide the product context, personas, coding standards, and design tokens.
3. **Copy the prompt** and paste it into your LLM session (or Cursor agent).
4. **Review the generated code** — verify it follows `coding-standards.md` patterns and uses theme tokens from `apps/control-plane/src/styles/theme.css`.
5. **Mark the task complete** and move to the next one.

### Context file quick reference (marketing)

| File | When to include |
| --- | --- |
| `docs/00-llm-context/system-summary.md` | Always — architecture, stack, route separation |
| `docs/00-llm-context/coding-standards.md` | Always for code generation — especially CSS & Svelte 5 sections |
| `docs/00-product/personas-for-marketing.md` | When building persona-targeted content or CTAs |
| `docs/00-product/user-stories-by-module.md` | When referencing features by tier (UC IDs) |
| `apps/control-plane/src/styles/theme.css` | Always — design tokens that must be used |
| `apps/control-plane/src/styles/components.css` | Always — existing shared component classes |
| `apps/control-plane/src/styles/base.css` | Reference for base styles |

---

## Definition of Done — Phase M1

- [ ] MarketingLayout.astro renders pages with nav, footer, SEO meta
- [ ] Navbar is responsive with mobile hamburger menu
- [ ] Footer contains all required links and sections
- [ ] Marketing CSS file exists at `apps/control-plane/src/styles/features/marketing.css`
- [ ] Reusable section/container primitives exist and work

## Definition of Done — Phase M2

- [ ] Homepage tells a compelling story from problem to solution to CTA
- [ ] Features page showcases all tiers with clear feature descriptions
- [ ] Pricing page has tier cards, comparison table, and FAQ
- [ ] All pages are responsive and look great on mobile, tablet, desktop
- [ ] All pages support dark mode

## Definition of Done — Phase M3

- [ ] Users can register with email/password and OAuth (Google, GitHub)
- [ ] Users can log in and are redirected to `/app`
- [ ] Navigation shows login/register for anonymous users
- [ ] Navigation shows "Go to Dashboard" for authenticated users
- [ ] Auth forms have proper validation and error handling

## Definition of Done — Phase M4

- [ ] Blog infrastructure supports Markdown content collections
- [ ] Blog index page lists posts with pagination
- [ ] Blog post template renders Markdown with good typography
- [ ] Terms and privacy pages have well-structured legal content
- [ ] About page tells the company story
