# Phase M1 — Marketing Foundation

Build the layout, navigation, footer, marketing CSS, and reusable section primitives. After this phase, every marketing page has a consistent structure with responsive navigation, a polished footer, and a set of reusable layout components.

---

## Task Dependency Graph

```
M1.1 Marketing CSS
 └─► M1.5 Section/Container Primitives
       └─► M1.2 MarketingLayout
             ├─► M1.3 Navbar
             └─► M1.4 Footer
```

---

## Task M1.1 — Marketing CSS

**What gets built:**
- Marketing-scoped CSS classes at `src/styles/features/marketing.css`
- Updated `src/styles/global.css` to import the new file

**Context files to attach:**
- `docs/04-llm-context/coding-standards.md` (CSS & Tailwind section)
- `src/styles/theme.css`
- `src/styles/components.css`

### Prompt

```
## Context files (attached)
- docs/04-llm-context/coding-standards.md (CSS & Tailwind section — full details)
- src/styles/theme.css (design tokens)
- src/styles/components.css (existing shared classes)

## Task
Create a marketing-scoped CSS file for the WiseStackAI marketing website.

### What to generate

1. **Marketing CSS** at `src/styles/features/marketing.css`

   Create marketing-specific component classes using the `mkt-` prefix. All colors must use
   theme tokens from theme.css. All classes use @apply to compose Tailwind utilities.

   Classes to create:

   **Sections:**
   - `.mkt-section` — full-width section with generous vertical padding (py-20 lg:py-28),
     alternating background support
   - `.mkt-section--alt` — alternate background (bg-slate-50 dark:bg-gray-900)
   - `.mkt-section--dark` — dark background section (bg-brand-950 text-white)
   - `.mkt-section--gradient` — gradient background from brand-900 to brand-950

   **Container:**
   - `.mkt-container` — max-w-7xl mx-auto px-4 sm:px-6 lg:px-8

   **Typography:**
   - `.mkt-headline` — text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight
   - `.mkt-subheadline` — text-xl sm:text-2xl text-slate-600 dark:text-slate-400
     max-w-3xl (for centered subtitles under headlines)
   - `.mkt-eyebrow` — text-sm font-semibold uppercase tracking-wider text-brand-600
     dark:text-brand-400

   **Feature cards:**
   - `.mkt-feature-card` — rounded-card border bg-white dark:bg-gray-800
     border-slate-200 dark:border-gray-700 p-6 sm:p-8 transition-all duration-200
     hover:shadow-elevated hover:border-brand-300 dark:hover:border-brand-600
   - `.mkt-feature-icon` — w-12 h-12 rounded-xl bg-brand-50 dark:bg-brand-950
     flex items-center justify-center text-brand-600 dark:text-brand-400 mb-4
   - `.mkt-feature-title` — text-lg font-semibold text-slate-900 dark:text-white mb-2
   - `.mkt-feature-desc` — text-sm text-slate-600 dark:text-slate-400 leading-relaxed

   **Pricing cards:**
   - `.mkt-pricing-card` — card class + p-8 flex flex-col relative
   - `.mkt-pricing-card--featured` — mkt-pricing-card with ring-2 ring-brand-500
     shadow-elevated scale-105 z-10
   - `.mkt-pricing-badge` — absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2
     bg-brand-600 text-white text-xs font-semibold px-4 py-1 rounded-badge
   - `.mkt-pricing-amount` — text-5xl font-bold text-slate-900 dark:text-white
   - `.mkt-pricing-period` — text-base font-normal text-slate-500

   **Blog cards:**
   - `.mkt-blog-card` — card class overflow-hidden hover:shadow-elevated transition-all
   - `.mkt-blog-image` — w-full h-48 object-cover
   - `.mkt-blog-meta` — text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2

   **Navigation:**
   - `.mkt-nav` — fixed top-0 w-full z-50 backdrop-blur-lg bg-white/80
     dark:bg-gray-950/80 border-b border-slate-200/50 dark:border-gray-800/50
   - `.mkt-nav-link` — text-sm font-medium text-slate-700 dark:text-slate-300
     hover:text-brand-600 dark:hover:text-brand-400 transition-colors

   **Footer:**
   - `.mkt-footer` — bg-slate-900 dark:bg-gray-950 text-slate-400 py-16
   - `.mkt-footer-heading` — text-sm font-semibold text-white uppercase tracking-wider mb-4
   - `.mkt-footer-link` — text-sm text-slate-400 hover:text-white transition-colors

   **Social proof / Stats:**
   - `.mkt-stat` — text-center
   - `.mkt-stat-number` — text-4xl sm:text-5xl font-bold text-brand-600 dark:text-brand-400
   - `.mkt-stat-label` — text-sm text-slate-600 dark:text-slate-400 mt-1

   **CTA sections:**
   - `.mkt-cta-section` — mkt-section--gradient text-center py-20 lg:py-28
   - `.mkt-cta-button` — btn inline-flex items-center gap-2 bg-white text-brand-700
     px-8 py-4 text-lg font-semibold rounded-button shadow-elevated
     hover:bg-brand-50 transition-all

2. **Update** `src/styles/global.css` — add `@import "./features/marketing.css";`
   after the existing imports.

### Constraints
- All colors use theme tokens — no hard-coded hex/rgb
- Follow BEM-inspired naming with `mkt-` prefix per coding-standards.md
- Support both light and dark mode on every class
- Use @apply to compose Tailwind utilities
- Do not duplicate any classes already in components.css
```

**Verification:**
- Application builds without CSS errors
- Marketing classes are available and render correctly in both modes
- `global.css` imports the new file

---

## Task M1.2 — MarketingLayout

**What gets built:**
- `src/marketing/layouts/MarketingLayout.astro` — full marketing page layout with SEO

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md`
- `src/styles/theme.css`
- `src/layouts/Layout.astro` (existing base layout for reference)

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md (route separation, file organization)
- docs/04-llm-context/coding-standards.md (Astro pages section)
- src/styles/theme.css (design tokens)
- src/layouts/Layout.astro (existing base layout for reference)

## Task
Create the MarketingLayout component for WiseStackAI's marketing website.

### What to generate

1. **MarketingLayout** at `src/marketing/layouts/MarketingLayout.astro`

   This is the outer shell for all marketing pages. It provides:

   **Props interface:**
   - `title: string` — page title (appended with " | WiseStackAI")
   - `description?: string` — meta description for SEO (defaults to product tagline)
   - `ogImage?: string` — Open Graph image URL (defaults to a branded default)
   - `canonicalUrl?: string` — canonical URL for SEO
   - `noindex?: boolean` — set to true for pages that shouldn't be indexed

   **Head section:**
   - Charset, viewport meta
   - Title tag: `{title} | WiseStackAI`
   - Meta description
   - Open Graph tags: og:title, og:description, og:image, og:url, og:type (website)
   - Twitter card tags: twitter:card (summary_large_image), twitter:title, twitter:description, twitter:image
   - Canonical URL link
   - Robots meta tag (if noindex)
   - Favicon links
   - Preconnect to Google Fonts
   - Import for Inter and JetBrains Mono fonts from Google Fonts
   - Import `src/styles/global.css`

   **Body structure:**
   ```
   <body class="min-h-screen flex flex-col bg-white dark:bg-gray-950 text-slate-900 dark:text-slate-100 font-sans">
     <Navbar />
     <main class="flex-1">
       <slot />
     </main>
     <Footer />
   </body>
   ```

   - Import and render Navbar component (placeholder for now — create a minimal version)
   - Import and render Footer component (placeholder for now — create a minimal version)
   - Main content area uses `<slot />` for page content
   - Add structured data (JSON-LD) for Organization schema:
     name: "WiseStackAI", url, logo, description

   **Minimal Navbar placeholder** (until M1.3):
   - Render a simple `<nav>` with the WiseStackAI logo/text and placeholder links

   **Minimal Footer placeholder** (until M1.4):
   - Render a simple `<footer>` with copyright text

### Constraints
- Astro component — no client JS unless necessary
- Import only from src/marketing/ and src/components/ui/
- Use theme tokens for all colors
- Support dark mode
- Follow coding-standards.md Astro page patterns
```

**Verification:**
- Create a test page that uses MarketingLayout — renders with nav, content, footer
- View page source — SEO meta tags are present
- Page is responsive and supports dark mode

---

## Task M1.3 — Navbar Component

**What gets built:**
- `src/marketing/components/Navbar.astro` — responsive marketing navigation
- `src/marketing/components/NavbarMobile.svelte` — mobile menu (Svelte 5 interactive island)

**Context files to attach:**
- `docs/04-llm-context/system-summary.md`
- `docs/04-llm-context/coding-standards.md` (Svelte 5 section)
- `docs/01-product/personas-for-marketing.md` (to understand the audience)
- `src/styles/features/marketing.css` (mkt-nav, mkt-nav-link classes)

### Prompt

```
## Context files (attached)
- docs/04-llm-context/system-summary.md (route separation, product overview)
- docs/04-llm-context/coding-standards.md (Svelte 5 runes, Astro patterns)
- docs/01-product/personas-for-marketing.md (target audience context)
- src/styles/features/marketing.css (mkt-nav, mkt-nav-link classes)

## Task
Build the responsive marketing navbar for WiseStackAI.

### What to generate

1. **Navbar** at `src/marketing/components/Navbar.astro`

   A fixed-position navigation bar that is transparent and becomes opaque on scroll.

   **Structure:**
   ```
   <nav class="mkt-nav">
     <div class="mkt-container flex items-center justify-between h-16">
       <!-- Logo -->
       <a href="/" class="flex items-center gap-2">
         <span class="text-xl font-bold text-brand-600">WiseStack</span>
         <span class="text-xl font-bold text-slate-900 dark:text-white">AI</span>
       </a>

       <!-- Desktop nav links (hidden on mobile) -->
       <div class="hidden md:flex items-center gap-8">
         <a href="/features" class="mkt-nav-link">Features</a>
         <a href="/pricing" class="mkt-nav-link">Pricing</a>
         <a href="/blog" class="mkt-nav-link">Blog</a>
         <a href="/about" class="mkt-nav-link">About</a>
       </div>

       <!-- Desktop CTA (hidden on mobile) -->
       <div class="hidden md:flex items-center gap-4">
         <a href="/login" class="mkt-nav-link">Log in</a>
         <a href="/register" class="btn--primary text-sm px-4 py-2">Get Started Free</a>
       </div>

       <!-- Mobile menu button (shown on mobile only) -->
       <NavbarMobile client:load />
     </div>
   </nav>
   ```

   - The navbar has a height spacer below it so content doesn't hide under the fixed nav
   - Active page link detection: highlight current page link with text-brand-600
   - Uses Astro.url.pathname to determine active link

2. **NavbarMobile** at `src/marketing/components/NavbarMobile.svelte`

   A Svelte 5 component for the mobile hamburger menu.

   **Behavior:**
   - Shows a hamburger icon (3 lines) on mobile (md:hidden)
   - On click, toggles a full-screen overlay menu
   - Menu slides in from the right with a smooth transition
   - Menu contains all nav links (Features, Pricing, Blog, About)
   - Menu contains auth CTAs (Log in, Get Started Free)
   - Clicking a link or the close button (X icon) closes the menu
   - Clicking outside the menu closes it
   - Body scroll is locked when menu is open
   - Uses escape key to close

   **Svelte 5 patterns:**
   - `let isOpen = $state(false);`
   - Use $effect for body scroll lock
   - Use callback props pattern per coding standards

   **Styling:**
   - Use marketing CSS classes and Tailwind utilities
   - Hamburger icon: 3 horizontal lines that animate to an X when open
   - Menu background: bg-white dark:bg-gray-900 with backdrop blur
   - Smooth transition (transform + opacity)

### Constraints
- Svelte 5 runes only — no Svelte 4 syntax
- Navbar.astro is a static Astro component — no client JS
- NavbarMobile.svelte is hydrated with client:load for interactivity
- All colors from theme tokens
- Support dark mode
- Accessible: proper aria-labels, aria-expanded, focus management
```

**Verification:**
- Desktop: logo + links + CTA displayed inline
- Mobile: hamburger icon visible, clicking opens full-screen menu
- Active page link is highlighted
- Menu closes on link click, outside click, or Escape key

---

## Task M1.4 — Footer Component

**What gets built:**
- `src/marketing/components/Footer.astro` — site-wide marketing footer

**Context files to attach:**
- `docs/04-llm-context/coding-standards.md`
- `docs/01-product/personas-for-marketing.md`
- `src/styles/features/marketing.css` (mkt-footer classes)

### Prompt

```
## Context files (attached)
- docs/04-llm-context/coding-standards.md (Astro component patterns)
- docs/01-product/personas-for-marketing.md (audience context)
- src/styles/features/marketing.css (mkt-footer, mkt-footer-heading, mkt-footer-link)

## Task
Build the marketing website footer for WiseStackAI.

### What to generate

1. **Footer** at `src/marketing/components/Footer.astro`

   A comprehensive, multi-column footer with the following sections:

   **Structure:**
   ```
   <footer class="mkt-footer">
     <div class="mkt-container">
       <!-- Main grid: 4 columns on desktop, responsive -->
       <div class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-8 lg:gap-12">

         <!-- Brand column (spans 1 on md, 1 on lg) -->
         Logo + tagline + social icons (LinkedIn, Twitter/X, GitHub)

         <!-- Product column -->
         Heading: "Product"
         Links: Features, Pricing, Model Registry, Evaluations, Drift Monitoring

         <!-- Resources column -->
         Heading: "Resources"
         Links: Blog, Documentation, API Reference, Changelog, Status

         <!-- Company column -->
         Heading: "Company"
         Links: About, Careers, Contact, Partners

         <!-- Legal column -->
         Heading: "Legal"
         Links: Terms of Service, Privacy Policy, Cookie Policy, Acceptable Use
       </div>

       <!-- Bottom bar: copyright + additional links -->
       <div class="border-t border-slate-800 mt-12 pt-8 flex flex-col sm:flex-row
                    items-center justify-between gap-4 text-sm text-slate-500">
         <p>© 2025 WiseStackAI. All rights reserved.</p>
         <div class="flex items-center gap-4">
           <a href="/terms" class="mkt-footer-link">Terms</a>
           <a href="/privacy" class="mkt-footer-link">Privacy</a>
         </div>
       </div>
     </div>
   </footer>
   ```

   **Social icons:** Use simple inline SVGs for LinkedIn, Twitter/X, and GitHub icons.
   Keep them small (w-5 h-5) with hover color transition.

   **Responsiveness:**
   - 1 column on very small screens
   - 2 columns on small screens
   - 4-5 columns on desktop
   - Brand column can span full width on mobile

### Constraints
- Astro component — no client JS
- All colors from theme tokens
- Use mkt-footer CSS classes
- Links use mkt-footer-link for consistent hover styling
- Accessible: all links are semantic <a> tags
```

**Verification:**
- Footer renders on all marketing pages via MarketingLayout
- All links are present and point to correct routes
- Responsive at all breakpoints
- Social icons display and have hover effects

---

## Task M1.5 — Reusable Marketing Primitives

**What gets built:**
- `src/marketing/components/Section.astro` — section wrapper
- `src/marketing/components/SectionHeading.astro` — section title + subtitle
- `src/marketing/components/Container.astro` — max-width container

**Context files to attach:**
- `docs/04-llm-context/coding-standards.md`
- `src/styles/features/marketing.css` (mkt-section, mkt-container, mkt-headline classes)

### Prompt

```
## Context files (attached)
- docs/04-llm-context/coding-standards.md (Astro component patterns)
- src/styles/features/marketing.css (mkt-section, mkt-container, mkt-headline, mkt-subheadline, mkt-eyebrow)

## Task
Create reusable marketing layout primitives for WiseStackAI.

### What to generate

1. **Container** at `src/marketing/components/Container.astro`

   Props:
   - `class?: string` — additional CSS classes

   Renders:
   ```html
   <div class:list={["mkt-container", Astro.props.class]}>
     <slot />
   </div>
   ```

2. **Section** at `src/marketing/components/Section.astro`

   Props:
   - `variant?: "default" | "alt" | "dark" | "gradient"` — background variant
   - `id?: string` — anchor ID for navigation
   - `class?: string` — additional CSS classes

   Renders:
   ```html
   <section
     id={id}
     class:list={[
       "mkt-section",
       variant === "alt" && "mkt-section--alt",
       variant === "dark" && "mkt-section--dark",
       variant === "gradient" && "mkt-section--gradient",
       Astro.props.class,
     ]}
   >
     <Container>
       <slot />
     </Container>
   </section>
   ```

3. **SectionHeading** at `src/marketing/components/SectionHeading.astro`

   Props:
   - `eyebrow?: string` — small label above the headline
   - `title: string` — main headline
   - `subtitle?: string` — descriptive text below the headline
   - `align?: "left" | "center"` — text alignment (default: center)
   - `dark?: boolean` — if true, adjust text colors for dark background sections

   Renders:
   ```html
   <div class:list={[
     "mb-12 lg:mb-16",
     align === "center" ? "text-center" : "text-left",
     align === "center" && "max-w-3xl mx-auto"
   ]}>
     {eyebrow && <p class="mkt-eyebrow mb-3">{eyebrow}</p>}
     <h2 class:list={[
       "mkt-headline",
       dark ? "text-white" : "text-slate-900 dark:text-white"
     ]}>{title}</h2>
     {subtitle && (
       <p class:list={[
         "mkt-subheadline mt-4",
         align === "center" && "mx-auto",
         dark ? "text-slate-300" : ""
       ]}>{subtitle}</p>
     )}
   </div>
   ```

### Constraints
- Pure Astro components — no client JS
- Use marketing CSS classes from marketing.css
- Support dark mode and dark background sections
- Props have sensible defaults
- Clean, minimal implementations
```

**Verification:**
- Each component renders correctly with all prop combinations
- Section variants show different backgrounds
- SectionHeading renders all parts conditionally (eyebrow, title, subtitle)
- Components compose well together

---

## After Phase M1

Once all M1 tasks are complete, you have:
- A polished marketing layout with responsive nav and footer
- A marketing CSS system with consistent, themed component classes
- Reusable layout primitives for building any marketing page quickly
- SEO meta tags and structured data on every page

Proceed to **Phase M2** to build the core marketing pages (Homepage, Features, Pricing).
