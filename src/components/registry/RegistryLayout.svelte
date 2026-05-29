<script lang="ts">
	import type { Snippet } from "svelte";
	import { REGISTRY_ROUTES, type RegistryTab } from "../../lib/registry/routes";

	interface Props {
		activeTab: RegistryTab;
		children: Snippet;
	}

	let { activeTab, children }: Props = $props();

	const tabs: { id: RegistryTab; label: string }[] = [
		{ id: "browse", label: "Browse" },
		{ id: "collections", label: "Collections" },
	];
</script>

<div class="max-w-[90rem] mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="mb-5">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Model Registry</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
			Browse the global model catalog and manage your team&apos;s curated collections.
		</p>
	</div>

	<nav
		class="mb-6 flex flex-wrap gap-1 border-b border-slate-200 dark:border-gray-700"
		aria-label="Model registry"
	>
		{#each tabs as tab (tab.id)}
			<a
				href={REGISTRY_ROUTES.tab(tab.id)}
				class="px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors
					{activeTab === tab.id
					? 'border-brand-600 text-brand-700 dark:text-brand-300'
					: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
				aria-current={activeTab === tab.id ? "page" : undefined}
			>
				{tab.label}
			</a>
		{/each}
	</nav>

	{@render children()}
</div>
