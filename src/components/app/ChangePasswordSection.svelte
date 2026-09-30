<script lang="ts">
	let currentPassword = $state("");
	let newPassword = $state("");
	let confirmPassword = $state("");
	let loading = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);

	async function handleSubmit(e: Event) {
		e.preventDefault();
		error = null;
		success = null;

		if (!currentPassword) {
			error = "Enter your current password.";
			return;
		}
		if (newPassword.length < 8) {
			error = "New password must be at least 8 characters.";
			return;
		}
		if (newPassword !== confirmPassword) {
			error = "New password and confirmation do not match.";
			return;
		}

		loading = true;
		try {
			const res = await fetch("/api/user/password", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ currentPassword, newPassword }),
			});
			const data = (await res.json()) as { ok?: boolean; error?: string };
			if (!res.ok) {
				error = data.error ?? "Could not change password.";
				return;
			}
			currentPassword = "";
			newPassword = "";
			confirmPassword = "";
			success = "Your password was changed. Other sessions were signed out.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not change password.";
		} finally {
			loading = false;
		}
	}
</script>

<section
	class="rounded-lg border border-slate-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6"
	aria-labelledby="change-password-heading"
>
	<h2 id="change-password-heading" class="text-lg font-semibold text-slate-900 dark:text-white">
		Change password
	</h2>
	<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">
		Use your current password to set a new one. We will email you that the password changed.
	</p>

	<form class="mt-4 space-y-4 max-w-md" onsubmit={handleSubmit}>
		<div>
			<label class="text-sm font-medium text-slate-700 dark:text-slate-300" for="current-password">
				Current password
			</label>
			<input
				id="current-password"
				type="password"
				autocomplete="current-password"
				bind:value={currentPassword}
				class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
				required
			/>
		</div>
		<div>
			<label class="text-sm font-medium text-slate-700 dark:text-slate-300" for="new-password">
				New password
			</label>
			<input
				id="new-password"
				type="password"
				autocomplete="new-password"
				bind:value={newPassword}
				minlength={8}
				class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
				required
			/>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">At least 8 characters.</p>
		</div>
		<div>
			<label class="text-sm font-medium text-slate-700 dark:text-slate-300" for="confirm-password">
				Confirm new password
			</label>
			<input
				id="confirm-password"
				type="password"
				autocomplete="new-password"
				bind:value={confirmPassword}
				minlength={8}
				class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
				required
			/>
		</div>

		{#if error}
			<p class="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>
		{/if}
		{#if success}
			<p class="text-sm text-green-700 dark:text-green-400" role="status">{success}</p>
		{/if}

		<button
			type="submit"
			disabled={loading}
			class="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:opacity-50 dark:focus:ring-offset-gray-900"
		>
			{loading ? "Saving…" : "Change password"}
		</button>
	</form>
</section>
