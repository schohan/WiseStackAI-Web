<script lang="ts">
	import { untrack } from "svelte";
	import CreditSpendReport from "../billing/CreditSpendReport.svelte";

	interface OrgSpend {
		organizationId: string;
		name: string;
		creditsSpent: number;
	}

	interface ProviderOrg {
		organizationId: string;
		name: string;
		providerCostUsd: number;
		callCount: number;
	}

	interface ProviderActivity {
		reason: string;
		providerCostUsd: number;
		callCount: number;
	}

	interface ProviderRow {
		billingProvider: string;
		providerCostUsd: number;
		callCount: number;
		organizations: ProviderOrg[];
		activities: ProviderActivity[];
	}

	interface Props {
		focusOrgId?: string;
	}

	let { focusOrgId = "" }: Props = $props();

	let section = $state<"organizations" | "providers">("organizations");
	let organizations = $state<OrgSpend[]>([]);
	let providers = $state<ProviderRow[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let selectedOrg = $state(untrack(() => focusOrgId));

	const REASON_LABEL: Record<string, string> = {
		benchmark_run: "Benchmark",
		quick_compare: "Quick Compare",
		quick_prompt: "Prompt test",
		golden_synthesis: "Golden synthesis",
	};

	function credits(value: number): string {
		return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
	}

	function usd(value: number): string {
		return value.toLocaleString(undefined, { style: "currency", currency: "USD" });
	}

	async function loadOrganizations() {
		const res = await fetch("/api/admin/spend/organizations", { credentials: "include" });
		const data = (await res.json().catch(() => ({}))) as {
			organizations?: OrgSpend[];
			error?: string;
		};
		if (!res.ok) throw new Error(data.error ?? "Failed to load organization spend");
		organizations = data.organizations ?? [];
	}

	async function loadProviders() {
		const res = await fetch("/api/admin/spend/providers", { credentials: "include" });
		const data = (await res.json().catch(() => ({}))) as {
			providers?: ProviderRow[];
			error?: string;
		};
		if (!res.ok) throw new Error(data.error ?? "Failed to load provider charges");
		providers = data.providers ?? [];
	}

	async function load() {
		loading = true;
		error = null;
		try {
			await Promise.all([loadOrganizations(), loadProviders()]);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load spend";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<div class="space-y-6">
	<div>
		<h1 class="text-xl font-semibold text-slate-900 dark:text-white">Spend</h1>
		<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
			Tenant credits and the dollars upstream providers charged WiseStack. Those are different meters.
		</p>
	</div>

	<div class="flex gap-2">
		<button
			type="button"
			class="rounded-md px-3 py-1.5 text-sm font-medium {section === 'organizations'
				? 'bg-brand-600 text-white'
				: 'border border-slate-300 dark:border-gray-600 text-slate-700 dark:text-slate-200'}"
			onclick={() => (section = "organizations")}
		>
			Organizations
		</button>
		<button
			type="button"
			class="rounded-md px-3 py-1.5 text-sm font-medium {section === 'providers'
				? 'bg-brand-600 text-white'
				: 'border border-slate-300 dark:border-gray-600 text-slate-700 dark:text-slate-200'}"
			onclick={() => (section = "providers")}
		>
			Providers
		</button>
	</div>

	{#if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading spend…</p>
	{:else if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if section === "organizations"}
		<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Credits spent, last 30 days</h2>
			{#if organizations.length === 0}
				<p class="mt-3 text-sm text-slate-500 dark:text-slate-400">No credit spend in the last 30 days.</p>
			{:else}
				<ul class="mt-3 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
					{#each organizations as org (org.organizationId)}
						<li class="flex items-center justify-between gap-3 py-2">
							<button
								type="button"
								class="truncate text-left text-brand-600 dark:text-brand-400 hover:underline"
								onclick={() => (selectedOrg = org.organizationId)}
							>
								{org.name}
							</button>
							<span class="tabular-nums font-medium text-slate-800 dark:text-slate-100">
								{credits(org.creditsSpent)}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		{#if selectedOrg}
			<CreditSpendReport orgId={selectedOrg} spendUrl={`/api/admin/spend/organizations/${selectedOrg}`} />
		{/if}
	{:else}
		<p class="text-sm text-slate-500 dark:text-slate-400">
			History is partial. Benchmark dollars already stored are included. Quick Compare and prompt
			charges start from new runs. A tenant credit refund does not change these amounts.
		</p>
		{#if providers.length === 0}
			<p class="text-sm text-slate-500 dark:text-slate-400">No provider charges in the last 30 days.</p>
		{:else}
			{#each providers as provider (provider.billingProvider)}
				<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
					<div class="flex items-baseline justify-between gap-3">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{provider.billingProvider}</h2>
						<p class="tabular-nums text-lg font-semibold text-slate-900 dark:text-white">
							{usd(provider.providerCostUsd)}
						</p>
					</div>
					<p class="text-xs text-slate-500 dark:text-slate-400">{provider.callCount} reported calls</p>
					<div class="mt-4 grid gap-6 lg:grid-cols-2">
						<div>
							<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500">Organizations</h3>
							<ul class="mt-2 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
								{#each provider.organizations as org (org.organizationId)}
									<li class="flex items-center justify-between py-2">
										<a
											href={`/app/admin/tenants/${org.organizationId}#spend`}
											class="text-brand-600 dark:text-brand-400 hover:underline"
										>
											{org.name}
										</a>
										<span class="tabular-nums">{usd(org.providerCostUsd)}</span>
									</li>
								{/each}
							</ul>
						</div>
						<div>
							<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500">Activities</h3>
							<ul class="mt-2 divide-y divide-slate-200 dark:divide-gray-700 text-sm">
								{#each provider.activities as activity (activity.reason)}
									<li class="flex items-center justify-between py-2">
										<span>{REASON_LABEL[activity.reason] ?? activity.reason}</span>
										<span class="tabular-nums">{usd(activity.providerCostUsd)}</span>
									</li>
								{/each}
							</ul>
						</div>
					</div>
				</section>
			{/each}
		{/if}
	{/if}
</div>
