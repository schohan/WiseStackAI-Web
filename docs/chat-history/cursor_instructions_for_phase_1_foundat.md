# Instructions for phase 1 foundation
_Exported on 2/19/2026 at 09:27:46 EST from Cursor (2.4.27)_

---

**User**

follow these instructions
---
@phase-1-foundation.md (493-547) 

---

**Cursor**

Let me start by reading the referenced context files to understand the coding standards and system details.

Let me read the existing `global.css` to see what's currently in place.

Now I have everything I need. Let me set up the CSS foundation.

Now let me verify the build works.

The build failure is a pre-existing issue (missing server adapter for SSR), not related to CSS. Let me verify the CSS specifically by running the dev server briefly.

Let me check the dev server output for any CSS-specific errors.

There's a Tailwind v4 compatibility issue — `@apply` can't reference custom CSS classes, only Tailwind utilities. I need to restructure the components so modifiers don't `@apply` the base class. Instead, each modifier will include the full styles, matching BEM convention where users apply both base + modifier classes (`class="btn btn--primary"`).

There's still an error. The complex arbitrary values in `@apply` (like the SVG data URL) are causing parsing issues in Tailwind v4. Let me fix the components file — I'll move complex values to raw CSS properties.

The dev server may not have picked up the changes. Let me restart it.

No CSS errors. The dev server compiled cleanly and served a 200 response. Let me also verify the theme tokens are present in the compiled output.

Theme tokens are compiled and available. Let me stop the dev server.

All done. Here's a summary of what was created:

### Files created/updated

**`src/styles/theme.css`** — Design tokens via Tailwind v4 `@theme` directive:
- Brand colors (blue/indigo palette, 50–950 scale in oklch)
- Semantic colors: `success`, `warning`, `danger`, `info`
- Typography: Inter (sans), JetBrains Mono (mono)
- Border radii: `card` (0.75rem), `button` (0.5rem), `badge` (pill)
- Shadows: `card` and `elevated`

**`src/styles/base.css`** — Global defaults:
- Smooth scrolling, antialiased text
- Body with light/dark mode support (`bg-white`/`dark:bg-gray-950`)
- Selection colors using brand tokens

**`src/styles/components.css`** — Shared UI component classes (BEM-inspired):
- **Buttons:** `.btn`, `.btn--primary`, `.btn--secondary`, `.btn--danger`, `.btn--ghost`
- **Cards:** `.card`, `.card-header`, `.card-body`
- **Badges:** `.badge`, `.badge--success`, `.badge--warning`, `.badge--danger`, `.badge--info`
- **Modals:** `.modal`, `.modal-panel`, `.modal-header`, `.modal-body`, `.modal-footer`
- **Forms:** `.form-group`, `.form-label`, `.form-input`, `.form-select`, `.form-error`
- **Tables:** `.table`, `.table-header`, `.table-row`, `.table-cell`

**`src/styles/global.css`** — Updated import order:
`tailwindcss` → `theme.css` → `base.css` → `components.css`

### Note on Tailwind v4 compatibility

The coding standards show `@apply btn` inside modifier classes (e.g., `.btn--primary`). Tailwind v4 doesn't support `@apply` with custom CSS classes — only with Tailwind-generated utilities. I adapted by keeping `.btn` as a standalone base class and making modifiers contain only variant-specific styles. Usage follows standard BEM: `class="btn btn--primary"` (apply both base + modifier). The same pattern applies to `.badge` + `.badge--success`, etc.

