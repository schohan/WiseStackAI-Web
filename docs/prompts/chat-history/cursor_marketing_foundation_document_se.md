# Marketing foundation document sections
_Exported on 2/19/2026 at 11:09:53 EST from Cursor (2.4.27)_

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

