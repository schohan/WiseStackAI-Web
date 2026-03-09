<script lang="ts">
	let confirming = $state(false);
	let loading = $state(false);
	let error = $state<string | null>(null);

	async function handleDelete() {
		if (!confirming) {
			confirming = true;
			return;
		}
		const confirmed = window.confirm(
			"Are you sure you want to delete your account? This will revoke all sessions and you will not be able to sign in again. Your data is retained for audit and compliance (soft delete).",
		);
		if (!confirmed) return;

		loading = true;
		error = null;
		try {
			const res = await fetch("/api/account/delete", { method: "POST" });
			const data = (await res.json()) as { ok?: boolean; error?: string; code?: string };
			if (!res.ok) {
				error = data.error ?? "Failed to delete account.";
				loading = false;
				return;
			}
			window.location.href = "/login?deleted=1";
		} catch (e) {
			error = e instanceof Error ? e.message : "Failed to delete account.";
			loading = false;
		}
	}

	function cancelConfirm() {
		confirming = false;
		error = null;
	}
</script>

<section
	class="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/30 p-6"
	aria-labelledby="delete-account-heading"
>
	<h2 id="delete-account-heading" class="text-lg font-semibold text-red-800 dark:text-red-200">
		Delete account
	</h2>
	<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">
		Permanently delete your account. You will be signed out and will not be able to sign in again.
		Your data is retained for audit and compliance (soft delete only).
	</p>
	{#if error}
		<p class="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>
	{/if}
	<div class="mt-4 flex flex-wrap items-center gap-3">
		{#if confirming}
			<button
				type="button"
				onclick={handleDelete}
				disabled={loading}
				class="inline-flex items-center justify-center rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 disabled:opacity-50 dark:focus:ring-offset-gray-900"
			>
				{loading ? "Deleting…" : "Yes, delete my account"}
			</button>
			<button
				type="button"
				onclick={cancelConfirm}
				disabled={loading}
				class="inline-flex items-center justify-center rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:opacity-50 dark:focus:ring-offset-gray-900"
			>
				Cancel
			</button>
		{:else}
			<button
				type="button"
				onclick={handleDelete}
				class="inline-flex items-center justify-center rounded-md border border-red-300 dark:border-red-800 bg-white dark:bg-gray-800 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 dark:focus:ring-offset-gray-900"
			>
				Delete my account
			</button>
		{/if}
	</div>
</section>
