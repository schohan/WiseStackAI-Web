<script lang="ts">
	interface OrgSpend {
		organizationId: string;
		name: string;
		creditsSpent: number;
	}

	let organizations = $state<OrgSpend[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	function credits(value: number): string {
		return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const res = await fetch("/api/admin/spend/organizations", { credentials: "include" });
			const data = (await res.json().catch(() => ({}))) as {
				organizations?: OrgSpend[];
				error?: string;
			};
			if (!res.ok) throw new Error(data.error ?? "Failed to load spend ranking");
			organizations = data.organizations ?? [];
		} catch (err) {
			organizations = [];
			error = err instanceof Error ? err.message : "Failed to load spend ranking";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Credit spend, last 30 days</h2>
	<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
		Organizations with the largest net credit spend.
	</p>
	{#if loading}
		<p class="mt-3 text-sm text-slate-500 dark:text-slate-400">Loading…</p>
	{:else if error}
		<p class="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if organizations.length === 0}
		<p class="mt-3 text-sm text-slate-500 dark:text-slate-400">No credit spend in the last 30 days.</p>
	{:else}
		<ul class="mt-3 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
			{#each organizations as org (org.organizationId)}
				<li class="flex items-center justify-between gap-3 py-2">
					<a
						href={`/app/admin/spend?org=${org.organizationId}`}
						class="text-brand-600 dark:text-brand-400 hover:underline truncate"
					>
						{org.name}
					</a>
					<span class="tabular-nums font-medium text-slate-800 dark:text-slate-100">
						{credits(org.creditsSpent)}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>
