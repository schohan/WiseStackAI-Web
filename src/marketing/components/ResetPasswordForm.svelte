<script lang="ts">
	import { authClient } from "../../lib/auth-client";

	interface Props {
		token: string | null;
		invalidToken: boolean;
	}

	let { token, invalidToken }: Props = $props();

	let newPassword = $state("");
	let confirmPassword = $state("");
	let error = $state<string | null>(null);
	let loading = $state(false);
	let done = $state(false);

	const linkInvalid = invalidToken || !token;

	async function handleSubmit(e: Event) {
		e.preventDefault();
		error = null;
		if (!token) {
			error = "This reset link is missing or invalid.";
			return;
		}
		if (newPassword.length < 8) {
			error = "Password must be at least 8 characters.";
			return;
		}
		if (newPassword !== confirmPassword) {
			error = "Password and confirmation do not match.";
			return;
		}

		loading = true;
		try {
			const res = await authClient.resetPassword({
				newPassword,
				token,
			});
			if (res.error) {
				error = res.error.message ?? "Could not reset password. Request a new link.";
				return;
			}
			done = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not reset password.";
		} finally {
			loading = false;
		}
	}
</script>

<div class="w-full max-w-md mx-auto">
	<div class="text-center mb-8">
		<h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Choose a new password</h1>
		<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">
			This link was sent because an administrator started a password reset.
		</p>
	</div>

	{#if linkInvalid}
		<div class="form-error mb-4 p-3 rounded-button bg-red-50 dark:bg-red-900/20 text-danger text-sm" role="alert">
			This reset link is missing or invalid. Ask an administrator to send a new one.
		</div>
		<p class="text-center text-sm">
			<a href="/login" class="text-brand-600 hover:text-brand-500 font-medium">Back to sign in</a>
		</p>
	{:else if done}
		<div class="mb-4 p-3 rounded-button bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-200 text-sm" role="status">
			Your password was changed. You can sign in with the new password.
		</div>
		<p class="text-center text-sm">
			<a href="/login" class="text-brand-600 hover:text-brand-500 font-medium">Sign in</a>
		</p>
	{:else}
		<form onsubmit={handleSubmit} novalidate>
			<div class="form-group mb-4">
				<label class="form-label" for="reset-password">New password</label>
				<input
					class="form-input"
					type="password"
					id="reset-password"
					bind:value={newPassword}
					autocomplete="new-password"
					minlength={8}
					required
				/>
				<p class="mt-1 text-xs text-slate-500">At least 8 characters.</p>
			</div>
			<div class="form-group mb-6">
				<label class="form-label" for="reset-password-confirm">Confirm password</label>
				<input
					class="form-input"
					type="password"
					id="reset-password-confirm"
					bind:value={confirmPassword}
					autocomplete="new-password"
					minlength={8}
					required
				/>
			</div>
			{#if error}
				<div class="form-error mb-4 p-3 rounded-button bg-red-50 dark:bg-red-900/20 text-danger text-sm" role="alert">
					{error}
				</div>
			{/if}
			<button type="submit" class="btn btn--primary w-full" disabled={loading} aria-busy={loading}>
				{loading ? "Saving..." : "Set new password"}
			</button>
		</form>
	{/if}
</div>
