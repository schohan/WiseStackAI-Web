<script lang="ts">
	import {
		ALL_OWNERS,
		ALL_TEAMS,
		ORG_WIDE_TEAM,
		collectionOwnerLabel,
		collectionTeamLabel,
		filterModelCollections,
	} from "../../lib/registry/collection-filters";
	import type {
		CollectionTeamOption,
		ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import { formatWorkspaceRelativeTime } from "../../lib/find/workspace-home";

	interface Props {
		collections: ModelCollectionSummary[];
		teams: CollectionTeamOption[];
		loading?: boolean;
		error?: string | null;
		selectedId?: string | null;
		onselect?: (collectionId: string) => void;
		onloaded?: (collections: ModelCollectionSummary[]) => void;
		onretry?: () => void;
	}

	let {
		collections,
		teams,
		loading = false,
		error = null,
		selectedId = null,
		onselect,
		onloaded,
		onretry,
	}: Props = $props();

	let query = $state("");
	let ownerId = $state(ALL_OWNERS);
	let teamId = $state(ALL_TEAMS);

	const owners = $derived.by(() => {
		const labels = new Map<string, string>();
		for (const collection of collections) {
			if (!collection.createdBy || labels.has(collection.createdBy)) continue;
			labels.set(collection.createdBy, collectionOwnerLabel(collection));
		}
		return [...labels.entries()]
			.map(([id, label]) => ({ id, label }))
			.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
	});

	const hasOrgWide = $derived(collections.some((collection) => !collection.teamId));

	const filtered = $derived(
		filterModelCollections(collections, { query, ownerId, teamId }),
	);

	const facetCount = $derived(Number(ownerId !== ALL_OWNERS) + Number(teamId !== ALL_TEAMS));
	const filtersActive = $derived(Boolean(query.trim()) || facetCount > 0);

	$effect(() => {
		if (!loading && !error) onloaded?.(filtered);
	});

	function clearFilters() {
		query = "";
		ownerId = ALL_OWNERS;
		teamId = ALL_TEAMS;
	}
</script>

<section class="card min-w-0 p-4" aria-labelledby="collections-list-heading">
	<div class="mb-3 flex items-center justify-between gap-2">
		<h2 id="collections-list-heading" class="text-sm font-semibold text-slate-900 dark:text-white">Collections</h2>
		{#if !loading && collections.length > 0}
			<span class="text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
				{filtersActive ? `${filtered.length} of ${collections.length}` : collections.length}
			</span>
		{/if}
	</div>
	<div class="mb-3 flex gap-2">
		<label class="sr-only" for="collection-query">Search collections</label>
		<input
			id="collection-query"
			type="search"
			class="form-input min-w-0 flex-1 text-sm"
			placeholder="Search collections"
			bind:value={query}
		/>
		<button type="button" class="btn btn--secondary shrink-0 text-sm" popovertarget="collection-filters">
			Filters{facetCount ? ` (${facetCount})` : ""}
		</button>
	</div>
	<div
		id="collection-filters"
		popover
		class="collection-filters fixed m-0 w-64 max-w-[calc(100%-2rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-gray-700 dark:bg-gray-900"
		aria-label="Collection filters"
	>
		<div>
			<label for="collection-owner" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
				Owner
			</label>
			<select id="collection-owner" class="form-select w-full text-sm" bind:value={ownerId}>
				<option value={ALL_OWNERS}>All owners</option>
				{#each owners as owner (owner.id)}
					<option value={owner.id}>{owner.label}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="collection-team" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
				Team
			</label>
			<select id="collection-team" class="form-select w-full text-sm" bind:value={teamId}>
				<option value={ALL_TEAMS}>All teams</option>
				{#if hasOrgWide}
					<option value={ORG_WIDE_TEAM}>Organization</option>
				{/if}
				{#each teams as team (team.id)}
					<option value={team.id}>{team.name}</option>
				{/each}
			</select>
		</div>
		{#if facetCount}
			<button type="button" class="btn btn--ghost text-sm" onclick={() => {
				ownerId = ALL_OWNERS;
				teamId = ALL_TEAMS;
			}}>Reset owner and team</button>
		{/if}
	</div>

	{#if error}
		<p class="mb-3 text-sm text-danger">{error}</p>
		<button type="button" class="btn btn--secondary text-sm" onclick={() => onretry?.()}>Retry</button>
	{:else if loading}
		<div class="space-y-2">
			{#each Array(4) as _, index (index)}
				<div class="h-14 animate-pulse rounded bg-slate-100 dark:bg-gray-800"></div>
			{/each}
		</div>
	{:else if filtered.length === 0}
		<div class="rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-gray-700">
			<p class="mb-1 text-sm font-medium text-slate-900 dark:text-white">
				{#if collections.length === 0}
					No model collections yet
				{:else}
					No collections match these filters
				{/if}
			</p>
			<p class="mb-4 text-sm text-slate-600 dark:text-slate-400">
				{#if collections.length === 0}
					Select models in the Model Registry and save them to a collection.
				{:else}
					Try another owner, team, or keyword.
				{/if}
			</p>
			{#if collections.length === 0}
				<a href="/app/registry" class="btn btn--secondary text-sm">Open Model Registry</a>
			{:else if filtersActive}
				<button type="button" class="btn btn--secondary text-sm" onclick={clearFilters}>
					Clear filters
				</button>
			{/if}
		</div>
	{:else}
		<ul class="-mx-1 divide-y divide-slate-100 lg:max-h-[max(12rem,calc(100dvh-13rem))] lg:overflow-y-auto dark:divide-gray-800">
			{#each filtered as collection (collection._id)}
				{@const selected = selectedId === collection._id}
				<li>
					<button
						type="button"
						class="w-full rounded-md border-l-2 border-transparent px-2.5 py-2.5 text-left {selected
							? '!border-brand-500 bg-brand-50 dark:bg-brand-950/40'
							: 'hover:bg-slate-50 dark:hover:bg-gray-800/60'}"
						aria-current={selected ? "true" : undefined}
						onclick={() => onselect?.(collection._id)}
					>
						<span class="flex items-baseline justify-between gap-2">
							<span class="truncate text-sm font-semibold text-slate-900 dark:text-white">{collection.name}</span>
							<span class="shrink-0 text-xs text-slate-600 dark:text-slate-300">
								{collection.inferenceIds.length} {collection.inferenceIds.length === 1 ? "model" : "models"}
							</span>
						</span>
						{#if collection.description}
							<span class="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
								{collection.description}
							</span>
						{/if}
						<span class="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
							{collectionTeamLabel(collection)}
							· {collectionOwnerLabel(collection)}
							· {formatWorkspaceRelativeTime(collection.updatedAt)}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.collection-filters {
		inset: 50% auto auto 50%;
		translate: -50% -50%;
	}

	@supports (position-area: bottom span-left) {
		.collection-filters {
			inset: auto;
			translate: none;
			position-area: bottom span-left;
			position-try-fallbacks: flip-block, flip-inline;
			justify-self: end;
			margin-block-start: 0.25rem;
		}
	}
</style>
