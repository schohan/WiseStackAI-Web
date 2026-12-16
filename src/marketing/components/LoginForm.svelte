<script lang="ts">
	import { onMount } from "svelte";
	import { authClient } from "../../lib/auth-client";

	interface Props {
		/** After successful login, redirect here (e.g. /invites/[token] for invite flow). */
		redirectUrl?: string;
		/** Pre-fill email (e.g. an invitee who already has an account). */
		prefillEmail?: string;
	}
	let { redirectUrl = "", prefillEmail = "" }: Props = $props();

	const callbackUrl = redirectUrl && redirectUrl.startsWith("/") ? redirectUrl : "/app";

	let email = $state(prefillEmail);
	let password = $state("");
	let error = $state<string | null>(null);
	let loading = $state(false);
	let hydrated = $state(false);
	let showPassword = $state(false);

	onMount(() => {
		hydrated = true;
	});

	const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

	function handleSubmit(e: Event) {
		e.preventDefault();
		error = null;
		if (!email.trim()) {
			error = "Please enter your email.";
			return;
		}
		if (!emailRegex.test(email)) {
			error = "Please enter a valid email address.";
			return;
		}
		if (!password) {
			error = "Please enter your password.";
			return;
		}
		loading = true;
		authClient.signIn.email({ email: email.trim(), password, callbackURL: callbackUrl })
			.then((res) => {
				if (res.error) {
					error = res.error.message ?? "Sign in failed. Please try again.";
					loading = false;
					return;
				}
				window.location.href = callbackUrl;
			})
			.catch((err) => {
				error = err?.message ?? "Sign in failed. Please try again.";
				loading = false;
			});
	}

	function loginGoogle() {
		error = null;
		authClient.signIn.social({ provider: "google", callbackURL: callbackUrl });
	}

	function loginGitHub() {
		error = null;
		authClient.signIn.social({ provider: "github", callbackURL: callbackUrl });
	}

	function loginTwitter() {
		error = null;
		authClient.signIn.social({ provider: "twitter", callbackURL: callbackUrl });
	}
</script>

<div class="w-full max-w-md mx-auto">
	<!-- Logo and heading -->
	<div class="text-center mb-8">
		<a href="/" class="inline-flex items-center gap-2 mb-6">
			<span class="text-2xl font-bold text-brand-600">WiseStack</span>
			<span class="text-2xl font-bold text-slate-900 dark:text-white">AI</span>
		</a>
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Welcome back</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-2">
			{callbackUrl.startsWith("/invites/")
				? "You already have an account. Sign in to accept your invite."
				: "Sign in to your account to continue"}
		</p>
	</div>

	<!-- OAuth buttons -->
	<div class="flex flex-col gap-3 mb-6">
		<button type="button" class="btn btn--secondary w-full flex gap-2 justify-center items-center" onclick={loginGoogle} disabled={loading} aria-label="Continue with Google">
			<span class="w-5 h-5 shrink-0" aria-hidden="true"><!-- Google --><svg viewBox="0 0 24 24" class="w-full h-full"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg></span>
			Continue with Google
		</button>
		<button type="button" class="btn btn--secondary w-full flex gap-2 justify-center items-center" onclick={loginGitHub} disabled={loading} aria-label="Continue with GitHub">
			<span class="w-5 h-5 shrink-0 text-slate-900 dark:text-white" aria-hidden="true"><!-- GitHub --><svg viewBox="0 0 24 24" fill="currentColor" class="w-full h-full"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg></span>
			Continue with GitHub
		</button>
		<button type="button" class="btn btn--secondary w-full flex gap-2 justify-center items-center" onclick={loginTwitter} disabled={loading} aria-label="Continue with X">
			<span class="w-5 h-5 shrink-0 text-slate-900 dark:text-white" aria-hidden="true"><!-- X --><svg viewBox="0 0 24 24" fill="currentColor" class="w-full h-full"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></span>
			Continue with X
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
	<form onsubmit={handleSubmit} novalidate>
		<div class="form-group mb-4">
			<label class="form-label" for="login-email">Email address</label>
			<input
				class="form-input"
				type="email"
				id="login-email"
				bind:value={email}
				placeholder="you@company.com"
				required
				autocomplete="email"
				aria-invalid={error !== null}
				aria-describedby={error ? "login-error" : undefined}
			/>
		</div>
		<div class="form-group mb-6">
			<label class="form-label" for="login-password">Password</label>
			<div class="relative">
				<input
					class="form-input pr-10"
					type={showPassword ? "text" : "password"}
					id="login-password"
					bind:value={password}
					placeholder="••••••••"
					required
					autocomplete="current-password"
					aria-invalid={error !== null}
				/>
				<button
					type="button"
					class="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
					onclick={() => showPassword = !showPassword}
					aria-label={showPassword ? "Hide password" : "Show password"}
				>
					{#if showPassword}
						<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>
					{:else}
						<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
					{/if}
				</button>
			</div>
		</div>

		{#if error}
			<div id="login-error" class="form-error mb-4 p-3 rounded-button bg-red-50 dark:bg-red-900/20 text-danger text-sm" role="alert">
				{error}
			</div>
		{/if}

		<button type="submit" class="btn btn--primary w-full" disabled={!hydrated || loading} aria-busy={loading}>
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
