# Phase M2 — Core Marketing Pages

Build the three primary marketing pages: Homepage, Features, and Pricing. These pages drive awareness, communicate value, and convert visitors into users. Each page is built from the reusable primitives created in Phase M1.

**Prerequisite:** Phase M1 complete (MarketingLayout, Navbar, Footer, marketing CSS, Section/Container primitives)

---

## Task Dependency Graph

```
M1 (Foundation) ─► M2.1 Homepage
                 ─► M2.2 Features Page
                 ─► M2.3 Pricing Page
```

All three pages can be built in parallel once M1 is complete.

---

## Task M2.1 — Homepage

**What gets built:**
- `apps/control-plane/src/pages/index.astro` — the marketing homepage
- Several section components in `apps/control-plane/src/marketing/components/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/personas-for-marketing.md`
- `docs/00-product/user-stories-by-module.md` (Enterprise Problems Reference, Tier Overview)
- `apps/control-plane/src/styles/features/marketing.css`
- `apps/control-plane/src/styles/theme.css`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md (Astro pages, CSS section)
- docs/00-product/personas-for-marketing.md (5 personas with pain points and buying triggers)
- docs/00-product/user-stories-by-module.md (Enterprise Problems Reference at the top, feature tiers)
- apps/control-plane/src/styles/features/marketing.css (all mkt-* classes)
- apps/control-plane/src/styles/theme.css (design tokens)
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro
- apps/control-plane/src/marketing/components/SectionHeading.astro
- apps/control-plane/src/marketing/components/Container.astro

## Task
Build the WiseStackAI marketing homepage. This is the primary landing page that must tell a
compelling story: from the problem enterprises face → how WiseStackAI solves it → why they
should get started now.

### Product context

WiseStackAI is a vendor-neutral decision intelligence platform for enterprise AI infrastructure.
It helps teams:
- Evaluate 100+ LLM models against their actual workload (not generic benchmarks)
- Get three-tier recommendations (Performance / Budget / Balanced) in minutes, not weeks
- Monitor for drift (pricing changes, capability updates, deprecations)
- Enforce compliance and cost guardrails across all teams
- Maintain an audit trail of every AI infrastructure decision

The five enterprise problems (from PRD / `user-stories-by-module.md` context):
1. Decision complexity at scale — 40-80 hours per AI initiative
2. Re-evaluation burden — best choice goes stale within days
3. Compliance and governance risk — 60-80% of options non-compliant
4. Cost leakage — 3-5x overspend
5. Fragmented tooling — no audit trail, no system of record

### What to generate

1. **Hero section** at `apps/control-plane/src/marketing/components/Hero.astro`

   The hero is the first thing visitors see. It must immediately communicate value.

   Structure:
   - Eyebrow text: "AI Infrastructure Decision Intelligence"
   - Headline: A compelling, benefit-focused headline that speaks to the core value.
     Example direction: "Stop Guessing Which AI Model to Use"
     or "The Decision Intelligence Platform for Enterprise AI"
   - Subtitle: 1-2 sentences explaining what WiseStackAI does concretely.
     Example: "Evaluate 100+ LLM models against your actual workload. Get data-driven
     recommendations in minutes, not weeks. Enforce compliance and cost guardrails across
     every team."
   - Primary CTA: "Get Started Free" → links to /register
   - Secondary CTA: "See How It Works" → links to #how-it-works or /features
   - Visual: A stylized illustration area (use a placeholder gradient card or abstract
     geometric pattern that evokes a dashboard/analytics vibe using brand colors).
     This area will be replaced with a real product screenshot later.
   - Trust indicators below the hero: "Trusted by engineering teams at..." with
     placeholder company logos (use gray rectangles as placeholders)

   Design:
   - Full viewport height on desktop (min-h-[calc(100vh-4rem)])
   - Gradient background: subtle brand gradient or clean white with accent shapes
   - CTA buttons are prominent and well-spaced
   - Responsive: stacks vertically on mobile

2. **Problem section** at `apps/control-plane/src/marketing/components/ProblemSection.astro`

   Structure:
   - SectionHeading: eyebrow "The Problem", title "Enterprise AI Decisions Are Broken"
   - Five problem cards in a grid (2-3 columns), each with:
     - An icon (use inline SVG or emoji placeholder)
     - Problem name
     - Quantified pain metric (e.g., "40-80 hours" or "3-5x overspend")
     - One-line description
   - Use data from the Enterprise Problems Reference in the PRD and `user-stories-by-module.md`
   - Cards use mkt-feature-card styling

3. **Solution section** at `apps/control-plane/src/marketing/components/SolutionSection.astro`

   Shows how WiseStackAI addresses each problem. Maps to the core workflow.

   Structure:
   - SectionHeading: eyebrow "The Solution", title "One Platform for Every AI Decision"
   - A visual workflow showing the core loop:
     Browse Registry → Create Preset → Upload Golden Dataset → Run Evaluation →
     Get Recommendation → Monitor Drift
   - Each step is a small card or timeline item with an icon, title, and brief description
   - Use variant="alt" for background contrast

4. **Feature highlights** at `apps/control-plane/src/marketing/components/FeatureHighlights.astro`

   Show the top 6 features that resonate across personas.

   Structure:
   - SectionHeading: eyebrow "Key Features", title "Everything You Need to Choose with Confidence"
   - 6 feature cards in a 2x3 or 3x2 grid, each with:
     - Icon (inline SVG or placeholder)
     - Feature name
     - 2-3 sentence description
   - Features to highlight:
     1. Custom Evaluation with Golden Datasets — "Evaluate models against your production
        workload, not generic benchmarks."
     2. Three-Tier Recommendations — "Performance, Budget, and Balanced options for every
        decision."
     3. Continuous Drift Monitoring — "Know the moment a better option appears or a current
        choice degrades."
     4. Compliance Automation — "Automatically filter non-compliant providers before any
        evaluation begins."
     5. TCO Modeling & Cost Guardrails — "Forecast spend, set budgets, and eliminate 3-5x
        overspend."
     6. Audit-Ready Decision Trail — "Every decision documented, every approval traced,
        every audit satisfied."

5. **Persona CTA section** at `apps/control-plane/src/marketing/components/PersonaCTA.astro`

   Speak directly to each persona with a tailored message.

   Structure:
   - SectionHeading: eyebrow "Built For You", title "Purpose-Built for Every Role"
   - 3-5 persona cards (prioritize: Strategic Technologist, Practitioner, Guardian):
     - Role title
     - One key quote from their success metric (from personas-for-marketing.md)
     - 2-3 features they care about most
     - CTA: "See features for [role]" → links to /features
   - Use mkt-feature-card with subtle persona-colored accent (or consistent brand)

6. **Social proof / Stats section** at `apps/control-plane/src/marketing/components/SocialProof.astro`

   Structure:
   - SectionHeading: title "Designed for Enterprise Scale"
   - Stats row (3-4 stats): use mkt-stat classes
     - "100+" — Models Tracked
     - "40-80 hrs" — Saved Per AI Initiative
     - "60-80%" — Non-Compliant Options Filtered
     - "3-5x" — Overspend Eliminated
   - Optionally: a testimonial quote placeholder below stats

7. **Final CTA** at `apps/control-plane/src/marketing/components/FinalCTA.astro`

   The closing conversion push.

   Structure:
   - variant="gradient" background
   - Headline: "Ready to Make Smarter AI Decisions?"
   - Subtitle: "Start evaluating models against your actual workload today."
   - Primary CTA: "Get Started Free" → /register
   - Secondary CTA: "Talk to Sales" → mailto or /contact
   - Use mkt-cta-section and mkt-cta-button classes

8. **Homepage** at `apps/control-plane/src/pages/index.astro`

   Composes all sections in order:
   ```
   <MarketingLayout title="Decision Intelligence for Enterprise AI" description="...">
     <Hero />
     <ProblemSection />
     <SolutionSection />
     <FeatureHighlights />
     <PersonaCTA />
     <SocialProof />
     <FinalCTA />
   </MarketingLayout>
   ```

### Design guidelines
- Modern, clean, professional SaaS aesthetic
- Generous whitespace between sections
- Consistent use of brand colors for accents and CTAs
- Smooth scroll between sections when using anchor links
- All sections responsive (mobile-first approach)
- Dark mode support throughout
- Use subtle animations where appropriate (fade-in on scroll is optional, not required)

### Constraints
- All components are Astro (no client JS) unless interactivity requires Svelte
- Marketing components import only from apps/control-plane/src/marketing/ and apps/control-plane/src/components/ui/
- All colors from theme tokens — no hard-coded values
- Use mkt-* classes from marketing.css
- Use Section, SectionHeading, Container primitives from Phase M1
```

**Verification:**
- Homepage loads at `/` with all sections in order
- Each section tells a coherent part of the story
- CTAs point to correct routes (/register, /features, etc.)
- Page looks great on mobile, tablet, and desktop
- Dark mode works throughout

---

## Task M2.2 — Features Page

**What gets built:**
- `apps/control-plane/src/pages/features.astro`
- `apps/control-plane/src/marketing/components/FeatureShowcase.astro`
- `apps/control-plane/src/marketing/components/FeatureTabs.svelte` (interactive tier tabs)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/user-stories-by-module.md` (all tiers and use cases)
- `docs/00-product/personas-for-marketing.md` (persona-to-feature mapping)
- `apps/control-plane/src/styles/features/marketing.css`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md (Svelte 5 runes, CSS section)
- docs/00-product/user-stories-by-module.md (all tiers T1-T3 with use cases and features)
- docs/00-product/personas-for-marketing.md (Persona-to-Feature Mapping table)
- apps/control-plane/src/styles/features/marketing.css
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro
- apps/control-plane/src/marketing/components/SectionHeading.astro

## Task
Build the features page for WiseStackAI. This page showcases all product capabilities
organized by pricing tier, making it easy for each persona to find what matters to them.

### Product tiers and key features (from `user-stories-by-module.md`)

**Tier 1 — Team Plan (MVP)**
Target: AI/ML Engineers, Org Admins
- Browse & filter 100+ model registry with real-time metadata
- Create reusable requirement presets
- Multi-dimensional model analysis (performance, cost, compliance, latency)
- Three-tier recommendations (Performance / Budget / Balanced)
- Upload & manage golden datasets
- Custom evaluation against golden datasets
- Share & export evaluation results
- Decision history & audit trail

**Tier 2 — Platform / FinOps Plan**
Target: Platform Leads, Finance Users
- TCO dashboard — aggregate spend visibility across teams
- Cost simulation & forecasting (including hidden tokenizer costs)
- Cost guardrails — enforce budget limits per team/workload
- Drift monitoring & configuration (economic, pricing, capability, deprecation, terms)
- Drift alerts & response workflows
- Financial reports export (CFO-ready)
- Multi-workload preset management

**Tier 3 — Enterprise Governance Plan**
Target: Engineering Leaders, Platform Leads, Org Admins
- Compliance policy configuration (HIPAA, GDPR, SOC2, EU AI Act)
- Compliance dashboard — real-time posture monitoring
- Audit-ready report generation (decision, conformity, cost impact)
- Governance audit trail — immutable, searchable decision log
- Data residency filtering — geographic compliance
- SSO/SAML integration
- Role-based access control (custom roles, approval workflows)
- Integration channels (Slack, Jira, Webhooks, API keys)

### What to generate

1. **FeatureTabs** at `apps/control-plane/src/marketing/components/FeatureTabs.svelte`

   An interactive tabbed interface that lets visitors switch between tiers.

   **Behavior:**
   - Three tabs: "Team", "Platform / FinOps", "Enterprise Governance"
   - Each tab reveals the features for that tier
   - Smooth transition between tab panels
   - Default to "Team" tab
   - Each tab shows a brief tier description at the top, then a grid of feature cards

   **Svelte 5 patterns:**
   - `let activeTab = $state("team");`
   - Tab data defined as a typed array within the component
   - Each feature has: icon placeholder, name, description

   **Styling:**
   - Tab buttons use pill/underline style with brand accent on active tab
   - Feature cards use mkt-feature-card classes
   - Responsive: 1 col on mobile, 2 on tablet, 3 on desktop
   - Dark mode support

2. **FeatureShowcase** at `apps/control-plane/src/marketing/components/FeatureShowcase.astro`

   A static showcase for a "hero feature" — the evaluation workflow.

   Structure:
   - SectionHeading: eyebrow "Core Workflow", title "From Requirements to Recommendations in Minutes"
   - A step-by-step visual showing the workflow:
     Step 1: Define Requirements (preset) → Step 2: Upload Golden Dataset →
     Step 3: Run Evaluation → Step 4: Get 3 Recommendations → Step 5: Monitor for Drift
   - Each step has an icon, number, title, and 1-sentence description
   - Steps connected by arrows or a timeline line
   - Use variant="alt" background

3. **Persona-to-Feature mapping section** (inline in features.astro or separate component)

   Structure:
   - SectionHeading: title "Features for Every Role"
   - A grid or table mapping personas to their key features
   - Use data from the Persona-to-Feature Mapping table in personas-for-marketing.md
   - Three columns per persona card: role title, 3-4 key features they value, a quote

4. **Features page** at `apps/control-plane/src/pages/features.astro`

   Composes all sections:
   ```
   <MarketingLayout title="Features" description="...">
     <Section>
       <SectionHeading eyebrow="Features"
         title="Everything You Need for AI Infrastructure Decisions"
         subtitle="From individual evaluations to enterprise-wide governance..." />
     </Section>
     <FeatureShowcase />
     <Section>
       <FeatureTabs client:load />
     </Section>
     <PersonaFeatureMapping />
     <FinalCTA />
   </MarketingLayout>
   ```

### Design guidelines
- The page should feel comprehensive but not overwhelming
- Tier tabs are the primary navigation mechanism on this page
- Each feature card should be scannable — icon + title + 1-2 lines max
- Use visual hierarchy to guide the eye: workflow → tabs → personas → CTA
- Responsive and dark mode throughout

### Constraints
- FeatureTabs.svelte uses Svelte 5 runes only — no Svelte 4 syntax
- Astro components are static — no client JS
- FeatureTabs is hydrated with client:load
- All colors from theme tokens
- Use mkt-* classes from marketing.css
- Import FinalCTA from the homepage components (reuse, don't duplicate)
```

**Verification:**
- Features page loads at `/features`
- Tier tabs switch content smoothly
- All features for each tier are listed
- Persona mapping section shows correct feature associations
- Responsive and dark mode work

---

## Task M2.3 — Pricing Page

**What gets built:**
- `apps/control-plane/src/pages/pricing.astro`
- `apps/control-plane/src/marketing/components/PricingCards.astro`
- `apps/control-plane/src/marketing/components/PricingComparison.astro`
- `apps/control-plane/src/marketing/components/PricingFAQ.svelte` (interactive accordion)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/user-stories-by-module.md` (tier overview, revenue model)
- `docs/00-product/personas-for-marketing.md` (revenue alignment table)
- `apps/control-plane/src/styles/features/marketing.css`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md (Svelte 5 runes, CSS section)
- docs/00-product/user-stories-by-module.md (tier overview and revenue model)
- docs/00-product/personas-for-marketing.md (Revenue Alignment table)
- apps/control-plane/src/styles/features/marketing.css (mkt-pricing-* classes)
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro
- apps/control-plane/src/marketing/components/SectionHeading.astro

## Task
Build the pricing page for WiseStackAI. This page must clearly communicate the value at each
tier and make it easy for visitors to choose the right plan.

### Pricing tiers (from PRD / billing stories)

**Free Tier**
- For individual practitioners to try the platform
- Browse model registry
- 1 preset, 1 golden dataset
- Limited evaluations per month
- Price: $0

**Team Plan**
- For AI/ML teams doing active evaluation
- Everything in Free +
- Unlimited presets and golden datasets
- Unlimited evaluations
- Three-tier recommendations
- Decision history
- Share & export results
- Up to 10 team members
- Price: Placeholder — "$49/seat/month" (will be finalized)

**Platform Plan**
- For platform teams managing multiple AI initiatives
- Everything in Team +
- TCO dashboard & cost simulation
- Cost guardrails
- Drift monitoring & alerts
- Financial reports
- Multi-workload presets
- Unlimited team members
- Price: Placeholder — "$149/seat/month" (will be finalized)

**Enterprise Plan**
- For organizations needing governance and compliance
- Everything in Platform +
- Compliance policies (HIPAA, GDPR, SOC2, EU AI Act)
- Compliance dashboard
- Audit-ready reports
- Governance audit trail
- Data residency filtering
- SSO/SAML
- Custom RBAC
- Integration channels (Slack, Jira, Webhooks)
- Dedicated support
- Price: "Contact Sales"

### What to generate

1. **PricingCards** at `apps/control-plane/src/marketing/components/PricingCards.astro`

   Four pricing cards displayed horizontally (or stacked on mobile).

   Structure for each card:
   - Tier name
   - Brief description (one line)
   - Price (with billing period)
   - "Most Popular" badge on the Team plan (use mkt-pricing-badge)
   - CTA button: "Get Started Free" (Free), "Start Free Trial" (Team, Platform),
     "Contact Sales" (Enterprise)
   - Feature list with checkmarks showing what's included
   - The Team plan card is visually elevated (mkt-pricing-card--featured)

   Design:
   - Cards use mkt-pricing-card classes
   - Price uses mkt-pricing-amount and mkt-pricing-period
   - Features list uses checkmark SVG icons
   - Enterprise card has a different CTA style (outline button instead of filled)
   - Responsive: 1 column on mobile, 2 on tablet, 4 on desktop

2. **PricingComparison** at `apps/control-plane/src/marketing/components/PricingComparison.astro`

   A detailed feature comparison table showing exactly what's included in each tier.

   Structure:
   - Table with feature categories (rows) and tiers (columns)
   - Categories: Core Features, Evaluation, Cost Management, Compliance & Governance,
     Integrations, Support
   - Each cell shows: checkmark (included), dash (not included), or a value
   - Sticky header on scroll (tier names always visible)
   - Responsive: on mobile, show a simplified version or horizontal scroll

   Feature rows to include:
   **Core Features:**
   - Model registry browsing: All tiers
   - Preset creation: Free (1), Team/Platform/Enterprise (Unlimited)
   - Multi-dimensional analysis: Team+
   - Three-tier recommendations: Team+

   **Evaluation:**
   - Golden dataset uploads: Free (1), Team+ (Unlimited)
   - Custom evaluations: Free (5/month), Team+ (Unlimited)
   - Share & export results: Team+
   - Decision history: Team+

   **Cost Management:**
   - TCO dashboard: Platform+
   - Cost simulation & forecasting: Platform+
   - Cost guardrails: Platform+
   - Financial reports: Platform+
   - Drift monitoring & alerts: Platform+

   **Compliance & Governance:**
   - Compliance policies: Enterprise
   - Compliance dashboard: Enterprise
   - Audit-ready reports: Enterprise
   - Governance audit trail: Enterprise
   - Data residency filtering: Enterprise
   - SSO/SAML: Enterprise

   **Integrations:**
   - API access: Team+ (rate limited), Platform+ (standard), Enterprise (unlimited)
   - Webhook integrations: Platform+
   - Slack/Jira: Enterprise

   **Support:**
   - Community: All
   - Email: Team+
   - Priority: Platform+
   - Dedicated: Enterprise

3. **PricingFAQ** at `apps/control-plane/src/marketing/components/PricingFAQ.svelte`

   An accordion-style FAQ section with common pricing questions.

   **Svelte 5 patterns:**
   - `let openIndex = $state<number | null>(null);`
   - Toggle function: if same index, close; otherwise open new one
   - Smooth height transition on open/close

   FAQ items:
   1. "Can I try WiseStackAI for free?" — Yes, the Free tier gives you access to...
   2. "What happens when my free evaluation limit is reached?" — You'll be prompted to
      upgrade to the Team plan...
   3. "Can I switch plans at any time?" — Yes, you can upgrade or downgrade...
   4. "Do you offer annual billing?" — Yes, annual plans come with a discount...
   5. "What payment methods do you accept?" — We accept all major credit cards...
   6. "Is there a discount for startups?" — Yes, qualifying startups get...
   7. "What's included in the Enterprise plan?" — Everything in Platform plus
      compliance, governance, SSO, and dedicated support...
   8. "How does seat-based pricing work?" — Each seat represents one user...

   Styling:
   - Each FAQ item has a button (question) and collapsible body (answer)
   - Chevron icon rotates when open
   - Smooth transition for opening/closing
   - Use card-like styling with borders between items
   - Dark mode support

4. **Pricing page** at `apps/control-plane/src/pages/pricing.astro`

   Composes all sections:
   ```
   <MarketingLayout title="Pricing" description="...">
     <Section>
       <SectionHeading eyebrow="Pricing"
         title="Simple, Transparent Pricing"
         subtitle="Start free. Scale as your team grows. Enterprise-grade when you need it." />
       <PricingCards />
     </Section>
     <Section variant="alt">
       <SectionHeading title="Compare Plans" />
       <PricingComparison />
     </Section>
     <Section>
       <SectionHeading title="Frequently Asked Questions" />
       <PricingFAQ client:load />
     </Section>
     <FinalCTA />
   </MarketingLayout>
   ```

### Design guidelines
- The pricing cards should be the visual centerpiece — clear, scannable, and action-oriented
- The "Most Popular" plan should stand out clearly
- The comparison table should be comprehensive but not overwhelming
- FAQ should address real objections and reduce friction
- Prices are placeholders — use realistic but clearly placeholder values

### Constraints
- PricingFAQ.svelte uses Svelte 5 runes only
- Astro components are static
- PricingFAQ hydrated with client:load
- All colors from theme tokens
- Use mkt-* classes from marketing.css
- Reuse FinalCTA from homepage
```

**Verification:**
- Pricing page loads at `/pricing`
- Four tier cards display with correct features and CTAs
- "Most Popular" badge appears on Team plan
- Comparison table shows all features across all tiers
- FAQ accordion opens/closes smoothly
- Responsive at all breakpoints, dark mode works

---

## After Phase M2

Once all M2 tasks are complete, you have:
- A homepage that tells a complete conversion story
- A features page with interactive tier tabs and persona mapping
- A pricing page with cards, comparison table, and FAQ
- All pages responsive, dark-mode ready, and using consistent design tokens

Proceed to **Phase M3** to build the authentication and conversion flow (Login, Register, /app bridge).
