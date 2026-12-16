<script lang="ts">
	import { authClient } from "../../lib/auth-client";
	import { INVITE_TOKEN_HEADER } from "../../lib/modules/invites/invite.schema";

	interface Props {
		/** Pre-fill email. With an invite token this is the invited address and cannot be changed. */
		prefillEmail?: string;
		/** Invite token; after successful registration, accept invite then redirect. */
		inviteToken?: string;
	}
	let { prefillEmail = "", inviteToken = "" }: Props = $props();

	/** An invite is tied to one email, so the field is locked in invite mode. */
	const emailLocked = !!inviteToken && !!prefillEmail;

	let name = $state("");
	let email = $state(prefillEmail);
	let password = $state("");
	let confirmPassword = $state("");
	let error = $state<string | null>(null);
	let loading = $state(false);

	const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

	function calculatePasswordStrength(pw: string): number {
		let score = 0;
		if (pw.length >= 8) score++;
		if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
		if (/\d/.test(pw)) score++;
		if (/[^A-Za-z0-9]/.test(pw)) score++;
		return score;
	}

	let passwordStrength = $derived(calculatePasswordStrength(password));

	function handleSubmit(e: Event) {
		e.preventDefault();
		error = null;
		if (!name.trim()) {
			error = "Please enter your name.";
			return;
		}
		if (!email.trim()) {
			error = "Please enter your email.";
			return;
		}
		if (!emailRegex.test(email)) {
			error = "Please enter a valid email address.";
			return;
		}
		if (password.length < 8) {
			error = "Password must be at least 8 characters.";
			return;
		}
		if (password !== confirmPassword) {
			error = "Passwords do not match.";
			return;
		}
		loading = true;
		authClient.signUp.email({
			email: email.trim(),
			password,
			name: name.trim(),
			callbackURL: "/app",
			fetchOptions: inviteToken
				? { headers: { [INVITE_TOKEN_HEADER]: inviteToken } }
				: undefined,
		})
			.then(async (res) => {
				if (res.error) {
					error = res.error.message ?? "Registration failed. Please try again.";
					loading = false;
					return;
				}
				if (inviteToken) {
					try {
						const acceptRes = await fetch(`/api/invites/${inviteToken}`, {
							method: "POST",
							credentials: "include",
							headers: { "Content-Type": "application/json" },
						});
						if (!acceptRes.ok) {
							// Invite may be expired or already accepted; still go to app
						}
					} catch {
						// Network error; still redirect to onboarding
					}
				}
				window.location.href = "/app/onboarding";
			})
			.catch((err) => {
				error = err?.message ?? "Registration failed. Please try again.";
				loading = false;
			});
	}

	function loginGoogle() {
		error = null;
		authClient.signIn.social({ provider: "google", callbackURL: "/app" });
	}

	function loginGitHub() {
		error = null;
		authClient.signIn.social({ provider: "github", callbackURL: "/app" });
	}

	function loginTwitter() {
		error = null;
		authClient.signIn.social({ provider: "twitter", callbackURL: "/app" });
	}
</script>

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
	<div class="flex flex-col gap-3 mb-6">
		<button type="button" class="btn btn--secondary w-full flex gap-2 justify-center items-center" onclick={loginGoogle} disabled={loading} aria-label="Continue with Google">
			<span class="w-5 h-5 shrink-0" aria-hidden="true"><svg viewBox="0 0 24 24" class="w-full h-full"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg></span>
			Continue with Google
		</button>
		<button type="button" class="btn btn--secondary w-full flex gap-2 justify-center items-center" onclick={loginGitHub} disabled={loading} aria-label="Continue with GitHub">
			<span class="w-5 h-5 shrink-0 text-slate-900 dark:text-white" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor" class="w-full h-full"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg></span>
			Continue with GitHub
		</button>
		<button type="button" class="btn btn--secondary w-full flex gap-2 justify-center items-center" onclick={loginTwitter} disabled={loading} aria-label="Continue with X">
			<span class="w-5 h-5 shrink-0 text-slate-900 dark:text-white" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor" class="w-full h-full"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></span>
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

	<!-- Registration form -->
	<form onsubmit={handleSubmit} novalidate>
		<div class="form-group mb-4">
			<label class="form-label" for="register-name">Full name</label>
			<input
				class="form-input"
				type="text"
				id="register-name"
				bind:value={name}
				placeholder="Jane Doe"
				required
				autocomplete="name"
				aria-invalid={error !== null}
			/>
		</div>
		<div class="form-group mb-4">
			<label class="form-label" for="register-email">Work email</label>
			<input
				class="form-input"
				type="email"
				id="register-email"
				bind:value={email}
				placeholder="jane@company.com"
				required
				autocomplete="email"
				readonly={emailLocked}
				aria-readonly={emailLocked}
				aria-describedby={emailLocked ? "register-email-locked" : undefined}
				class:bg-slate-100={emailLocked}
				class:dark:bg-gray-800={emailLocked}
				class:cursor-not-allowed={emailLocked}
				aria-invalid={error !== null}
			/>
			{#if emailLocked}
				<p id="register-email-locked" class="text-xs text-slate-500 dark:text-slate-400 mt-1">
					This invite was sent to this address, so your account uses it.
				</p>
			{/if}
		</div>
		<div class="form-group mb-4">
			<label class="form-label" for="register-password">Password</label>
			<input
				class="form-input"
				type="password"
				id="register-password"
				bind:value={password}
				placeholder="••••••••"
				required
				minlength="8"
				autocomplete="new-password"
				aria-invalid={error !== null}
			/>
			<!-- Password strength indicator -->
			<div class="mt-2 flex gap-1">
				{#each Array(4) as _, i}
					<div
						class="h-1 flex-1 rounded-full transition-colors"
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
			<label class="form-label" for="register-confirmPassword">Confirm password</label>
			<input
				class="form-input"
				type="password"
				id="register-confirmPassword"
				bind:value={confirmPassword}
				placeholder="••••••••"
				required
				autocomplete="new-password"
				aria-invalid={error !== null && error.includes("match")}
				aria-describedby={error && error.includes("match") ? "register-error" : undefined}
			/>
		</div>

		{#if error}
			<div id="register-error" class="form-error mb-4 p-3 rounded-button bg-red-50 dark:bg-red-900/20 text-danger text-sm" role="alert">
				{error}
			</div>
		{/if}

		<button type="submit" class="btn btn--primary w-full" disabled={loading} aria-busy={loading}>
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
		<a
			href={inviteToken ? `/login?redirect=${encodeURIComponent(`/invites/${inviteToken}`)}` : "/login"}
			class="text-brand-600 hover:text-brand-500 font-medium"
		>
			Sign in
		</a>
	</p>
</div>
