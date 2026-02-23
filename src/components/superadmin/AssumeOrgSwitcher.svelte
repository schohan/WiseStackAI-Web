<script lang="ts">
	interface Org {
		id: string;
		name: string;
		slug: string;
	}

	let {
		isSuperadmin = false,
		assumedOrg = false,
		orgName = "",
	}: {
		isSuperadmin: boolean;
		assumedOrg: boolean;
		orgName?: string;
	} = $props();

	let open = $state(false);
	let orgs = $state<Org[]>([]);
	let loading = $state(false);
	let clearing = $state(false);

	async function loadOrgs() {
		if (orgs.length > 0) return;
		loading = true;
		try {
			const res = await fetch("/api/superadmin/organizations");
			const data = (await res.json()) as { organizations?: Org[] };
			orgs = data.organizations ?? [];
		} finally {
			loading = false;
		}
	}

	async function assumeOrg(orgId: string) {
		const res = await fetch("/api/superadmin/assume-org", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ orgId }),
		});
		if (res.ok) window.location.reload();
	}

	async function clearAssume() {
		clearing = true;
		try {
			const res = await fetch("/api/superadmin/assume-org", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ clear: true }),
			});
			if (res.ok) window.location.reload();
		} finally {
			clearing = false;
		}
	}

	function toggleOpen() {
		open = !open;
		if (open) loadOrgs();
	}
</script>

{#if isSuperadmin}
	<div class="relative flex items-center gap-2">
		{#if assumedOrg}
			<div class="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-sm dark:border-amber-800 dark:bg-amber-950/40">
				<span class="text-amber-800 dark:text-amber-200">Viewing as: {orgName || "—"}</span>
				<button
					type="button"
					class="rounded px-1.5 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-200 dark:text-amber-300 dark:hover:bg-amber-900"
					disabled={clearing}
					onclick={clearAssume}
				>
					{clearing ? "…" : "Clear"}
				</button>
			</div>
		{:else}
			<div class="relative">
				<button
					type="button"
					class="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-600 hover:bg-slate-50 dark:border-gray-600 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700"
					onclick={toggleOpen}
					aria-haspopup="listbox"
					aria-expanded={open}
				>
					Assume organization
				</button>
				{#if open}
					<div
						class="absolute right-0 top-full z-50 mt-1 max-h-64 w-56 overflow-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
						role="listbox"
					>
						{#if loading}
							<p class="px-3 py-2 text-sm text-slate-500">Loading…</p>
						{:else if orgs.length === 0}
							<p class="px-3 py-2 text-sm text-slate-500">No organizations</p>
						{:else}
							{#each orgs as org (org.id)}
								<button
									type="button"
									class="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-gray-800"
									role="option"
									aria-selected="false"
									onclick={() => {
										assumeOrg(org.id);
									}}
								>
									<span class="font-medium">{org.name}</span>
									<span class="ml-1 text-slate-500 dark:text-slate-400">({org.slug})</span>
								</button>
							{/each}
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	</div>
{/if}
