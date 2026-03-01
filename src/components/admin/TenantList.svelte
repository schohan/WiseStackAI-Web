<script lang="ts">
	interface OrgSummary {
		_id: string;
		name: string;
		slug: string;
		status: string;
		plan: string;
		createdAt: string;
		memberCount: number;
		billingStatus: string | null;
	}

	const LIMIT = 20;

	let organizations = $state<OrgSummary[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let search = $state("");
	let searchInput = $state("");
	let offset = $state(0);
	let page = $derived(Math.floor(offset / LIMIT) + 1);
	let totalPages = $derived(Math.max(1, Math.ceil(total / LIMIT)));

	async function fetchList() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(offset),
			});
			if (search.trim()) params.set("search", search.trim());
			const res = await fetch(`/api/admin/organizations?${params}`, { credentials: "include" });
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { organizations: OrgSummary[]; total: number };
			organizations = data.organizations;
			total = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load tenants";
		} finally {
			loading = false;
		}
	}

	function onSearch() {
		search = searchInput.trim();
		offset = 0;
	}

	function goToPage(p: number) {
		offset = (p - 1) * LIMIT;
	}

	$effect(() => {
		const _ = offset;
		const __ = search;
		fetchList();
	});
</script>

<div class="space-y-4">
	<div class="flex flex-wrap items-center gap-3">
		<div class="flex gap-2 flex-1 min-w-0">
			<input
				type="search"
				placeholder="Search by name or slug..."
				bind:value={searchInput}
				onkeydown={(e) => e.key === "Enter" && onSearch()}
				class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-slate-900 dark:text-white px-3 py-2 text-sm min-w-0"
			/>
			<button
				type="button"
				onclick={onSearch}
				class="shrink-0 px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700"
			>
				Search
			</button>
		</div>
	</div>

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading tenants...</p>
	{:else if organizations.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">No tenants found.</p>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
			<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700">
				<thead class="bg-slate-50 dark:bg-gray-800">
					<tr>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Name</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Slug</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Status</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Plan</th>
						<th class="px-4 py-3 text-right text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Members</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Billing</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Actions</th>
					</tr>
				</thead>
				<tbody class="bg-white dark:bg-gray-900 divide-y divide-slate-200 dark:divide-gray-700">
					{#each organizations as org}
						<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/50">
							<td class="px-4 py-3 text-sm font-medium text-slate-900 dark:text-white">{org.name}</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300 font-mono">{org.slug}</td>
							<td class="px-4 py-3">
								<span
									class:list={[
										"inline-flex px-2 py-0.5 text-xs font-medium rounded",
										org.status === "active"
											? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
											: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
									]}
								>
									{org.status}
								</span>
							</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{org.plan}</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300 text-right">{org.memberCount}</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{org.billingStatus ?? "—"}</td>
							<td class="px-4 py-3">
								<a
									href="/app/admin/tenants/{org._id}"
									class="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400"
								>
									View
								</a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if totalPages > 1}
			<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
				<span>
					Showing {offset + 1}–{Math.min(offset + LIMIT, total)} of {total}
				</span>
				<div class="flex gap-2">
					<button
						type="button"
						disabled={page <= 1}
						onclick={() => goToPage(page - 1)}
						class="px-3 py-1 rounded border border-slate-300 dark:border-gray-600 disabled:opacity-50"
					>
						Previous
					</button>
					<button
						type="button"
						disabled={page >= totalPages}
						onclick={() => goToPage(page + 1)}
						class="px-3 py-1 rounded border border-slate-300 dark:border-gray-600 disabled:opacity-50"
					>
						Next
					</button>
				</div>
			</div>
		{/if}
	{/if}
</div>
