<script lang="ts">
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import {
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		refreshKey?: number;
	}

	let { orgId, activeTeamId, refreshKey = 0 }: Props = $props();

	let collections = $state<ModelCollectionSummary[]>([]);
	let loading = $state(false);
	let expanded = $state(true);

	async function load() {
		if (!activeTeamId) {
			collections = [];
			return;
		}
		loading = true;
		try {
			collections = await listModelCollections(orgId, activeTeamId);
		} catch {
			collections = [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void refreshKey;
		void load();
	});
</script>

<aside class="card p-4 mb-4">
	<button
		type="button"
		class="flex w-full items-center justify-between text-left"
		onclick={() => (expanded = !expanded)}
	>
		<span class="text-sm font-semibold text-slate-900 dark:text-white">My collections</span>
		<span class="text-xs text-slate-500 dark:text-slate-400">
			{loading ? "…" : collections.length}
			<svg
				class="inline w-4 h-4 ml-1 transition-transform {expanded ? 'rotate-180' : ''}"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
			</svg>
		</span>
	</button>

	{#if expanded}
		<div class="mt-3">
			{#if !activeTeamId}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					Select a team to view shared collections.
				</p>
			{:else if loading}
				<p class="text-xs text-slate-500">Loading…</p>
			{:else if collections.length === 0}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					No collections yet. Select models below and save them to a named collection, or
					<a href={REGISTRY_ROUTES.collections()} class="text-primary hover:underline">manage all collections</a>.
				</p>
			{:else}
				<ul class="space-y-2 max-h-48 overflow-y-auto">
					{#each collections as col (col._id)}
						<li class="text-xs rounded-md bg-slate-50 dark:bg-gray-900 px-2 py-2">
							<p class="font-medium text-slate-800 dark:text-slate-200 truncate" title={col.name}>
								{col.name}
							</p>
							<p class="text-slate-500 dark:text-slate-400 mt-0.5">
								{col.inferenceIds.length} model{col.inferenceIds.length === 1 ? "" : "s"}
								· {col.visibility}
							</p>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</aside>
