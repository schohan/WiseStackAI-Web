# Footer-Linked Pages — Detailed Task Plan

Build all pages linked from the marketing footer that do not yet exist. Each task produces one or more Astro pages using MarketingLayout and marketing primitives.

**Prerequisite:** Phase M1 complete (MarketingLayout, Navbar, Footer, marketing CSS, Section/Container/SectionHeading)

**Reference:** `docs/05-project-plan/footer-pages-overview.md` for full link inventory and status.

---

## Task Dependency Graph

```
M1 (Foundation)
 ├─► FP.0 Verify existing pages & feature anchors
 ├─► FP.1 Documentation landing (/docs)
 ├─► FP.2 API Reference (/docs/api)
 ├─► FP.3 Changelog (/changelog)
 ├─► FP.4 Status (/status)
 ├─► FP.5 Careers (/careers)
 ├─► FP.6 Contact (/contact)
 ├─► FP.7 Partners (/partners)
 ├─► FP.8 Cookie Policy (/cookies)
 └─► FP.9 Acceptable Use (/acceptable-use)
```

FP.0 is a verification-only task. FP.1–FP.9 can be built in parallel after M1.

---

## Task FP.0 — Verify Existing Pages and Feature Anchors

**What to verify:**
- Pages exist and render: `/`, `/features`, `/pricing`, `/blog`, `/about`, `/terms`, `/privacy`.
- `apps/control-plane/src/pages/features.astro` includes section IDs so footer anchor links work: `id="model-registry"`, `id="evaluations"`, `id="drift-monitoring"`.

**Actions:**
1. Open or grep `apps/control-plane/src/pages/features.astro` and confirm the three IDs are present on the corresponding sections (or add them if missing).
2. Optionally run the dev server and click each existing footer link to confirm no 404s.

**Verification:**
- `/features#model-registry`, `/features#evaluations`, `/features#drift-monitoring` scroll to the correct sections.
- No broken internal links for existing routes.

---

## Task FP.1 — Documentation Landing Page

**What gets built:**
- `apps/control-plane/src/pages/docs/index.astro` — documentation hub/landing page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`
- `apps/control-plane/src/styles/features/marketing.css`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro, SectionHeading.astro
- apps/control-plane/src/styles/features/marketing.css

## Task
Create the Documentation landing page for WiseStackAI at /docs.

### What to generate

1. **Documentation landing** at `apps/control-plane/src/pages/docs/index.astro`

   - Use MarketingLayout with title "Documentation", description for SEO.
   - One or two sections: hero (SectionHeading: "Documentation" / subtitle about guides,
     API, and getting started) and a links/cards section.
   - Provide clear links to:
     - API Reference: /docs/api
     - Getting started (can link to / or /features or a placeholder)
   - Use mkt-container, mkt-section, SectionHeading. Optional: mkt-feature-card for
     "API Reference", "Getting Started", etc.
   - Responsive, dark mode. No client JS required.
```

**Verification:**
- Page loads at `/docs`.
- Links to `/docs/api` and any other doc entry points work.
- Responsive and dark mode work.

---

## Task FP.2 — API Reference Page

**What gets built:**
- `apps/control-plane/src/pages/docs/api.astro` — API reference page (or `apps/control-plane/src/pages/docs/api/index.astro` if you prefer index-based route)

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Container.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Container.astro

## Task
Create the API Reference page for WiseStackAI at /docs/api.

### What to generate

1. **API Reference page** at `apps/control-plane/src/pages/docs/api.astro`

   - Use MarketingLayout with title "API Reference", description for SEO.
   - Intro paragraph: WiseStackAI provides REST APIs for model registry, evaluations,
     recommendations, and drift. Link to full API docs when available (e.g. placeholder
     "Full API documentation is available in the app" or link to future doc site).
   - Optional: list of API areas (Models, Evaluations, Recommendations, etc.) as
     headings or cards with short descriptions.
   - Use Container, prose-friendly typography. Dark mode and responsive.
```

**Verification:**
- Page loads at `/docs/api`.
- Footer link "API Reference" points here and works.
- Responsive and dark mode work.

---

## Task FP.3 — Changelog Page

**What gets built:**
- `apps/control-plane/src/pages/changelog.astro` — product changelog page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`
- `apps/control-plane/src/marketing/components/Container.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro, SectionHeading.astro, Container.astro

## Task
Create the Changelog page for WiseStackAI at /changelog.

### What to generate

1. **Changelog page** at `apps/control-plane/src/pages/changelog.astro`

   - Use MarketingLayout with title "Changelog", description for product updates.
   - SectionHeading: "Changelog" with subtitle e.g. "Product updates and release notes."
   - Chronological list of releases (newest first). Start with one or two placeholder
     entries (e.g. "February 2025 — Initial release", "January 2025 — Beta launch")
     with short bullet lists of changes.
   - Structure: date/version as heading, then list of changes. Use semantic HTML
     (section, time, ul/li). Styling with prose or mkt-* classes, dark mode.
   - Content can be minimal; structure should support future real changelog data.
```

**Verification:**
- Page loads at `/changelog`.
- Footer "Changelog" link works.
- Responsive and dark mode work.

---

## Task FP.4 — Status Page

**What gets built:**
- `apps/control-plane/src/pages/status.astro` — service status page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`
- `apps/control-plane/src/marketing/components/Container.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro, SectionHeading.astro, Container.astro

## Task
Create the Status page for WiseStackAI at /status.

### What to generate

1. **Status page** at `apps/control-plane/src/pages/status.astro`

   - Use MarketingLayout with title "Status", description e.g. "WiseStackAI service status."
   - SectionHeading: "Service Status" with subtitle e.g. "Current status of WiseStackAI services."
   - List of service areas (e.g. "API", "Dashboard", "Model Registry", "Evaluations")
     with a status indicator (e.g. "Operational" / "All systems operational"). Use
     simple inline status text or a small badge; no external status API required.
   - Optional: "Last updated" timestamp (static is fine). Optional: link to status
     or support (e.g. contact) for incidents.
   - Clean, scannable layout. Dark mode and responsive.
```

**Verification:**
- Page loads at `/status`.
- Footer "Status" link works.
- Responsive and dark mode work.

---

## Task FP.5 — Careers Page

**What gets built:**
- `apps/control-plane/src/pages/careers.astro` — careers / jobs page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/personas-for-marketing.md` (optional, for tone)
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`
- `apps/control-plane/src/styles/features/marketing.css`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro, SectionHeading.astro
- apps/control-plane/src/styles/features/marketing.css

## Task
Create the Careers page for WiseStackAI at /careers.

### What to generate

1. **Careers page** at `apps/control-plane/src/pages/careers.astro`

   - Use MarketingLayout with title "Careers", description for jobs at WiseStackAI.
   - Hero: SectionHeading "Careers" with subtitle about building decision intelligence
     for enterprise AI (e.g. "Join us in making AI infrastructure decisions intelligent.").
   - Section "Open roles": placeholder for future job listings (e.g. "We're not hiring
     for specific roles right now. Check back soon or email careers@wisestackai.com.").
     Or 1–2 example role cards (e.g. "Software Engineer", "Solutions Engineer") with
     short description and "Learn more" / "Apply" linking to contact or placeholder.
   - Optional: "Why WiseStackAI" — 3–4 bullets (mission, impact, culture, remote-friendly).
   - Use mkt-section, mkt-container, mkt-feature-card if listing roles. Dark mode, responsive.
```

**Verification:**
- Page loads at `/careers`.
- Footer "Careers" link works.
- Responsive and dark mode work.

---

## Task FP.6 — Contact Page

**What gets built:**
- `apps/control-plane/src/pages/contact.astro` — contact page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`
- `apps/control-plane/src/marketing/components/Container.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro, SectionHeading.astro, Container.astro

## Task
Create the Contact page for WiseStackAI at /contact.

### What to generate

1. **Contact page** at `apps/control-plane/src/pages/contact.astro`

   - Use MarketingLayout with title "Contact", description for getting in touch.
   - SectionHeading: "Contact" with subtitle e.g. "Get in touch for sales, support, or partnerships."
   - List contact channels: e.g. General (hello@wisestackai.com), Sales (sales@...),
     Support (support@...), or a single contact@wisestackai.com. Use mailto: links.
   - Optional: short note about response times or link to /docs, /status.
   - Clean, minimal layout. Dark mode and responsive.
```

**Verification:**
- Page loads at `/contact`.
- Footer "Contact" link works.
- Mailto links work. Responsive and dark mode work.

---

## Task FP.7 — Partners Page

**What gets built:**
- `apps/control-plane/src/pages/partners.astro` — partners page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`
- `apps/control-plane/src/styles/features/marketing.css`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro, SectionHeading.astro
- apps/control-plane/src/styles/features/marketing.css

## Task
Create the Partners page for WiseStackAI at /partners.

### What to generate

1. **Partners page** at `apps/control-plane/src/pages/partners.astro`

   - Use MarketingLayout with title "Partners", description for partnership programs.
   - SectionHeading: "Partners" with subtitle e.g. "Integrate and grow with WiseStackAI."
   - Section on partnership types (e.g. Technology partners, Integration partners,
     Resellers) as short blocks or cards. Placeholder content is fine.
   - CTA: "Interested in partnering? Contact us at partners@wisestackai.com" with mailto.
   - Use mkt-section, mkt-container, optional mkt-feature-card. Dark mode, responsive.
```

**Verification:**
- Page loads at `/partners`.
- Footer "Partners" link works.
- Responsive and dark mode work.

---

## Task FP.8 — Cookie Policy Page

**What gets built:**
- `apps/control-plane/src/pages/cookies.astro` — cookie policy page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Container.astro`
- `apps/control-plane/src/pages/privacy.astro` (reference for structure and prose styling)

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Container.astro
- apps/control-plane/src/pages/privacy.astro (reference for legal page layout and prose)

## Task
Create the Cookie Policy page for WiseStackAI at /cookies.

### What to generate

1. **Cookie Policy page** at `apps/control-plane/src/pages/cookies.astro`

   - Same layout pattern as terms.astro / privacy.astro: MarketingLayout, Container,
     max-w-3xl content, prose for body.
   - Title: "Cookie Policy". Meta description for SEO. "Last updated" date.
   - Sections (with anchored IDs where useful):
     1. Introduction — what cookies are used for (site functionality, analytics, preferences).
     2. Types of cookies we use — e.g. Strictly necessary, Functional, Analytics.
     3. Third-party cookies — e.g. analytics provider if any; state "we do not sell data."
     4. How to manage cookies — browser settings, opt-out links if applicable.
     5. Updates — we may update this policy; check last updated date.
     6. Contact — questions to privacy@wisestackai.com or legal.
   - Placeholder content; must be reviewed by legal before go-live. Use prose classes,
     dark mode, responsive.
```

**Verification:**
- Page loads at `/cookies`.
- Footer "Cookie Policy" link works.
- Sections present, readable. Dark mode and responsive.

---

## Task FP.9 — Acceptable Use Page

**What gets built:**
- `apps/control-plane/src/pages/acceptable-use.astro` — acceptable use policy page

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Container.astro`
- `apps/control-plane/src/pages/terms.astro` (reference for legal page layout)

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Container.astro
- apps/control-plane/src/pages/terms.astro (reference for legal page structure)

## Task
Create the Acceptable Use policy page for WiseStackAI at /acceptable-use.

### What to generate

1. **Acceptable Use page** at `apps/control-plane/src/pages/acceptable-use.astro`

   - Same layout pattern as terms.astro: MarketingLayout, Container, max-w-3xl,
     prose for body. Title "Acceptable Use", meta description, "Last updated" date.
   - Sections (with anchored IDs where useful):
     1. Introduction — use of WiseStackAI must comply with this policy.
     2. Permitted use — use for lawful purposes, in accordance with terms and docs.
     3. Prohibited use — you may not: violate laws; infringe IP; attempt unauthorized
        access; abuse or overload systems; use for harmful or illegal content generation;
        resell or sublicense without agreement; reverse engineer or circumvent controls.
     4. Enforcement — we may suspend or terminate accounts that violate this policy.
     5. Changes — we may update this policy; material changes communicated as in Terms.
     6. Contact — questions to legal@wisestackai.com or as in Terms.
   - Placeholder content; legal review required before go-live. Prose, dark mode, responsive.
```

**Verification:**
- Page loads at `/acceptable-use`.
- Footer "Acceptable Use" link works.
- Sections present, readable. Dark mode and responsive.

---

## After All Footer Page Tasks

Once FP.0–FP.9 are complete:

- Every link in `Footer.astro` resolves to a page or in-page anchor.
- `/features` has `#model-registry`, `#evaluations`, `#drift-monitoring` (verified or added in FP.0).
- New pages: `/docs`, `/docs/api`, `/changelog`, `/status`, `/careers`, `/contact`, `/partners`, `/cookies`, `/acceptable-use`.

### Full footer route list (after plan)

| Route             | Page file              |
|-------------------|------------------------|
| `/`               | index.astro            |
| `/features`       | features.astro (+ anchors) |
| `/pricing`        | pricing.astro          |
| `/blog`           | blog/index.astro       |
| `/docs`           | docs/index.astro       |
| `/docs/api`       | docs/api.astro         |
| `/changelog`      | changelog.astro        |
| `/status`         | status.astro           |
| `/about`          | about.astro            |
| `/careers`        | careers.astro          |
| `/contact`        | contact.astro          |
| `/partners`       | partners.astro         |
| `/terms`          | terms.astro            |
| `/privacy`        | privacy.astro          |
| `/cookies`        | cookies.astro          |
| `/acceptable-use` | acceptable-use.astro    |

### Context file quick reference

| File | When to include |
|------|------------------|
| `docs/00-llm-context/coding-standards.md` | Every task |
| `apps/control-plane/src/marketing/layouts/MarketingLayout.astro` | Every page task |
| `apps/control-plane/src/marketing/components/Container.astro` | Legal and doc-style pages |
| `apps/control-plane/src/marketing/components/Section.astro`, `SectionHeading.astro` | Multi-section marketing pages |
| `apps/control-plane/src/styles/features/marketing.css` | When using mkt-* classes |
| `apps/control-plane/src/pages/terms.astro` or `privacy.astro` | When matching legal page layout |
