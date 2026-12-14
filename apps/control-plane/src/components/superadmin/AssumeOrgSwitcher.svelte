<script lang="ts">
	import { assumeOrg as assumeOrgRequest, clearAssumedOrg } from "../../lib/assume-org-api";

	interface Org {
		id: string;
		name: string;
		slug: string;
	}

	let { assumedOrg = false, orgName = "" }: { assumedOrg?: boolean; orgName?: string } = $props();

	let open = $state(false);
	let orgs = $state<Org[] | null>(null);
	let loading = $state(false);
	let loadError = $state(false);
	let assumeError = $state(false);
	let assuming = $state(false);
	let clearing = $state(false);

	async function loadOrgs() {
		if (orgs || loading) return;
		loading = true;
		loadError = false;
		try {
			const res = await fetch("/api/superadmin/organizations");
			if (!res.ok) throw new Error("Could not load organizations");
			const data = (await res.json()) as { organizations?: Org[] };
			orgs = data.organizations ?? [];
		} catch {
			loadError = true;
		} finally {
			loading = false;
		}
	}

	async function assumeOrg(orgId: string) {
		assuming = true;
		assumeError = false;
		try {
			const res = await assumeOrgRequest(orgId);
			if (!res.ok) throw new Error("Could not assume organization");
			window.location.reload();
		} catch {
			assumeError = true;
			assuming = false;
		}
	}

	async function clearAssume() {
		clearing = true;
		try {
			const res = await clearAssumedOrg();
			if (res.ok) window.location.reload();
		} finally {
			clearing = false;
		}
	}

	function toggleOpen() {
		open = !open;
		if (open) void loadOrgs();
	}
</script>

{#if assumedOrg}
	<div class="flex min-w-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 pl-2 pr-1 text-sm dark:border-amber-800 dark:bg-amber-950/40">
		<span class="max-w-56 truncate text-amber-800 dark:text-amber-200" title={`Viewing as ${orgName || "—"}`}>
			Viewing as: {orgName || "—"}
		</span>
		<button
			type="button"
			class="min-h-8 shrink-0 rounded px-2 text-xs font-medium text-amber-700 hover:bg-amber-200 dark:text-amber-300 dark:hover:bg-amber-900"
			aria-busy={clearing}
			disabled={clearing}
			onclick={clearAssume}
		>
			Clear
		</button>
	</div>
{:else}
	<button
		type="button"
		class="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-gray-800"
		onclick={toggleOpen}
		aria-controls="assume-org-options"
		aria-expanded={open}
	>
		Assume organization
		<svg class="size-3.5 shrink-0 opacity-60" class:rotate-180={open} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>
	<div id="assume-org-options" hidden={!open} class="mx-4 mb-2 border-l border-slate-200 pl-2 dark:border-gray-700">
		{#if loading}
			<p class="p-2 text-sm text-slate-600 dark:text-slate-400" role="status">Loading organizations…</p>
		{:else if loadError}
			<p class="p-2 text-sm text-slate-600 dark:text-slate-400" role="alert">Could not load organizations.</p>
			<button type="button" class="link p-2 text-sm" onclick={loadOrgs}>Try again</button>
		{:else if orgs?.length === 0}
			<p class="p-2 text-sm text-slate-600 dark:text-slate-400">No organizations</p>
		{:else if orgs}
			{#if assumeError}
				<p class="p-2 text-sm text-slate-600 dark:text-slate-400" role="alert">Could not assume organization.</p>
			{/if}
			{#each orgs as org (org.id)}
				<button
					type="button"
					class="block w-full break-words rounded-md px-2 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:text-slate-200 dark:hover:bg-gray-800"
					disabled={assuming}
					onclick={() => assumeOrg(org.id)}
				>
					<span class="font-medium">{org.name}</span>
					<span class="text-xs text-slate-600 dark:text-slate-400">({org.slug})</span>
				</button>
			{/each}
		{/if}
	</div>
{/if}
