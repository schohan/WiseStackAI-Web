# Marketing document instructions
_Exported on 2/19/2026 at 10:47:26 EST from Cursor (2.4.27)_

---

**User**

now follow these instructions
---
@marketing-m1-foundation.md (130-215) 

---

**Cursor**

Let me start by reading all the context files referenced in the task.

Now let me check the existing project structure and the global.css file.

Good, I have all the context I need. Let me create the MarketingLayout and its placeholder components.

Now let me check the directory structure to make sure I create files in the right places.

Now let me create the Navbar placeholder first, then the Footer, then the MarketingLayout.

Now the main layout.

Now update the index page to use MarketingLayout as a test page.

Let me verify the build compiles and check for lint errors.

The 39 errors are all pre-existing (in test files), not from my changes. The linter shows no errors on any of the newly created files. Let me also do a quick build to make sure the pages render.

That's expected — this is an SSR project that needs a server adapter for `astro build`. Let me try the dev server instead.

Dev server is running on port 4324. Let me verify the page renders correctly by fetching it.

The page renders correctly. Let me verify the key elements are all present — nav, footer, structured data, and SEO tags.

All 14 required elements are present. Let me stop the dev server and mark the task complete.

Task M1.2 is complete. Here's a summary of what was created:

### Files created

**`src/marketing/layouts/MarketingLayout.astro`** — The main marketing layout with:
- **Props**: `title`, `description?`, `ogImage?`, `canonicalUrl?`, `noindex?`
- **Head section**: charset, viewport, title (`{title} | WiseStackAI`), meta description, full Open Graph tags (title, description, image, url, type), Twitter Card tags (summary_large_image), canonical URL, conditional robots noindex, favicon, Google Fonts preconnect + Inter/JetBrains Mono import, `global.css` import
- **Body structure**: `Navbar` → `<main><slot /></main>` → `Footer`, with dark mode support via theme tokens
- **JSON-LD**: Organization schema with name, url, logo, and description

**`src/marketing/components/Navbar.astro`** — Minimal placeholder with:
- WiseStackAI logo + brand name
- Placeholder nav links (Features, Pricing, Blog)
- Login / Get Started CTA buttons
- Uses `mkt-nav` and `mkt-nav-link` classes from `marketing.css`

**`src/marketing/components/Footer.astro`** — Minimal placeholder with:
- Copyright text with dynamic year
- Privacy and Terms links
- Uses `mkt-footer` and `mkt-footer-link` classes

### Verification
- Updated `src/pages/index.astro` to use `MarketingLayout` as a test page
- Dev server confirmed all 14 required elements render: OG tags, Twitter Card tags, canonical URL, JSON-LD structured data, `<nav>`, `<main>`, `<footer>`
- No lint errors introduced

