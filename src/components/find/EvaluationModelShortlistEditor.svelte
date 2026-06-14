<script lang="ts">
	import ModelCollectionAccordion from "./ModelCollectionAccordion.svelte";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import { catalogCapabilitiesMatchFilters } from "../../lib/find/catalog-model-filter";
	import { catalogModelToRow } from "../../lib/find/catalog-model-rows";
	import type { PresetMatchResult } from "../../lib/find";
	import { REGISTRY_CAPABILITY_FILTER_OPTIONS } from "../../lib/modules/model-registry/registry-capabilities";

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
		loading,
		shortlistedIds,
		onAdd,
		onRemove,
		onClear,
		onMergeSelection,
		onExtraRowsChange,
	}: Props = $props();

	let searchQuery = $state("");
	let capabilityFilters = $state<string[]>([]);
	let loadedCollectionRowsById = $state<Map<string, PresetMatchResult[]>>(new Map());

	const loadedCollectionRows = $derived(
		[...loadedCollectionRowsById.values()].flat(),
	);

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
		for (const row of loadedCollectionRows) map.set(row.modelId, row);
		return map;
	});

	const displayCatalogRows = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return catalogRows;
		return catalogRows.filter(
			(r) =>
				r.modelName.toLowerCase().includes(q) ||
				r.providerName.toLowerCase().includes(q),
		);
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
		return rows.sort((a, b) => a.modelName.localeCompare(b.modelName));
	});

	const matchModelIds = $derived(new Set(catalogRows.map((m) => m.modelId)));

	const uniqueProviders = $derived.by(() => {
		const providers = new Set(catalogRows.map((r) => r.providerName));
		return [...providers].sort((a, b) => a.localeCompare(b));
	});

	function toggleCapability(cap: string) {
		if (capabilityFilters.includes(cap)) {
			capabilityFilters = capabilityFilters.filter((c) => c !== cap);
		} else {
			capabilityFilters = [...capabilityFilters, cap];
		}
	}

	function toggleModel(modelId: string) {
		if (shortlistedIds.has(modelId)) onRemove(modelId);
		else onAdd(modelId);
	}

	function formatPrice(pricing: { input1kTokens: number; output1kTokens: number }): string {
		return `$${pricing.input1kTokens.toFixed(4)} / $${pricing.output1kTokens.toFixed(4)}`;
	}

	function formatContextWindow(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(0)}K`;
		return tokens > 0 ? tokens.toString() : "—";
	}

	function handleCollectionRowsLoaded(
		collectionId: string,
		rows: PresetMatchResult[],
		_name: string,
	) {
		const next = new Map(loadedCollectionRowsById);
		next.set(collectionId, rows);
		loadedCollectionRowsById = next;
		syncExtraRows();
	}

	function syncExtraRows() {
		onExtraRowsChange(loadedCollectionRows, null);
	}

	function filterByProvider(provider: string) {
		searchQuery = provider;
	}
</script>

<div class="flex flex-col lg:flex-row gap-4 lg:gap-6 items-start">
	<div class="flex-1 min-w-0 space-y-4 w-full">
		<div
			class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/30 px-4 py-3 space-y-3"
		>
			<div>
				<label for="model-search" class="form-label text-xs">Search models</label>
				<input
					id="model-search"
					type="search"
					class="form-input text-sm"
					placeholder="Filter by model name or provider…"
					bind:value={searchQuery}
				/>
			</div>

			{#if uniqueProviders.length > 1 && !searchQuery.trim()}
				<div>
					<p class="text-xs text-slate-500 dark:text-slate-400 mb-1.5">Quick filter by provider</p>
					<div class="flex flex-wrap gap-1.5">
						{#each uniqueProviders.slice(0, 8) as provider (provider)}
							<button
								type="button"
								class="badge cursor-pointer select-none bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700"
								onclick={() => filterByProvider(provider)}
							>
								{provider}
							</button>
						{/each}
					</div>
				</div>
			{/if}

			<div>
				<p class="form-label mb-2">Capabilities</p>
				<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by capability">
					{#each REGISTRY_CAPABILITY_FILTER_OPTIONS as cap (cap)}
						<button
							type="button"
							class="badge cursor-pointer select-none transition-colors {capabilityFilters.includes(
								cap,
							)
								? 'badge--info'
								: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
							onclick={() => toggleCapability(cap)}
						>
							{cap}
						</button>
					{/each}
				</div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
					{displayCatalogRows.length} of {catalogRows.length} model{displayCatalogRows.length ===
					1
						? ""
						: "s"} shown
				</p>
			</div>
		</div>

		<ModelCollectionAccordion
			{orgId}
			{activeTeamId}
			{matchModelIds}
			selectedIds={shortlistedIds}
			onToggle={toggleModel}
			onSelectAll={onMergeSelection}
			onRowsLoaded={handleCollectionRowsLoaded}
		/>

		<div class="card flex flex-col min-h-0 overflow-hidden">
			<div
				class="shrink-0 border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
			>
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">All models</h2>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					Click a model to add or remove it from your evaluation.
				</p>
			</div>

			<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(52vh,32rem)]">
				{#if loading}
					<div class="space-y-2 p-4">
						{#each Array(6) as _}
							<div class="h-12 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
						{/each}
					</div>
				{:else if displayCatalogRows.length === 0}
					<div class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
						{#if searchQuery.trim() || capabilityFilters.length}
							No models match your filters.
						{:else}
							No models available.
						{/if}
					</div>
				{:else}
					<div class="divide-y divide-slate-100 dark:divide-gray-800">
						{#each displayCatalogRows as match (match.modelId)}
							{@const selected = shortlistedIds.has(match.modelId)}
							<button
								type="button"
								class="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors
									{selected
									? 'bg-primary/5 ring-1 ring-inset ring-primary/30'
									: 'hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
								aria-pressed={selected}
								onclick={() => toggleModel(match.modelId)}
							>
								<span
									class="w-4 h-4 shrink-0 rounded border flex items-center justify-center
										{selected
										? 'border-primary bg-primary text-white'
										: 'border-slate-300 dark:border-gray-600'}"
									aria-hidden="true"
								>
									{#if selected}
										<svg class="w-3 h-3" viewBox="0 0 12 12" fill="currentColor">
											<path
												d="M10.28 2.28a.75.75 0 00-1.06-1.06L4.5 5.94 2.78 4.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.06 0l4.75-4.75z"
											/>
										</svg>
									{/if}
								</span>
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
										{formatPrice(match.pricing)} / 1K · {formatContextWindow(match.contextWindow)} ctx
									</p>
								</div>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	</div>

	<aside
		class="w-full lg:w-72 shrink-0 lg:sticky lg:top-4 card flex flex-col min-h-0 overflow-hidden lg:max-h-[calc(100vh-8rem)]"
		aria-label="Selected models"
	>
		<div
			class="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
		>
			<div>
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Selected</h2>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					{shortlistedRows.length} model{shortlistedRows.length === 1 ? "" : "s"}
				</p>
			</div>
			<button
				type="button"
				class="btn btn--ghost text-xs py-1 px-2 text-danger hover:bg-danger/10"
				disabled={loading || shortlistedIds.size === 0}
				onclick={() => onClear?.()}
			>
				Clear
			</button>
		</div>

		<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
			{#if loading}
				<div class="space-y-2 p-4">
					{#each Array(3) as _}
						<div class="h-10 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
					{/each}
				</div>
			{:else if shortlistedRows.length === 0}
				<div class="p-6 text-center">
					<p class="text-xs text-slate-500 dark:text-slate-400">
						No models selected yet. Choose from the catalog or a collection.
					</p>
				</div>
			{:else}
				<ul class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each shortlistedRows as match (match.modelId)}
						<li class="flex items-start gap-2 px-3 py-2.5 group">
							<div class="flex-1 min-w-0">
								<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
									{match.modelName}
								</p>
								<p class="text-xs text-slate-500 dark:text-slate-400 truncate">
									{match.providerName}
								</p>
							</div>
							<button
								type="button"
								class="shrink-0 p-1 rounded text-slate-400 hover:text-danger hover:bg-danger/10 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
								aria-label="Remove {match.modelName}"
								onclick={() => onRemove(match.modelId)}
							>
								<svg class="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
									<path
										d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z"
									/>
								</svg>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</aside>
</div>
