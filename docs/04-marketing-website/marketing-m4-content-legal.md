# Phase M4 — Content & Legal

Build the blog infrastructure, legal pages (terms, privacy), and about page. After this phase, the marketing website is complete with all pages, content infrastructure, and legal compliance.

**Prerequisite:** Phase M1 complete (MarketingLayout, Navbar, Footer, marketing CSS)

---

## Task Dependency Graph

```
M1 (Foundation) ─► M4.1 Blog Infrastructure
                 ─► M4.2 Terms of Service
                 ─► M4.3 Privacy Policy
                 ─► M4.4 About Page
```

All four tasks can be built in parallel.

---

## Task M4.1 — Blog Infrastructure

**What gets built:**
- Astro content collection configuration for blog posts
- `apps/control-plane/src/pages/blog/index.astro` — blog listing page
- `apps/control-plane/src/pages/blog/[...slug].astro` — blog post template
- `apps/control-plane/src/marketing/components/BlogCard.astro` — blog post preview card
- `apps/control-plane/src/marketing/components/BlogList.astro` — blog listing grid
- A sample blog post in `apps/control-plane/src/marketing/content/blog/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/styles/features/marketing.css` (mkt-blog-* classes)
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md (Astro patterns)
- apps/control-plane/src/styles/features/marketing.css (mkt-blog-card, mkt-blog-image, mkt-blog-meta)
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro
- apps/control-plane/src/marketing/components/SectionHeading.astro

## Task
Build the blog infrastructure for WiseStackAI's marketing website. The blog is a key SEO
and thought leadership channel targeting the five marketing personas.

### What to generate

1. **Content collection config** — Update or create the Astro content collection
   configuration to include a blog collection.

   In `apps/control-plane/src/content.config.ts` (or `src/content/config.ts` depending on Astro version):
   ```
   import { defineCollection, z } from "astro:content";
   import { glob } from "astro/loaders";

   const blog = defineCollection({
     loader: glob({ pattern: "**/*.{md,mdx}", base: "apps/control-plane/src/marketing/content/blog" }),
     schema: z.object({
       title: z.string(),
       description: z.string(),
       publishedAt: z.coerce.date(),
       updatedAt: z.coerce.date().optional(),
       author: z.object({
         name: z.string(),
         avatar: z.string().optional(),
         role: z.string().optional(),
       }),
       category: z.enum([
         "engineering",
         "product",
         "compliance",
         "finops",
         "industry",
         "guides",
       ]),
       tags: z.array(z.string()).default([]),
       image: z.string().optional(),
       imageAlt: z.string().optional(),
       featured: z.boolean().default(false),
       draft: z.boolean().default(false),
     }),
   });

   export const collections = { blog };
   ```

2. **BlogCard** at `apps/control-plane/src/marketing/components/BlogCard.astro`

   A card component for displaying a blog post preview.

   Props:
   - `post: CollectionEntry<"blog">` — the blog post entry

   Structure:
   ```html
   <article class="mkt-blog-card group">
     <a href={`/blog/${post.slug}`} class="block">
       {post.data.image && (
         <img src={post.data.image} alt={post.data.imageAlt || post.data.title}
              class="mkt-blog-image" />
       )}
       <div class="p-6">
         <div class="mkt-blog-meta mb-3">
           <span class="badge--info">{post.data.category}</span>
           <time datetime={post.data.publishedAt.toISOString()}>
             {post.data.publishedAt.toLocaleDateString("en-US", {
               year: "numeric", month: "long", day: "numeric"
             })}
           </time>
         </div>
         <h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-2
                     group-hover:text-brand-600 dark:group-hover:text-brand-400
                     transition-colors">
           {post.data.title}
         </h3>
         <p class="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
           {post.data.description}
         </p>
         <div class="flex items-center gap-2 mt-4">
           <span class="text-sm font-medium text-slate-700 dark:text-slate-300">
             {post.data.author.name}
           </span>
         </div>
       </div>
     </a>
   </article>
   ```

3. **BlogList** at `apps/control-plane/src/marketing/components/BlogList.astro`

   A grid component that takes an array of posts and renders BlogCards.

   Props:
   - `posts: CollectionEntry<"blog">[]`

   Structure:
   ```html
   <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
     {posts.map((post) => <BlogCard post={post} />)}
   </div>
   ```

4. **Blog index page** at `apps/control-plane/src/pages/blog/index.astro`

   Lists all published blog posts, sorted by date (newest first).

   ```astro
   ---
   import { getCollection } from "astro:content";
   import MarketingLayout from "../../marketing/layouts/MarketingLayout.astro";
   import Section from "../../marketing/components/Section.astro";
   import SectionHeading from "../../marketing/components/SectionHeading.astro";
   import BlogList from "../../marketing/components/BlogList.astro";

   const posts = (await getCollection("blog"))
     .filter((post) => !post.data.draft)
     .sort((a, b) => b.data.publishedAt.valueOf() - a.data.publishedAt.valueOf());

   const featured = posts.filter((p) => p.data.featured);
   const regular = posts.filter((p) => !p.data.featured);
   ---
   <MarketingLayout title="Blog" description="Insights on AI infrastructure...">
     <Section>
       <SectionHeading eyebrow="Blog"
         title="Insights & Guides"
         subtitle="Expert perspectives on AI infrastructure decisions, compliance, cost
                   optimization, and engineering best practices." />

       {featured.length > 0 && (
         <div class="mb-12">
           <h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-6">
             Featured
           </h2>
           <BlogList posts={featured} />
         </div>
       )}

       <BlogList posts={regular} />

       {posts.length === 0 && (
         <p class="text-center text-slate-500 dark:text-slate-400 py-12">
           No posts yet. Check back soon!
         </p>
       )}
     </Section>
   </MarketingLayout>
   ```

5. **Blog post template** at `apps/control-plane/src/pages/blog/[...slug].astro`

   Renders a single blog post with good typography.

   ```astro
   ---
   import { getCollection, render } from "astro:content";
   import MarketingLayout from "../../marketing/layouts/MarketingLayout.astro";
   import Container from "../../marketing/components/Container.astro";

   export async function getStaticPaths() {
     const posts = await getCollection("blog");
     return posts.map((post) => ({
       params: { slug: post.id },
       props: { post },
     }));
   }

   const { post } = Astro.props;
   const { Content } = await render(post);
   ---
   <MarketingLayout
     title={post.data.title}
     description={post.data.description}
     ogImage={post.data.image}
   >
     <article class="py-16 lg:py-24">
       <Container>
         <header class="max-w-3xl mx-auto mb-12">
           <div class="mkt-blog-meta mb-4">
             <span class="badge--info">{post.data.category}</span>
             <time datetime={post.data.publishedAt.toISOString()}>
               {post.data.publishedAt.toLocaleDateString("en-US", {
                 year: "numeric", month: "long", day: "numeric"
               })}
             </time>
           </div>
           <h1 class="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-900
                       dark:text-white tracking-tight mb-4">
             {post.data.title}
           </h1>
           <p class="text-xl text-slate-600 dark:text-slate-400">
             {post.data.description}
           </p>
           <div class="flex items-center gap-3 mt-6 pt-6 border-t
                        border-slate-200 dark:border-gray-700">
             <div>
               <p class="text-sm font-medium text-slate-900 dark:text-white">
                 {post.data.author.name}
               </p>
               {post.data.author.role && (
                 <p class="text-sm text-slate-500">{post.data.author.role}</p>
               )}
             </div>
           </div>
         </header>

         {post.data.image && (
           <img src={post.data.image} alt={post.data.imageAlt || post.data.title}
                class="w-full max-w-4xl mx-auto rounded-card mb-12" />
         )}

         <!-- Prose styling for Markdown content -->
         <div class="prose prose-lg dark:prose-invert mx-auto max-w-3xl
                      prose-headings:font-bold prose-headings:tracking-tight
                      prose-a:text-brand-600 dark:prose-a:text-brand-400
                      prose-code:text-brand-700 dark:prose-code:text-brand-300
                      prose-pre:bg-slate-900 dark:prose-pre:bg-gray-800">
           <Content />
         </div>
       </Container>
     </article>
   </MarketingLayout>
   ```

   Note: This requires the `@tailwindcss/typography` plugin for `prose` classes.
   If not already installed, add it to the project.

6. **Sample blog post** at `apps/control-plane/src/marketing/content/blog/why-generic-benchmarks-fail.md`

   ```markdown
   ---
   title: "Why Generic Benchmarks Fail Enterprise AI Teams"
   description: "MMLU and HumanEval scores don't tell you how a model performs on your
   actual workload. Here's why custom evaluation with golden datasets is the future."
   publishedAt: 2025-01-15
   author:
     name: "WiseStackAI Team"
     role: "Product"
   category: "engineering"
   tags: ["evaluation", "benchmarks", "golden-datasets"]
   featured: true
   draft: false
   ---

   Generic benchmarks like MMLU, HumanEval, and HellaSwag have been the default way to
   compare large language models. But for enterprise teams making real infrastructure
   decisions, they fall short in critical ways.

   ## The Problem with Generic Benchmarks

   Generic benchmarks measure general capabilities across broad categories...

   (Continue with 3-4 paragraphs of realistic content that demonstrates the blog
   template rendering correctly.)
   ```

### Constraints
- Use Astro content collections for blog management
- Blog posts are Markdown files in apps/control-plane/src/marketing/content/blog/
- Posts must have frontmatter matching the schema
- Draft posts are filtered out in production
- Prose styling uses @tailwindcss/typography
- All colors from theme tokens
- Dark mode support for all elements including prose
- SEO: each post gets its own title, description, and OG image
```

**Verification:**
- Blog index at `/blog` lists all non-draft posts
- Featured posts appear in a separate section
- Blog post at `/blog/why-generic-benchmarks-fail` renders with correct typography
- Blog cards show category badge, date, title, description, author
- Responsive on all breakpoints
- Dark mode works for prose content

---

## Task M4.2 — Terms of Service

**What gets built:**
- `apps/control-plane/src/pages/terms.astro` — terms of service page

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
Create the Terms of Service page for WiseStackAI.

### What to generate

1. **Terms page** at `apps/control-plane/src/pages/terms.astro`

   A well-structured terms of service page with proper legal sections.

   Structure:
   ```astro
   ---
   import MarketingLayout from "../marketing/layouts/MarketingLayout.astro";
   import Container from "../marketing/components/Container.astro";
   ---
   <MarketingLayout title="Terms of Service" noindex={false}>
     <div class="py-16 lg:py-24">
       <Container>
         <div class="max-w-3xl mx-auto">
           <h1 class="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white mb-4">
             Terms of Service
           </h1>
           <p class="text-sm text-slate-500 dark:text-slate-400 mb-12">
             Last updated: February 2025
           </p>

           <div class="prose prose-lg dark:prose-invert
                        prose-headings:font-semibold prose-headings:text-slate-900
                        dark:prose-headings:text-white">
             <!-- Terms content with all standard SaaS sections -->
           </div>
         </div>
       </Container>
     </div>
   </MarketingLayout>
   ```

   **Sections to include:**
   1. **Acceptance of Terms** — By using WiseStackAI, you agree to these terms...
   2. **Description of Service** — WiseStackAI is a decision intelligence platform for
      AI infrastructure. We provide model registry, evaluation, recommendation, and
      monitoring services...
   3. **Account Registration** — You must provide accurate information. You are
      responsible for maintaining the confidentiality of your account...
   4. **Subscription Plans & Billing** — Description of Free, Team, Platform, and
      Enterprise tiers. Payment terms, billing cycles, auto-renewal...
   5. **Acceptable Use** — You may not use the service to: violate laws, infringe IP,
      attempt to access other accounts, reverse engineer the platform...
   6. **Data Ownership** — You retain ownership of your data (golden datasets,
      evaluation results, configurations). We do not use your data to train models...
   7. **Intellectual Property** — WiseStackAI and its features are our intellectual
      property. The model registry data is sourced from public provider information...
   8. **Confidentiality** — Both parties agree to protect confidential information...
   9. **Service Availability** — We target 99.9% uptime but do not guarantee it.
      Scheduled maintenance windows...
   10. **Limitation of Liability** — Standard limitation clauses...
   11. **Termination** — Either party may terminate. Data export period upon termination...
   12. **Changes to Terms** — We may update these terms. Material changes will be
       communicated via email...
   13. **Governing Law** — These terms are governed by [jurisdiction]...
   14. **Contact** — For questions about these terms, contact legal@wisestackai.com

   Note: These are placeholder terms for the marketing website. They should be reviewed
   by a lawyer before going live. Use realistic but clearly placeholder language.

### Constraints
- Use prose classes from @tailwindcss/typography for clean legal text rendering
- Proper heading hierarchy (h2 for sections, h3 for subsections)
- All sections have anchored IDs for linking (id="data-ownership", etc.)
- Dark mode support
- Responsive
```

**Verification:**
- Terms page loads at `/terms`
- All sections are present with proper headings
- Typography is clean and readable
- Anchor links work (e.g., `/terms#data-ownership`)
- Dark mode works

---

## Task M4.3 — Privacy Policy

**What gets built:**
- `apps/control-plane/src/pages/privacy.astro` — privacy policy page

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
Create the Privacy Policy page for WiseStackAI.

### What to generate

1. **Privacy page** at `apps/control-plane/src/pages/privacy.astro`

   Same layout pattern as terms.astro. A well-structured privacy policy with GDPR and
   CCPA awareness.

   **Sections to include:**
   1. **Introduction** — Overview of WiseStackAI's commitment to privacy. Who this
      policy applies to (users of wisestackai.com and the WiseStackAI platform)...
   2. **Information We Collect**
      - Account information (name, email, organization)
      - Usage data (feature usage, evaluations run, pages visited)
      - Technical data (IP, browser, device)
      - Payment information (processed by Stripe — we don't store card details)
      - Content you provide (golden datasets, presets, evaluations)
   3. **How We Use Your Information**
      - Providing and improving the service
      - Authentication and security
      - Billing and account management
      - Analytics (aggregated, anonymized)
      - Communication (product updates, security alerts)
      - We do NOT use your data to train AI models
      - We do NOT sell your personal data
   4. **Data Sharing**
      - Service providers (hosting, payment processing, analytics)
      - Legal requirements
      - Business transfers
      - We never share your evaluation data or golden datasets
   5. **Data Retention** — How long we keep data and deletion policies...
   6. **Data Security** — Encryption in transit and at rest, access controls,
      regular security audits...
   7. **Your Rights (GDPR/CCPA)**
      - Right to access
      - Right to rectification
      - Right to erasure
      - Right to data portability
      - Right to restrict processing
      - Right to object
      - How to exercise these rights
   8. **Cookies** — What cookies we use (authentication, analytics, preferences).
      How to manage cookie preferences...
   9. **International Transfers** — Data processing locations,
      Standard Contractual Clauses for EU data...
   10. **Children's Privacy** — Not intended for users under 16...
   11. **Changes to This Policy** — How we notify about changes...
   12. **Contact** — privacy@wisestackai.com, DPO contact information

   Note: Placeholder content — must be reviewed by a lawyer before going live.

### Constraints
- Same layout and styling approach as terms.astro
- Use prose classes for clean typography
- Proper heading hierarchy with anchored IDs
- Dark mode support
- Responsive
```

**Verification:**
- Privacy page loads at `/privacy`
- All sections are present with proper headings
- GDPR/CCPA sections are included
- Clean typography, dark mode support

---

## Task M4.4 — About Page

**What gets built:**
- `apps/control-plane/src/pages/about.astro` — company about page

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/00-product/personas-for-marketing.md`
- `apps/control-plane/src/styles/features/marketing.css`
- `apps/control-plane/src/marketing/layouts/MarketingLayout.astro`
- `apps/control-plane/src/marketing/components/Section.astro`
- `apps/control-plane/src/marketing/components/SectionHeading.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md (product description)
- docs/00-llm-context/coding-standards.md
- docs/00-product/personas-for-marketing.md (audience context)
- apps/control-plane/src/styles/features/marketing.css
- apps/control-plane/src/marketing/layouts/MarketingLayout.astro
- apps/control-plane/src/marketing/components/Section.astro
- apps/control-plane/src/marketing/components/SectionHeading.astro

## Task
Build the About page for WiseStackAI's marketing website.

### Product context

WiseStackAI is a vendor-neutral decision intelligence platform for enterprise AI
infrastructure. It was created to solve the compounding enterprise problems of AI model
selection: decision complexity, re-evaluation burden, compliance risk, cost leakage, and
fragmented tooling.

### What to generate

1. **About page** at `apps/control-plane/src/pages/about.astro`

   A multi-section about page that tells the company story.

   Sections:

   **Hero section:**
   - Headline: "Making AI Infrastructure Decisions Intelligent"
   - Subtitle: A compelling 2-3 sentence company mission statement. Example:
     "Enterprise AI teams spend weeks researching models, millions on wrong choices,
     and risk regulatory fines from compliance gaps. WiseStackAI was built to change that."
   - Clean, minimal hero with text only (no image needed)

   **The Problem We Solve:**
   - SectionHeading: "Why We Exist"
   - A narrative section (not cards) telling the story of the problem:
     The AI landscape has 100+ models across 20+ providers. Pricing changes weekly.
     Benchmarks are stale. Compliance requirements multiply. Teams spend 40-80 hours
     per initiative just researching options...
   - Use variant="alt"

   **Our Approach:**
   - SectionHeading: "Our Approach"
   - Three pillars (as large cards or blocks):
     1. **Vendor-Neutral** — We don't sell models. We help you choose the right one.
     2. **Data-Driven** — Evaluate against your actual workload, not generic benchmarks.
     3. **Continuous** — Your best choice today may not be your best choice tomorrow.
        We monitor for drift so you always know.
   - Each pillar has a title, description, and an icon placeholder

   **Our Values:**
   - SectionHeading: "What We Believe"
   - 4-5 values in a grid:
     1. Transparency — No black boxes. Every recommendation includes a clear rationale.
     2. Vendor Neutrality — We serve the customer, not the provider.
     3. Enterprise-Grade — Security, compliance, and audit trails are first-class.
     4. Engineer-First — Built by engineers, for engineers. Developer experience matters.
     5. Open Standards — We integrate with your existing stack, not replace it.

   **Team section (placeholder):**
   - SectionHeading: "The Team"
   - A brief statement: "WiseStackAI is built by a team of AI infrastructure engineers,
     compliance experts, and enterprise software veterans."
   - Placeholder for future team member cards (leave a comment or empty grid)

   **CTA section:**
   - Reuse FinalCTA from homepage

### Design guidelines
- The page should feel authentic and mission-driven
- Use generous whitespace and clear section separation
- Keep the tone professional but approachable
- No stock photos — rely on typography, whitespace, and brand colors

### Constraints
- Astro component — no client JS
- Use marketing CSS classes and Section/SectionHeading primitives
- All colors from theme tokens
- Dark mode support
- Responsive
- Reuse FinalCTA component
```

**Verification:**
- About page loads at `/about`
- All sections render with correct content
- Visual flow tells a coherent company story
- Responsive and dark mode work
- FinalCTA links to correct routes

---

## After Phase M4

Once all M4 tasks are complete, the marketing website is fully built:

- **M1:** Foundation (layout, nav, footer, CSS, primitives)
- **M2:** Core pages (homepage, features, pricing)
- **M3:** Auth (login, register, auth-aware nav, /app bridge)
- **M4:** Content & legal (blog, terms, privacy, about)

### Full site map

```
/                   → Homepage (M2.1)
/features           → Features page (M2.2)
/pricing            → Pricing page (M2.3)
/blog               → Blog index (M4.1)
/blog/[slug]        → Blog post (M4.1)
/about              → About page (M4.4)
/terms              → Terms of service (M4.2)
/privacy            → Privacy policy (M4.3)
/login              → Login (M3.1)
/register           → Registration (M3.2)
/app/*              → Application (existing app plan)
```

### Post-launch improvements (not in scope)

- Blog pagination for large post volumes
- Blog category/tag filtering
- Blog search
- Newsletter signup integration
- Contact/demo request form
- Changelog page
- Documentation site integration
- A/B testing for CTAs and headlines
- Analytics integration (Plausible, PostHog)
- Cookie consent banner
- Sitemap.xml and robots.txt generation
