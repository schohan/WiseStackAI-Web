<script lang="ts">
	import CollectionModelPicker from "./CollectionModelPicker.svelte";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import { catalogCapabilitiesMatchFilters } from "../../lib/find/catalog-model-filter";
	import { catalogModelToRow } from "../../lib/find/catalog-model-rows";
	import type { PresetMatchResult } from "../../lib/find";
	import {
		REGISTRY_CAPABILITY_FILTER_OPTIONS,
	} from "../../lib/modules/model-registry/registry-capabilities";

	interface Props {
		orgId: string;
		activeTeamId: string;
		allModels: RegistryModelForMatch[];
		collectionRows?: PresetMatchResult[];
		collectionLabel?: string | null;
		loading: boolean;
		shortlistedIds: Set<string>;
		onAdd: (modelId: string) => void;
		onRemove: (modelId: string) => void;
		onClear?: () => void;
		onMergeSelection: (modelIds: string[]) => void;
		onExtraRowsChange: (rows: PresetMatchResult[], collectionName: string | null) => void;
	}

	let {
		orgId,
		activeTeamId,
		allModels,
		collectionRows = [],
		collectionLabel = null,
		loading,
		shortlistedIds,
		onAdd,
		onRemove,
		onClear,
		onMergeSelection,
		onExtraRowsChange,
	}: Props = $props();

	let addSearch = $state("");
	let showAddPanel = $state(false);
	let capabilityFilters = $state<string[]>([]);

	const filteredModels = $derived.by(() => {
		return allModels.filter((model) =>
			catalogCapabilitiesMatchFilters(model.capabilities ?? [], capabilityFilters),
		);
	});

	const catalogRows = $derived(
		[...filteredModels]
			.map(catalogModelToRow)
			.sort((a, b) => b.contextWindow - a.contextWindow),
	);

	const matchById = $derived.by(() => {
		const map = new Map<string, PresetMatchResult>();
		for (const row of catalogRows) map.set(row.modelId, row);
		for (const row of collectionRows) map.set(row.modelId, row);
		return map;
	});

	const shortlistedRows = $derived.by(() => {
		const rows: PresetMatchResult[] = [];
		for (const id of shortlistedIds) {
			const row = matchById.get(id);
			if (row) rows.push(row);
			else {
				rows.push({
					modelId: id,
					modelName: "Unknown model",
					providerName: "—",
					fitScore: 0,
					criteriaMet: {},
					pricing: { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
					contextWindow: 0,
				});
			}
		}
		return rows.sort((a, b) => b.contextWindow - a.contextWindow);
	});

	const availableRows = $derived.by(() => {
		const all = [...catalogRows, ...collectionRows];
		const seen = new Set<string>();
		const rows: PresetMatchResult[] = [];
		for (const row of all) {
			if (shortlistedIds.has(row.modelId) || seen.has(row.modelId)) continue;
			seen.add(row.modelId);
			rows.push(row);
		}
		const q = addSearch.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter(
			(r) =>
				r.modelName.toLowerCase().includes(q) ||
				r.providerName.toLowerCase().includes(q),
		);
	});

	const matchModelIds = $derived(new Set(catalogRows.map((m) => m.modelId)));

	function toggleCapability(cap: string) {
		if (capabilityFilters.includes(cap)) {
			capabilityFilters = capabilityFilters.filter((c) => c !== cap);
		} else {
			capabilityFilters = [...capabilityFilters, cap];
		}
	}

	function formatPrice(pricing: { input1kTokens: number; output1kTokens: number }): string {
		return `$${pricing.input1kTokens.toFixed(4)} / $${pricing.output1kTokens.toFixed(4)}`;
	}

	function formatContextWindow(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(0)}K`;
		return tokens > 0 ? tokens.toString() : "—";
	}

	function isCollectionRow(match: PresetMatchResult): boolean {
		return match.fitScore < 0;
	}

	function addTopMatches(count: number) {
		const top = catalogRows
			.filter((m) => !shortlistedIds.has(m.modelId))
			.slice(0, count)
			.map((m) => m.modelId);
		if (top.length > 0) onMergeSelection(top);
	}
</script>

<div class="space-y-4">
	<div class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/30 px-4 py-3">
		<p class="form-label mb-2">Capabilities</p>
		<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by capability">
			{#each REGISTRY_CAPABILITY_FILTER_OPTIONS as cap (cap)}
				<button
					type="button"
					class="badge cursor-pointer select-none transition-colors {capabilityFilters.includes(cap)
						? 'badge--info'
						: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
					onclick={() => toggleCapability(cap)}
				>
					{cap}
				</button>
			{/each}
		</div>
		<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
			{filteredModels.length} model{filteredModels.length === 1 ? "" : "s"} match
			{capabilityFilters.length ? "selected filters" : "all capabilities"}.
		</p>
	</div>

	<CollectionModelPicker
		{orgId}
		{activeTeamId}
		{matchModelIds}
		selectedIds={shortlistedIds}
		onMergeSelection={onMergeSelection}
		onExtraRowsChange={onExtraRowsChange}
	/>

	<div class="card flex flex-col min-h-0 overflow-hidden">
		<div
			class="shrink-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
		>
			<div class="min-w-0">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
					Shortlisted models
					{#if !loading}
						<span class="font-normal text-slate-500 dark:text-slate-400">
							· {shortlistedRows.length} selected
						</span>
					{/if}
				</h2>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					Only models you add here will be evaluated.
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					class="btn btn--secondary text-xs py-1.5 px-2.5"
					disabled={loading || shortlistedIds.size === 0}
					onclick={() => onClear?.()}
				>
					Clear all
				</button>
				<button
					type="button"
					class="btn btn--primary text-xs py-1.5 px-2.5"
					disabled={loading}
					onclick={() => (showAddPanel = !showAddPanel)}
				>
					{showAddPanel ? "Hide add panel" : "Add models"}
				</button>
			</div>
		</div>

		<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(40vh,24rem)]">
			{#if loading}
				<div class="space-y-2 p-4">
					{#each Array(4) as _}
						<div class="h-14 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
					{/each}
				</div>
			{:else if shortlistedRows.length === 0}
				<div class="p-8 text-center">
					<p class="text-sm text-slate-500 dark:text-slate-400 mb-3">
						No models shortlisted yet. Add models from the catalog below.
					</p>
					<button
						type="button"
						class="btn btn--primary text-sm"
						onclick={() => (showAddPanel = true)}
					>
						Add models
					</button>
				</div>
			{:else}
				<div class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each shortlistedRows as match (match.modelId)}
						<div class="flex items-center gap-3 px-4 py-3 bg-primary/5">
							<div class="flex-1 min-w-0">
								<div class="flex items-center gap-2 flex-wrap">
									<span class="text-sm font-medium text-slate-900 dark:text-white">
										{match.modelName}
									</span>
									<span class="text-xs text-slate-500 dark:text-slate-400"
										>{match.providerName}</span
									>
								</div>
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
									{#if isCollectionRow(match)}
										From collection{collectionLabel ? `: ${collectionLabel}` : ""}
									{:else}
										{formatPrice(match.pricing)} / 1K · {formatContextWindow(match.contextWindow)} ctx
									{/if}
								</p>
							</div>
							<button
								type="button"
								class="btn btn--ghost text-xs shrink-0 text-danger hover:bg-danger/10"
								aria-label="Remove {match.modelName} from shortlist"
								onclick={() => onRemove(match.modelId)}
							>
								Remove
							</button>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</div>

	{#if showAddPanel}
		<div class="card flex flex-col min-h-0 overflow-hidden">
			<div
				class="shrink-0 border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
			>
				<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Add models</h3>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
							{availableRows.length} model{availableRows.length === 1 ? "" : "s"} available
						</p>
					</div>
					<div class="flex flex-wrap gap-2">
						{#if catalogRows.length > 0}
							<button
								type="button"
								class="btn btn--ghost text-xs py-1.5 px-2.5"
								disabled={loading}
								onclick={() => addTopMatches(5)}
							>
								Add top 5
							</button>
						{/if}
					</div>
				</div>
				<input
					type="search"
					class="form-input text-sm mt-3"
					placeholder="Search by model or provider…"
					bind:value={addSearch}
				/>
			</div>

			<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(36vh,20rem)]">
				{#if loading}
					<div class="p-4 text-sm text-slate-500">Loading models…</div>
				{:else if availableRows.length === 0}
					<div class="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
						{#if addSearch.trim() || capabilityFilters.length}
							No models match your filters.
						{:else}
							All matching models are already shortlisted.
						{/if}
					</div>
				{:else}
					<div class="divide-y divide-slate-100 dark:divide-gray-800">
						{#each availableRows as match (match.modelId)}
							<div
								class="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50"
							>
								<div class="flex-1 min-w-0">
									<div class="flex items-center gap-2 flex-wrap">
										<span class="text-sm font-medium text-slate-900 dark:text-white">
											{match.modelName}
										</span>
										<span class="text-xs text-slate-500 dark:text-slate-400"
											>{match.providerName}</span
										>
									</div>
									<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
										{#if isCollectionRow(match)}
											From collection
										{:else}
											{formatPrice(match.pricing)} / 1K · {formatContextWindow(match.contextWindow)} ctx
										{/if}
									</p>
								</div>
								<button
									type="button"
									class="btn btn--secondary text-xs shrink-0"
									aria-label="Add {match.modelName} to shortlist"
									onclick={() => onAdd(match.modelId)}
								>
									Add
								</button>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
