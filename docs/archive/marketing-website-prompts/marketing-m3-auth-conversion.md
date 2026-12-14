# Phase M3 — Auth & Conversion

Build the login, registration, and auth-aware navigation that bridge the marketing site to the `/app` application. After this phase, visitors can sign up, log in, and seamlessly enter the authenticated application.

**Prerequisites:**
- Phase M1 complete (MarketingLayout, Navbar, marketing CSS)
- Auth module from Phase 1 of the app project plan (Better Auth integration — `apps/control-plane/src/lib/auth.ts`, `apps/control-plane/src/lib/auth-client.ts`, `apps/control-plane/src/lib/auth-state.svelte.ts`)

---

## Task Dependency Graph

```
M1 (Foundation) + App Phase 1.5 (Auth Module)
 ├─► M3.1 Login Page
 ├─► M3.2 Register Page
 └─► M3.3 Auth-Aware Navigation
```

All three tasks can be built in parallel.

---

## Task M3.1 — Login Page

**What gets built:**
- `apps/control-plane/src/pages/login.astro` — login page
- `apps/control-plane/src/marketing/components/LoginForm.svelte` — interactive login form (Svelte 5)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md` (Svelte 5, CSS sections)
- `docs/03-modules/auth/module-context.md`
- `apps/control-plane/src/lib/auth-client.ts` (Better Auth client)
- `apps/control-plane/src/styles/components.css` (form classes)
- `apps/control-plane/src/styles/features/marketing.css`
- `apps/control-plane/src/layouts/Layout.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md (product, auth setup, route separation)
- docs/00-llm-context/coding-standards.md (Svelte 5 runes, CSS, Astro patterns)
- docs/03-modules/auth/module-context.md (auth module details)
- apps/control-plane/src/lib/auth-client.ts (Better Auth client for browser)
- apps/control-plane/src/styles/components.css (form-group, form-label, form-input, btn-* classes)
- apps/control-plane/src/styles/features/marketing.css (mkt-* classes)
- apps/control-plane/src/layouts/Layout.astro (base layout)

## Task
Build the login page for WiseStackAI. This page allows users to sign in with email/password
or OAuth providers, then redirects them to the /app dashboard.

### What to generate

1. **LoginForm** at `apps/control-plane/src/marketing/components/LoginForm.svelte`

   An interactive login form using Better Auth client.

   **Svelte 5 state:**
   ```
   let email = $state("");
   let password = $state("");
   let error = $state<string | null>(null);
   let loading = $state(false);
   ```

   **Email/password login flow:**
   - On form submit, call Better Auth client's signIn.email({ email, password })
   - On success, redirect to "/app" using window.location.href = "/app"
   - On error, display error message below the form
   - Show loading spinner on submit button while waiting

   **OAuth login flow:**
   - Three OAuth buttons below the form divider: "Continue with Google",
     "Continue with GitHub", "Continue with X"
   - Each calls Better Auth client's signIn.social({ provider: "google"|"github"|"twitter" })
   - OAuth buttons have provider-colored icons (inline SVG)

   **Form structure:**
   ```
   <div class="w-full max-w-md mx-auto">
     <!-- Logo and heading -->
     <div class="text-center mb-8">
       <a href="/" class="inline-flex items-center gap-2 mb-6">
         <span class="text-2xl font-bold text-brand-600">WiseStack</span>
         <span class="text-2xl font-bold text-slate-900 dark:text-white">AI</span>
       </a>
       <h1 class="text-2xl font-bold text-slate-900 dark:text-white">Welcome back</h1>
       <p class="text-sm text-slate-600 dark:text-slate-400 mt-2">
         Sign in to your account to continue
       </p>
     </div>

     <!-- OAuth buttons -->
     <div class="flex flex-col gap-3 mb-6">
       <button class="btn--secondary w-full gap-2" onclick={loginGoogle}>
         <GoogleIcon /> Continue with Google
       </button>
       <button class="btn--secondary w-full gap-2" onclick={loginGitHub}>
         <GitHubIcon /> Continue with GitHub
       </button>
     </div>

     <!-- Divider -->
     <div class="relative mb-6">
       <div class="absolute inset-0 flex items-center">
         <div class="w-full border-t border-slate-200 dark:border-gray-700"></div>
       </div>
       <div class="relative flex justify-center text-sm">
         <span class="px-4 bg-white dark:bg-gray-950 text-slate-500">
           Or continue with email
         </span>
       </div>
     </div>

     <!-- Email/password form -->
     <form onsubmit={handleSubmit}>
       <div class="form-group mb-4">
         <label class="form-label" for="email">Email address</label>
         <input class="form-input" type="email" id="email" bind:value={email}
                placeholder="you@company.com" required />
       </div>
       <div class="form-group mb-6">
         <div class="flex items-center justify-between">
           <label class="form-label" for="password">Password</label>
           <a href="/forgot-password" class="text-sm text-brand-600 hover:text-brand-500">
             Forgot password?
           </a>
         </div>
         <input class="form-input" type="password" id="password" bind:value={password}
                placeholder="••••••••" required />
       </div>

       {#if error}
         <div class="form-error mb-4 p-3 rounded-button bg-red-50 dark:bg-red-900/20
                      text-danger text-sm">{error}</div>
       {/if}

       <button type="submit" class="btn--primary w-full" disabled={loading}>
         {loading ? "Signing in..." : "Sign in"}
       </button>
     </form>

     <!-- Register link -->
     <p class="text-center text-sm text-slate-600 dark:text-slate-400 mt-6">
       Don't have an account?
       <a href="/register" class="text-brand-600 hover:text-brand-500 font-medium">
         Get started free
       </a>
     </p>
   </div>
   ```

   **Validation:**
   - Email must be a valid email format
   - Password must not be empty
   - Disable submit button while loading
   - Clear error on new submission attempt

2. **Login page** at `apps/control-plane/src/pages/login.astro`

   Uses a minimal layout (not MarketingLayout — no nav/footer, just centered form).

   Structure:
   ```astro
   ---
   import Layout from "../layouts/Layout.astro";
   import LoginForm from "../marketing/components/LoginForm.svelte";

   // If already authenticated, redirect to /app
   import { getAuth } from "../lib/auth";
   const session = await getAuth().api.getSession({ headers: Astro.request.headers });
   if (session) return Astro.redirect("/app");
   ---
   <Layout title="Log In">
     <div class="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950 px-4">
       <LoginForm client:load />
     </div>
   </Layout>
   ```

### Constraints
- Svelte 5 runes only — no Svelte 4 syntax
- Use Better Auth client for all auth operations (not direct API calls)
- Use form-* and btn-* classes from components.css
- All colors from theme tokens
- Dark mode support
- The login page redirects already-authenticated users to /app (SSR check)
- Accessible: proper labels, focus management, aria attributes
```

**Verification:**
- Login page loads at `/login`
- Already-authenticated users are redirected to `/app`
- Email/password login works and redirects to `/app`
- OAuth buttons initiate the correct provider flows
- Error messages display on failed login
- Form validation prevents empty submissions

---

## Task M3.2 — Register Page

**What gets built:**
- `apps/control-plane/src/pages/register.astro` — registration page
- `apps/control-plane/src/marketing/components/RegisterForm.svelte` — interactive registration form (Svelte 5)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/03-modules/auth/module-context.md`
- `apps/control-plane/src/lib/auth-client.ts`
- `apps/control-plane/src/styles/components.css`
- `apps/control-plane/src/styles/features/marketing.css`
- `apps/control-plane/src/layouts/Layout.astro`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md (Svelte 5 runes, CSS)
- docs/03-modules/auth/module-context.md
- apps/control-plane/src/lib/auth-client.ts (Better Auth client)
- apps/control-plane/src/styles/components.css (form classes)
- apps/control-plane/src/styles/features/marketing.css
- apps/control-plane/src/layouts/Layout.astro

## Task
Build the registration page for WiseStackAI. This page allows new users to create an account
(individual or organization) and then redirects them to /app to complete setup.

### What to generate

1. **RegisterForm** at `apps/control-plane/src/marketing/components/RegisterForm.svelte`

   An interactive registration form.

   **Svelte 5 state:**
   ```
   let name = $state("");
   let email = $state("");
   let password = $state("");
   let confirmPassword = $state("");
   let error = $state<string | null>(null);
   let loading = $state(false);
   let passwordStrength = $derived(calculatePasswordStrength(password));
   ```

   **Registration flow:**
   - On form submit, validate inputs then call Better Auth client's signUp.email({
     email, password, name })
   - On success, redirect to "/app" (the app's onboarding flow handles org creation)
   - On error, display error message

   **OAuth registration:**
   - Same OAuth buttons as login (Google, GitHub, X)
   - These create the account if it doesn't exist
   - On success, redirect to "/app"

   **Form structure:**
   ```
   <div class="w-full max-w-md mx-auto">
     <!-- Logo and heading -->
     <div class="text-center mb-8">
       <a href="/" class="inline-flex items-center gap-2 mb-6">
         <span class="text-2xl font-bold text-brand-600">WiseStack</span>
         <span class="text-2xl font-bold text-slate-900 dark:text-white">AI</span>
       </a>
       <h1 class="text-2xl font-bold text-slate-900 dark:text-white">
         Create your account
       </h1>
       <p class="text-sm text-slate-600 dark:text-slate-400 mt-2">
         Start making smarter AI infrastructure decisions today
       </p>
     </div>

     <!-- OAuth buttons -->
     (same pattern as LoginForm)

     <!-- Divider -->
     (same pattern as LoginForm)

     <!-- Registration form -->
     <form onsubmit={handleSubmit}>
       <div class="form-group mb-4">
         <label class="form-label" for="name">Full name</label>
         <input class="form-input" type="text" id="name" bind:value={name}
                placeholder="Jane Doe" required />
       </div>
       <div class="form-group mb-4">
         <label class="form-label" for="email">Work email</label>
         <input class="form-input" type="email" id="email" bind:value={email}
                placeholder="jane@company.com" required />
       </div>
       <div class="form-group mb-4">
         <label class="form-label" for="password">Password</label>
         <input class="form-input" type="password" id="password" bind:value={password}
                placeholder="••••••••" required minlength="8" />
         <!-- Password strength indicator -->
         <div class="mt-2 flex gap-1">
           {#each Array(4) as _, i}
             <div class="h-1 flex-1 rounded-full transition-colors"
               class:bg-danger={passwordStrength <= 1 && i < passwordStrength}
               class:bg-warning={passwordStrength === 2 && i < passwordStrength}
               class:bg-success={passwordStrength >= 3 && i < passwordStrength}
               class:bg-slate-200={i >= passwordStrength}
               class:dark:bg-gray-700={i >= passwordStrength}
             ></div>
           {/each}
         </div>
       </div>
       <div class="form-group mb-6">
         <label class="form-label" for="confirmPassword">Confirm password</label>
         <input class="form-input" type="password" id="confirmPassword"
                bind:value={confirmPassword} placeholder="••••••••" required />
       </div>

       {#if error}
         <div class="form-error mb-4 p-3 rounded-button bg-red-50 dark:bg-red-900/20
                      text-danger text-sm">{error}</div>
       {/if}

       <button type="submit" class="btn--primary w-full" disabled={loading}>
         {loading ? "Creating account..." : "Create account"}
       </button>

       <p class="text-xs text-slate-500 dark:text-slate-400 text-center mt-4">
         By creating an account, you agree to our
         <a href="/terms" class="text-brand-600 hover:underline">Terms of Service</a>
         and
         <a href="/privacy" class="text-brand-600 hover:underline">Privacy Policy</a>.
       </p>
     </form>

     <!-- Login link -->
     <p class="text-center text-sm text-slate-600 dark:text-slate-400 mt-6">
       Already have an account?
       <a href="/login" class="text-brand-600 hover:text-brand-500 font-medium">
         Sign in
       </a>
     </p>
   </div>
   ```

   **Validation:**
   - Name must not be empty
   - Email must be valid format
   - Password must be at least 8 characters
   - Confirm password must match password
   - Show inline error for password mismatch
   - Password strength indicator (weak/fair/strong/very strong)

   **Password strength calculation:**
   ```
   function calculatePasswordStrength(pw: string): number {
     let score = 0;
     if (pw.length >= 8) score++;
     if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
     if (/\d/.test(pw)) score++;
     if (/[^A-Za-z0-9]/.test(pw)) score++;
     return score;
   }
   ```

2. **Register page** at `apps/control-plane/src/pages/register.astro`

   Same minimal layout as login (no nav/footer).

   ```astro
   ---
   import Layout from "../layouts/Layout.astro";
   import RegisterForm from "../marketing/components/RegisterForm.svelte";

   import { getAuth } from "../lib/auth";
   const session = await getAuth().api.getSession({ headers: Astro.request.headers });
   if (session) return Astro.redirect("/app");
   ---
   <Layout title="Create Account">
     <div class="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950 px-4 py-12">
       <RegisterForm client:load />
     </div>
   </Layout>
   ```

### Constraints
- Svelte 5 runes only
- Better Auth client for registration
- After registration, user is redirected to /app where the app's own onboarding flow
  handles organization creation (the marketing site does NOT handle org setup)
- Use form-* and btn-* classes from components.css
- All colors from theme tokens
- Dark mode support
- SSR redirect for already-authenticated users
- Terms/Privacy links point to actual pages (built in Phase M4)
```

**Verification:**
- Register page loads at `/register`
- Already-authenticated users are redirected to `/app`
- Name, email, password form works
- Password strength indicator updates in real time
- Password mismatch shows error
- Successful registration redirects to `/app`
- OAuth buttons work
- Terms/Privacy links are present

---

## Task M3.3 — Auth-Aware Navigation

**What gets built:**
- Updated `apps/control-plane/src/marketing/components/Navbar.astro` to support auth state
- `apps/control-plane/src/marketing/components/NavbarAuth.svelte` — auth-aware CTA section (Svelte 5)

**Context files to attach:**
- `docs/00-llm-context/coding-standards.md`
- `apps/control-plane/src/lib/auth-client.ts`
- `apps/control-plane/src/lib/auth-state.svelte.ts`
- `apps/control-plane/src/marketing/components/Navbar.astro` (existing from M1.3)
- `apps/control-plane/src/marketing/components/NavbarMobile.svelte` (existing from M1.3)

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md (Svelte 5 runes)
- apps/control-plane/src/lib/auth-client.ts (Better Auth client)
- apps/control-plane/src/lib/auth-state.svelte.ts (reactive auth state)
- apps/control-plane/src/marketing/components/Navbar.astro (current navbar)
- apps/control-plane/src/marketing/components/NavbarMobile.svelte (current mobile menu)

## Task
Update the marketing navbar to be auth-aware. When a user is logged in, the nav should show
a "Go to Dashboard" button instead of "Log in" / "Get Started Free".

### What to generate

1. **NavbarAuth** at `apps/control-plane/src/marketing/components/NavbarAuth.svelte`

   A small Svelte 5 component that checks auth state and renders the appropriate CTA.

   **Svelte 5 patterns:**
   ```
   import { authClient } from "../../lib/auth-client";

   let session = $state<{ user: { name: string; email: string } } | null>(null);
   let loading = $state(true);

   $effect(() => {
     authClient.getSession().then((res) => {
       session = res.data;
       loading = false;
     }).catch(() => {
       loading = false;
     });
   });
   ```

   **Renders:**
   - While loading: nothing (or a subtle skeleton placeholder)
   - If authenticated: "Go to Dashboard" button linking to "/app"
     with optional user avatar/initial
   - If not authenticated: "Log in" link + "Get Started Free" button

   **Styling:**
   - "Go to Dashboard" uses btn--primary styling
   - "Log in" uses mkt-nav-link styling
   - "Get Started Free" uses btn--primary styling
   - Smooth transition between states (no layout shift)

2. **Update Navbar.astro** — Replace the static CTA section with:
   ```html
   <!-- Desktop CTA -->
   <div class="hidden md:flex items-center gap-4">
     <NavbarAuth client:load />
   </div>
   ```

3. **Update NavbarMobile.svelte** — Add auth awareness to the mobile menu:
   - Import and use the same auth check logic
   - Show "Go to Dashboard" or "Log in / Get Started" in the mobile menu
   - Same conditional rendering as NavbarAuth

### Constraints
- Svelte 5 runes only
- Use Better Auth client (not server-side auth check — this runs in the browser)
- Handle loading state gracefully (no flash of wrong content)
- Do not break existing Navbar functionality
- All colors from theme tokens
```

**Verification:**
- Anonymous user sees "Log in" and "Get Started Free" in nav
- Authenticated user sees "Go to Dashboard" in nav
- Mobile menu reflects the same auth state
- No flash of unauthenticated content for logged-in users
- Clicking "Go to Dashboard" navigates to `/app`

---

## After Phase M3

Once all M3 tasks are complete, you have:
- A polished login page with email/password and OAuth
- A registration page with password strength indicator and validation
- Auth-aware navigation that adapts to the user's state
- Seamless bridge from marketing site to authenticated `/app` application
- SSR redirect for already-authenticated users on auth pages

Proceed to **Phase M4** to build the blog, legal pages, and about page.
