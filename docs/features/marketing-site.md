# Feature: Marketing site

## Purpose

The public pages of the same Astro app: product story, pricing, docs, blog, legal, and the entry points into sign-up
and log-in. Every page renders on the server (`prerender = false`). It is not a separate site or deploy.

## Pages

| Route | File | Notes |
| --- | --- | --- |
| `/` | `pages/index.astro` | Hero, problem, solution, feature highlights, persona CTAs |
| `/features` | `pages/features.astro` | Feature showcase and tabs, persona mapping |
| `/pricing` | `pages/pricing.astro` | Plan cards, comparison table, FAQ |
| `/docs`, `/docs/quickstart`, `/docs/authentication`, `/docs/errors` | `pages/docs/` | Markdown from `marketing/content/docs/` (draft entries 404) |
| `/docs/api`, `/docs/mcp` and their detail pages | `pages/docs/api/`, `pages/docs/mcp/` | Generated from the agent-access catalog (`lib/agent-access/catalog.ts`) |
| `/blog`, `/blog/<slug>` | `pages/blog/` | Markdown from `marketing/content/blog/`; drafts are hidden |
| `/about`, `/careers`, `/partners`, `/contact`, `/changelog`, `/status` | `pages/*.astro` | Static copy; the changelog has dated updates above the current capabilities. Contact lists mail addresses (no form). Status has no live data. |
| `/privacy`, `/terms`, `/cookies`, `/acceptable-use` | `pages/*.astro` | Legal text written inline in each page |
| `/login`, `/register`, `/reset-password` | `pages/*.astro` | Auth entry points (below) |
| `/invites/[token]` | `pages/invites/[token].astro` | Invite landing |

Content collections are defined in `src/content.config.ts` (`blog`, `docs`). Header links live in `marketing/nav.ts`;
footer links in `marketing/components/Footer.astro`. Public pages use `marketing/layouts/MarketingLayout.astro`
(docs use `DocsLayout.astro`); the auth pages use the plain `layouts/Layout.astro`.

## Pricing copy

Plan names, prices, credit allowances and limits are not written in the page. `PricingCards.astro`,
`PricingComparison.astro` and `PricingFAQ.svelte` read them from
`lib/features/billing/workflows/accounts/plan-config.ts` (`CUSTOMER_PLANS`, `getPlanTierConfig`,
`getMonthlyCreditAllowance`, `FREE_SEED_CREDITS`). The cards show `free`, `starter`, `growth` and `enterprise`;
plans marked `contactSales` link to `/contact`, the rest to `/register`. Only the one-line plan descriptions are local
to `PricingCards.astro`.

## Auth entry points

Auth is Better Auth (`lib/auth.ts`, client `lib/auth-client.ts`, handler `pages/api/auth/[...all].ts`).

- Log in: `/login` redirects a signed-in user to `?redirect=` (local paths only) or `/app`. `LoginForm.svelte` signs
  in with email and password, or Google, GitHub or X. `?deleted=1` shows an account-deleted notice.
- Sign up: `/register` (`RegisterForm.svelte`) signs up with email, then goes to `/app/onboarding`. With
  `?invite=<token>` it accepts the invite first. Social sign-up returns to `/app`.
- Invites: `/invites/[token]` sends a signed-out visitor with a valid invite to `/register?email=&invite=`; a
  signed-in user accepts on the page.
- Password reset: `/reset-password` (`ResetPasswordForm.svelte`) takes the token from the emailed link
  (`sendResetPassword` in `lib/auth.ts`).
- The navbar (`NavbarAuth.svelte`) shows Dashboard for a session, else Log in and Sign up.

## Code map

| Path | Role |
| --- | --- |
| `marketing/components/` | Sections, navbar, footer, pricing, auth forms |
| `marketing/layouts/` | Marketing and docs layouts |
| `marketing/content/` | Blog posts and docs pages (Markdown) |
| `marketing/nav.ts` | Header navigation |
| `docs/archive/marketing-website-prompts/` | Original build prompts (historical intent only) |

## Not built

- A "forgot password" link on the log-in form; nothing in the UI requests a reset email.
- Live service status on `/status`, and a contact form on `/contact`.
