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
	let filtersOpen = $state(false);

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

	const activeFilterCount = $derived(
		(query.trim().length > 0 ? 1 : 0) +
			(ownerId !== ALL_OWNERS ? 1 : 0) +
			(teamId !== ALL_TEAMS ? 1 : 0),
	);
	const filtersActive = $derived(activeFilterCount > 0);

	$effect(() => {
		if (!loading) onloaded?.(filtered);
	});

	function clearFilters() {
		query = "";
		ownerId = ALL_OWNERS;
		teamId = ALL_TEAMS;
	}
</script>

<div class="card p-5">
	<div class="mb-4">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Model collections</h2>
		<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
			Named lists of models. Filter by owner, team, or words in the name and description.
		</p>
	</div>

	<div class="mb-4 overflow-hidden rounded-lg border border-slate-200 dark:border-gray-700">
		<div class="flex items-stretch">
			<button
				type="button"
				class="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left"
				aria-expanded={filtersOpen}
				aria-controls="collection-filters"
				onclick={() => (filtersOpen = !filtersOpen)}
			>
				<span class="text-sm font-semibold text-slate-900 dark:text-white">Filters</span>
				{#if activeFilterCount > 0}
					<span class="badge badge--info">{activeFilterCount}</span>
				{/if}
			</button>
			{#if filtersActive}
				<button
					type="button"
					class="shrink-0 px-2 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
					onclick={clearFilters}
				>
					Clear
				</button>
			{/if}
			<button
				type="button"
				class="shrink-0 px-3"
				aria-expanded={filtersOpen}
				aria-controls="collection-filters"
				aria-label={filtersOpen ? "Collapse filters" : "Expand filters"}
				onclick={() => (filtersOpen = !filtersOpen)}
			>
				<svg
					class="h-5 w-5 text-slate-400 transition-transform {filtersOpen ? 'rotate-180' : ''}"
					fill="none"
					stroke="currentColor"
					viewBox="0 0 24 24"
					aria-hidden="true"
				>
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
				</svg>
			</button>
		</div>
		<div
			id="collection-filters"
			class="space-y-3 border-t border-slate-200 px-3 py-3 dark:border-gray-700"
			hidden={!filtersOpen}
		>
			<div>
				<label for="collection-query" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
					Name or description
				</label>
				<input
					id="collection-query"
					type="search"
					class="form-input w-full text-sm"
					placeholder="Search names or keywords"
					bind:value={query}
				/>
			</div>
			<div>
				<label for="collection-owner" class="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
					Owner
				</label>
				<select id="collection-owner" class="form-input w-full text-sm" bind:value={ownerId}>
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
				<select id="collection-team" class="form-input w-full text-sm" bind:value={teamId}>
					<option value={ALL_TEAMS}>All teams</option>
					{#if hasOrgWide}
						<option value={ORG_WIDE_TEAM}>Organization</option>
					{/if}
					{#each teams as team (team.id)}
						<option value={team.id}>{team.name}</option>
					{/each}
				</select>
			</div>
		</div>
	</div>

	{#if !loading && collections.length > 0}
		<p class="mb-3 text-xs text-slate-500 dark:text-slate-400">
			{filtered.length} of {collections.length}
		</p>
	{/if}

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
		<ul class="-mx-1 divide-y divide-slate-100 dark:divide-gray-800">
			{#each filtered as collection (collection._id)}
				{@const selected = selectedId === collection._id}
				<li>
					<button
						type="button"
						class="w-full rounded-lg px-3 py-2.5 text-left {selected
							? 'bg-brand-50 dark:bg-brand-950/30'
							: 'hover:bg-slate-50 dark:hover:bg-gray-800/60'}"
						aria-current={selected ? "true" : undefined}
						onclick={() => onselect?.(collection._id)}
					>
						<span class="block truncate text-sm font-medium text-slate-900 dark:text-white">
							{collection.name}
						</span>
						{#if collection.description}
							<span class="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
								{collection.description}
							</span>
						{/if}
						<span class="mt-0.5 block truncate text-xs text-slate-400 dark:text-slate-500">
							{collection.inferenceIds.length}
							{collection.inferenceIds.length === 1 ? "model" : "models"}
							· {collectionTeamLabel(collection)}
							· {collectionOwnerLabel(collection)}
							· {formatWorkspaceRelativeTime(collection.updatedAt)}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
