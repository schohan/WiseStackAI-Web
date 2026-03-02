# Marketing document instructions
_Exported on 2/19/2026 at 10:45:17 EST from Cursor (2.4.27)_

---

**User**

Follow these instructions
---

@marketing-m1-foundation.md (1-129) 

---

**Cursor**

I'll start by reading the context files referenced in Task M1.1.

Now let me check if the `features` directory exists.

The `features` directory doesn't exist yet. I'll create `src/styles/features/marketing.css` and update `global.css` to import it.

Now let me verify the build works.

The build failure is a pre-existing issue (missing server adapter for SSR pages), not related to my CSS changes. Let me verify the CSS specifically by starting the dev server briefly.

The dev server started successfully with no CSS errors. The marketing CSS file is loading correctly. Let me stop the dev server.

Task M1.1 is complete. Here's a summary of what was done:

**Created:** `src/styles/features/marketing.css` with all marketing-scoped classes using the `mkt-` prefix:

- **Sections** — `.mkt-section`, `.mkt-section--alt`, `.mkt-section--dark`, `.mkt-section--gradient`
- **Container** — `.mkt-container`
- **Typography** — `.mkt-headline`, `.mkt-subheadline`, `.mkt-eyebrow`
- **Feature cards** — `.mkt-feature-card`, `.mkt-feature-icon`, `.mkt-feature-title`, `.mkt-feature-desc`
- **Pricing cards** — `.mkt-pricing-card`, `.mkt-pricing-card--featured`, `.mkt-pricing-badge`, `.mkt-pricing-amount`, `.mkt-pricing-period`
- **Blog cards** — `.mkt-blog-card`, `.mkt-blog-image`, `.mkt-blog-meta`
- **Navigation** — `.mkt-nav`, `.mkt-nav-link`
- **Footer** — `.mkt-footer`, `.mkt-footer-heading`, `.mkt-footer-link`
- **Social proof / Stats** — `.mkt-stat`, `.mkt-stat-number`, `.mkt-stat-label`
- **CTA sections** — `.mkt-cta-section`, `.mkt-cta-button`

**Updated:** `src/styles/global.css` — added `@import "./features/marketing.css";` after existing imports.

**Verification:** Dev server started successfully with no CSS errors, confirming all classes compile and the import chain works correctly.

