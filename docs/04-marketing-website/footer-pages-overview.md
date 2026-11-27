# Footer-Linked Pages — Project Plan Overview

This document organizes the creation of all pages linked from the marketing website footer. Every footer link must resolve to a real page with appropriate content and layout.

---

## Goal

- **Inventory:** Capture every internal link in `apps/control-plane/src/marketing/components/Footer.astro`.
- **Coverage:** Ensure each link has a corresponding page (or in-page anchor where applicable).
- **Consistency:** All new pages use `MarketingLayout`, marketing CSS, and existing primitives (Section, Container, SectionHeading).
- **Quality:** Content is structured, SEO-friendly, and dark-mode ready.

---

## Footer Link Inventory

The footer is defined in `apps/control-plane/src/marketing/components/Footer.astro`. All internal routes and sections:

| Section   | Link label         | Route / target              | Type        |
|----------|--------------------|-----------------------------|------------|
| Brand    | Home               | `/`                         | Page       |
| Product  | Features           | `/features`                 | Page       |
| Product  | Pricing            | `/pricing`                  | Page       |
| Product  | Model Registry     | `/features#model-registry`  | Anchor     |
| Product  | Evaluations        | `/features#evaluations`     | Anchor     |
| Product  | Drift Monitoring   | `/features#drift-monitoring`| Anchor     |
| Resources| Blog               | `/blog`                     | Page       |
| Resources| Documentation      | `/docs`                     | Page       |
| Resources| API Reference      | `/docs/api`                 | Page       |
| Resources| Changelog          | `/changelog`                | Page       |
| Resources| Status             | `/status`                  | Page       |
| Company  | About              | `/about`                    | Page       |
| Company  | Careers            | `/careers`                  | Page       |
| Company  | Contact            | `/contact`                 | Page       |
| Company  | Partners           | `/partners`                 | Page       |
| Legal    | Terms of Service   | `/terms`                    | Page       |
| Legal    | Privacy Policy     | `/privacy`                  | Page       |
| Legal    | Cookie Policy      | `/cookies`                  | Page       |
| Legal    | Acceptable Use     | `/acceptable-use`          | Page       |
| Bottom   | Terms              | `/terms`                    | Page       |
| Bottom   | Privacy            | `/privacy`                  | Page       |

**External links (no page creation):** LinkedIn, X (Twitter), GitHub — out of scope.

---

## Page Status

| Route             | Page file (expected)     | Status   | Plan reference   |
|-------------------|--------------------------|----------|------------------|
| `/`               | `index.astro`            | Exists   | —                |
| `/features`       | `features.astro`         | Exists   | Verify anchors   |
| `/pricing`        | `pricing.astro`          | Exists   | —                |
| `/blog`           | `blog/index.astro`       | Exists   | —                |
| `/about`          | `about.astro`            | Exists   | —                |
| `/terms`          | `terms.astro`            | Exists   | —                |
| `/privacy`        | `privacy.astro`          | Exists   | —                |
| `/docs`           | `docs/index.astro`       | **Create** | FP.1          |
| `/docs/api`       | `docs/api.astro` or `docs/api/index.astro` | **Create** | FP.2 |
| `/changelog`      | `changelog.astro`        | **Create** | FP.3          |
| `/status`         | `status.astro`           | **Create** | FP.4          |
| `/careers`        | `careers.astro`          | **Create** | FP.5          |
| `/contact`        | `contact.astro`          | **Create** | FP.6          |
| `/partners`       | `partners.astro`         | **Create** | FP.7          |
| `/cookies`        | `cookies.astro`         | **Create** | FP.8          |
| `/acceptable-use` | `acceptable-use.astro`   | **Create** | FP.9          |

**Anchor targets on `/features`:** Ensure `id="model-registry"`, `id="evaluations"`, and `id="drift-monitoring"` exist so footer links work (covered in verification in the detailed plan).

---

## Phases

| Phase | Name            | Scope                                      | Dependencies |
|-------|-----------------|--------------------------------------------|--------------|
| **FP0** | Verification   | Confirm existing pages and feature anchors | None         |
| **FP1** | Resources      | Documentation landing, API reference, Changelog, Status | M1 (MarketingLayout) |
| **FP2** | Company        | Careers, Contact, Partners                 | M1           |
| **FP3** | Legal (extra)  | Cookie Policy, Acceptable Use              | M1           |

Tasks can be executed in parallel within each phase; FP1–FP3 can be parallelized after FP0.

---

## File Organization (after plan completion)

```
apps/control-plane/src/pages/
├── index.astro
├── features.astro          # must have #model-registry, #evaluations, #drift-monitoring
├── pricing.astro
├── about.astro
├── terms.astro
├── privacy.astro
├── cookies.astro           # FP.8
├── acceptable-use.astro    # FP.9
├── changelog.astro         # FP.3
├── status.astro            # FP.4
├── careers.astro           # FP.5
├── contact.astro           # FP.6
├── partners.astro          # FP.7
├── blog/
│   ├── index.astro
│   └── [...slug].astro
├── docs/
│   ├── index.astro         # FP.1 — Documentation landing
│   └── api.astro           # FP.2 — API Reference (or api/index.astro)
├── login.astro
├── register.astro
└── app/
    └── ...
```

---

## Definition of Done

- [ ] Every footer link (Product, Resources, Company, Legal, bottom bar) resolves to a valid page or anchor.
- [ ] `/features` has anchors `#model-registry`, `#evaluations`, `#drift-monitoring`.
- [ ] All new pages use `MarketingLayout`, `Container`, and marketing CSS (`mkt-*`).
- [ ] Legal pages (terms, privacy, cookies, acceptable-use) have clear structure and placeholder content suitable for legal review.
- [ ] Documentation and API pages provide clear entry points (and can later link to external docs or API specs).
- [ ] Changelog and Status pages are in place (content can be minimal or placeholder initially).
- [ ] Company pages (careers, contact, partners) are present and on-brand.
- [ ] All pages are responsive and support dark mode.
- [ ] No broken links when clicking through every footer link.

---

## Related docs

- **Footer component:** `apps/control-plane/src/marketing/components/Footer.astro`
- **Marketing layout:** `docs/06-project-plan/marketing-m1-foundation.md` (M1.2, M1.4)
- **Content & legal pattern:** `docs/06-project-plan/marketing-m4-content-legal.md`
- **Detailed tasks:** `docs/05-project-plan/footer-pages-plan.md`
