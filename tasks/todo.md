# Phase M3 — Auth & Conversion

## Plan

- [x] **M3.1** Login page: `LoginForm.svelte` + `login.astro`
- [x] **M3.2** Register page: `RegisterForm.svelte` + `register.astro`
- [x] **M3.3** Auth-aware navigation: `NavbarAuth.svelte` + update `Navbar.astro` & `NavbarMobile.svelte`
- [x] **Layout** Add optional `title` prop to `Layout.astro` for auth pages

## Results

- **Login**: `/login` — email/password + OAuth (Google, GitHub, X). SSR redirect to `/app` if already logged in. `export const prerender = false` so session check has headers.
- **Register**: `/register` — name, email, password, confirm password, password strength indicator, same OAuth. Terms/Privacy links. SSR redirect when authenticated.
- **Navbar**: Desktop CTA replaced with `<NavbarAuth client:load />`. Mobile menu CTA replaced with `<NavbarAuth vertical />`. Loading skeleton to avoid layout shift; authenticated state shows "Go to Dashboard" with optional avatar/initial.
- **Build**: `npm run build` completes successfully.

## Verification

- Login/register pages load; forms use Better Auth client (`signIn.email`, `signUp.email`, `signIn.social`).
- Auth pages set `prerender = false` so session redirect works in server mode.
- Navbar and mobile menu show auth-appropriate CTAs.
