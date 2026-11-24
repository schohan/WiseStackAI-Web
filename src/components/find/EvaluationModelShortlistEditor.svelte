<script lang="ts">
	import { onMount, untrack, type Snippet } from "svelte";
	import { fetchPublishedDiscoveryCategories } from "../../lib/find/inference-model-selection";
	import { countDiscoveryMatches } from "../../lib/features/model-registry/workflows/catalog/discovery-facets";
	import { REGISTRY_CAPABILITY_FILTER_OPTIONS } from "../../lib/features/model-registry/workflows/catalog/registry-capabilities";
	import DiscoveryFilters from "../shared/DiscoveryFilters.svelte";
	import { matchesDiscoveryTasks, type DiscoveryCategory } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";
	import ModelCollectionAccordion from "./ModelCollectionAccordion.svelte";
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		catalogCapabilitiesMatchFilters,
		catalogModelMatchesRange,
	} from "../../lib/find/catalog-model-filter";
	import { catalogModelToRow } from "../../lib/find/catalog-model-rows";
	import type { PresetMatchResult } from "../../lib/find";
	import CapabilityFilterTiers from "../shared/CapabilityFilterTiers.svelte";
	import FilterSlider from "../registry/FilterSlider.svelte";
	import MatchFlowNav from "../shared/MatchFlowNav.svelte";
	import {
		REGISTRY_CONTEXT_MAX,
		REGISTRY_CONTEXT_STEP,
		REGISTRY_PRICE_INPUT_MAX,
		REGISTRY_PRICE_OUTPUT_MAX,
		REGISTRY_PRICE_STEP,
		formatContextFilterValue,
		formatPriceFilterMax,
	} from "../registry/registry-filter-config";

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
		onCapabilityFiltersChange?: (filters: string[]) => void;
		/** Replaces the capability chips when `token` changes. */
		capabilitySeed?: { token: number; filters: string[] } | null;
		/** Context-window and price sliders, plus sort. */
		showRangeFilters?: boolean;
		selectionHint?: string;
		/**
		 * `workflow` puts prompt and models behind tabs and keeps the selection rail beside both.
		 * `split` stacks the catalog and collections, with selection on the side.
		 */
		layout?: "split" | "workflow";
		/** Prompt step, rendered when `layout` is `workflow`. */
		leading?: Snippet;
		/** Run actions, pinned under the selection list. */
		asideFooter?: Snippet;
		step?: "prompt" | "models";
		onStepChange?: (step: "prompt" | "models") => void;
		/** Numbered Prompt / Models navigator. Turn off when the parent draws the flow. */
		showStepNav?: boolean;
		promptDetail?: string;
		modelsDetail?: string;
		/** Shown on the models step so the prompt stays in view while choosing models. */
		promptPreview?: string;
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
		onCapabilityFiltersChange,
		capabilitySeed = null,
		showRangeFilters = false,
		selectionHint = "Click a model to add or remove it from your evaluation.",
		layout = "split",
		leading,
		asideFooter,
		step,
		onStepChange,
		showStepNav = true,
		promptDetail,
		modelsDetail,
		promptPreview = "",
	}: Props = $props();

	let discoveryCategories = $state<DiscoveryCategory[]>([]);
	let categoryId = $state("");
	let taskId = $state("");
	let discoveryError = $state(false);

	onMount(() => {
		const controller = new AbortController();
		void fetchPublishedDiscoveryCategories(controller.signal)
			.then((categories) => { discoveryCategories = categories; })
			.catch(() => { if (!controller.signal.aborted) discoveryError = true; });
		return () => controller.abort();
	});

	let searchQuery = $state("");
	let internalStep = $state<"prompt" | "models">("prompt");
	let browseCatalog = $state(false);
	let showCollections = $state(false);
	let collectionCount = $state<number | null>(null);
	let providerFilter = $state("");
	let capabilityFilters = $state<string[]>([]);
	let appliedCapabilitySeed = $state(0);

	$effect(() => {
		const seed = capabilitySeed;
		if (!seed || seed.token === appliedCapabilitySeed) return;
		appliedCapabilitySeed = seed.token;
		capabilityFilters = [...seed.filters];
		onCapabilityFiltersChange?.(capabilityFilters);
	});
	let capabilitiesOpen = $state(false);
	let rangeOpen = $state(false);
	let minContextTokens = $state(0);
	let maxPriceInput = $state(REGISTRY_PRICE_INPUT_MAX);
	let maxPriceOutput = $state(REGISTRY_PRICE_OUTPUT_MAX);
	let sortBy = $state<"context" | "input-price">("context");
	let loadedCollectionRowsById = $state<Map<string, PresetMatchResult[]>>(new Map());

	const maxPriceInputCap = $derived(
		maxPriceInput < REGISTRY_PRICE_INPUT_MAX ? maxPriceInput : null,
	);
	const maxPriceOutputCap = $derived(
		maxPriceOutput < REGISTRY_PRICE_OUTPUT_MAX ? maxPriceOutput : null,
	);
	const rangeFiltersActive = $derived(
		showRangeFilters &&
			(minContextTokens > 0 || maxPriceInputCap != null || maxPriceOutputCap != null),
	);

	const loadedCollectionRows = $derived(
		[...loadedCollectionRowsById.values()].flat(),
	);

	const modelCreator = (model: RegistryModelForMatch) => model.provider?.name ?? "Unknown";

	function matchesSearch(model: RegistryModelForMatch) {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return true;
		const name = model.displayName ?? model.identifier;
		return name.toLowerCase().includes(q) || modelCreator(model).toLowerCase().includes(q);
	}

	const tasks = $derived(discoveryCategories.find((entry) => entry.id === categoryId)?.tasks
		.filter((entry) => !taskId || entry.id === taskId));
	function matchesDiscovery(model: RegistryModelForMatch) {
		return !tasks || matchesDiscoveryTasks(tasks, model.discoveryCapabilities ?? []);
	}
	const rangeModels = $derived(allModels.filter((model) =>
		!showRangeFilters || catalogModelMatchesRange(model, {
			minContextTokens,
			maxPriceInput: maxPriceInputCap,
			maxPriceOutput: maxPriceOutputCap,
		}),
	));
	const filteredModels = $derived(rangeModels.filter((model) =>
		matchesDiscovery(model) && catalogCapabilitiesMatchFilters(model.capabilities ?? [], capabilityFilters),
	));
	const discoveryCapabilities = (model: RegistryModelForMatch) => model.discoveryCapabilities ?? [];
	const availableDiscovery = $derived(countDiscoveryMatches(allModels, discoveryCategories, discoveryCapabilities));
	const discoveryCounts = $derived(countDiscoveryMatches(
		rangeModels, discoveryCategories, discoveryCapabilities,
		(model) => {
			return matchesSearch(model) && (!providerFilter || modelCreator(model) === providerFilter)
				&& catalogCapabilitiesMatchFilters(model.capabilities ?? [], capabilityFilters);
		},
	));
	const capabilityCounts = $derived.by(() => {
		const rows = filteredModels.filter((model) =>
			matchesSearch(model) && (!providerFilter || modelCreator(model) === providerFilter),
		);
		return Object.fromEntries(REGISTRY_CAPABILITY_FILTER_OPTIONS.map((label) => [
			label, rows.filter((model) => catalogCapabilitiesMatchFilters(model.capabilities ?? [], [label])).length,
		]));
	});
	const providerCounts = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const model of filteredModels.filter(matchesSearch)) {
			const name = modelCreator(model);
			counts.set(name, (counts.get(name) ?? 0) + 1);
		}
		return counts;
	});


	const catalogRows = $derived.by(() => {
		const rows = filteredModels.map(catalogModelToRow);
		if (showRangeFilters && sortBy === "input-price") {
			rows.sort((a, b) => {
				const price = a.pricing.input1kTokens - b.pricing.input1kTokens;
				if (price !== 0) return price;
				return b.contextWindow - a.contextWindow;
			});
		} else {
			rows.sort((a, b) => b.contextWindow - a.contextWindow);
		}
		return rows;
	});

	const matchById = $derived.by(() => {
		const map = new Map<string, PresetMatchResult>();
		for (const model of allModels) {
			const row = catalogModelToRow(model);
			map.set(row.modelId, row);
		}
		for (const row of loadedCollectionRows) map.set(row.modelId, row);
		return map;
	});

	const displayCatalogRows = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return catalogRows.filter((r) => {
			if (providerFilter && r.providerName !== providerFilter) return false;
			if (!q) return true;
			return (
				r.modelName.toLowerCase().includes(q) ||
				r.providerName.toLowerCase().includes(q)
			);
		});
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
		const providers = new Set<string>();
		for (const model of allModels) {
			const name = modelCreator(model);
			if (name) providers.add(name);
		}
		return [...providers].sort((a, b) => a.localeCompare(b));
	});

	const activeStep = $derived(step ?? internalStep);

	const flowSteps = $derived([
		{
			id: "prompt",
			label: "Prompt",
			detail: promptDetail ?? "Write what each model will answer",
		},
		{
			id: "models",
			label: "Models",
			detail:
				modelsDetail ??
				(shortlistedIds.size > 0
					? `${shortlistedIds.size} selected`
					: "Choose models to compare"),
		},
	]);

	function setStep(next: "prompt" | "models") {
		internalStep = next;
		onStepChange?.(next);
	}

	const filtersActive = $derived(
		Boolean(categoryId) || Boolean(searchQuery.trim()) ||
			Boolean(providerFilter) ||
			capabilityFilters.length > 0 ||
			rangeFiltersActive,
	);

	const rangeSummary = $derived.by(() => {
		const parts: string[] = [];
		if (minContextTokens > 0) parts.push(`Context ${formatContextFilterValue(minContextTokens)}`);
		if (maxPriceInputCap != null) {
			parts.push(`Input ${formatPriceFilterMax(maxPriceInput, REGISTRY_PRICE_INPUT_MAX)}`);
		}
		if (maxPriceOutputCap != null) {
			parts.push(`Output ${formatPriceFilterMax(maxPriceOutput, REGISTRY_PRICE_OUTPUT_MAX)}`);
		}
		return parts.join(" · ");
	});

	function toggleCapability(cap: string) {
		const next = capabilityFilters.includes(cap)
			? capabilityFilters.filter((c) => c !== cap)
			: [...capabilityFilters, cap];
		capabilityFilters = next;
		onCapabilityFiltersChange?.(next);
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

	const refinementNames = $derived([
		...(searchQuery.trim() ? ["search"] : []),
		...(providerFilter ? ["model creator"] : []),
		...capabilityFilters,
		...(showRangeFilters && minContextTokens ? ["minimum context"] : []),
		...(showRangeFilters && maxPriceInputCap != null ? ["input price"] : []),
		...(showRangeFilters && maxPriceOutputCap != null ? ["output price"] : []),
	]);

	let lastMatchingRefinement = $state<ReturnType<typeof refinementSnapshot> | null>(null);

	function refinementSnapshot() {
		return {
			categoryId, taskId, searchQuery, minContextTokens, maxPriceInput, maxPriceOutput,
			providerFilter, capabilityFilters: [...capabilityFilters],
		};
	}

	$effect(() => {
		const refinement = refinementSnapshot();
		if (displayCatalogRows.length) untrack(() => { lastMatchingRefinement = refinement; });
	});

	function restoreLastMatchingRefinement() {
		if (!lastMatchingRefinement) return;
		({ searchQuery, minContextTokens, maxPriceInput, maxPriceOutput, providerFilter } = lastMatchingRefinement);
		capabilityFilters = [...lastMatchingRefinement.capabilityFilters];
		onCapabilityFiltersChange?.(capabilityFilters);
	}

	function clearFilters() {
		clearRefinements();
		categoryId = "";
		taskId = "";
	}

	function changeDiscovery(category: string, task: string, clear = false) {
		if (clear) clearRefinements();
		categoryId = category;
		taskId = task;
	}

	function clearRefinements() {
		searchQuery = "";
		providerFilter = "";
		if (capabilityFilters.length > 0) {
			capabilityFilters = [];
			onCapabilityFiltersChange?.([]);
		}
		minContextTokens = 0;
		maxPriceInput = REGISTRY_PRICE_INPUT_MAX;
		maxPriceOutput = REGISTRY_PRICE_OUTPUT_MAX;
	}
</script>

{#snippet catalogBody()}
	<div class="space-y-4">
		<DiscoveryFilters categories={discoveryCategories} {categoryId} {taskId}
			counts={discoveryCounts} availableCounts={availableDiscovery} refinements={refinementNames}
			onChange={changeDiscovery} />
		{#if discoveryError}
			<p class="text-sm text-slate-600 dark:text-slate-400">Task categories are unavailable.</p>
		{/if}
		<div
			class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/30 px-4 py-3 space-y-3"
		>
			<div class="flex flex-col sm:flex-row gap-3 sm:items-end">
				<div class="flex-1 min-w-0">
					<label for="model-search" class="form-label text-xs">Search models</label>
					<input
						id="model-search"
						type="search"
						class="form-input text-sm"
						placeholder="Filter by model name…"
						bind:value={searchQuery}
						onkeydown={(event) => {
							if (event.key === "Enter") event.preventDefault();
						}}
					/>
				</div>
				{#if uniqueProviders.length > 1}
					<div class="sm:w-56 shrink-0">
						<label for="model-provider-filter" class="form-label text-xs">Model creator</label>
						<select id="model-provider-filter" class="form-select text-sm" bind:value={providerFilter}>
							<option value="">All creators ({[...providerCounts.values()].reduce((total, count) => total + count, 0)})</option>
							{#each uniqueProviders as provider (provider)}
								{@const count = providerCounts.get(provider) ?? 0}
								<option value={provider} disabled={provider !== providerFilter && count === 0}>{provider} ({count})</option>
							{/each}
						</select>
					</div>
				{/if}
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors
						{capabilitiesOpen || capabilityFilters.length > 0
						? 'border-primary/40 bg-primary/5 text-slate-900 dark:text-white'
						: 'border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-800'}"
					aria-expanded={capabilitiesOpen}
					aria-controls="shortlist-capability-filters"
					onclick={() => (capabilitiesOpen = !capabilitiesOpen)}
				>
					<svg
						class="w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform {capabilitiesOpen
							? 'rotate-90'
							: ''}"
						viewBox="0 0 20 20"
						fill="currentColor"
						aria-hidden="true"
					>
						<path
							fill-rule="evenodd"
							d="M7.21 14.77a.75.75 0 01.02-1.06L10.94 10 7.23 6.29a.75.75 0 111.06-1.06l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-.02z"
							clip-rule="evenodd"
						/>
					</svg>
					Capabilities
					{#if capabilityFilters.length > 0}
						<span class="badge badge--info">{capabilityFilters.length}</span>
					{/if}
				</button>

				{#if showRangeFilters}
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors
							{rangeOpen || rangeFiltersActive
							? 'border-primary/40 bg-primary/5 text-slate-900 dark:text-white'
							: 'border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-800'}"
						aria-expanded={rangeOpen}
						aria-controls="shortlist-range-filters"
						onclick={() => (rangeOpen = !rangeOpen)}
					>
						<svg
							class="w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform {rangeOpen
								? 'rotate-90'
								: ''}"
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M7.21 14.77a.75.75 0 01.02-1.06L10.94 10 7.23 6.29a.75.75 0 111.06-1.06l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-.02z"
								clip-rule="evenodd"
							/>
						</svg>
						Context &amp; price
						{#if rangeFiltersActive}
							<span class="badge badge--info">On</span>
						{/if}
					</button>
				{/if}

				<p class="text-xs text-slate-500 dark:text-slate-400 sm:ml-auto">
					{displayCatalogRows.length} of {catalogRows.length} model{catalogRows.length === 1
						? ""
						: "s"}
				</p>
				{#if categoryId && refinementNames.length}
					<button type="button" class="text-xs font-medium text-primary hover:underline" onclick={clearRefinements}>
						Clear refinements
					</button>
				{/if}
				{#if filtersActive}
					<button
						type="button"
						class="text-xs font-medium text-primary hover:underline"
						onclick={clearFilters}
					>
						Clear all filters
					</button>
				{/if}
			</div>

			{#if !capabilitiesOpen && capabilityFilters.length > 0}
				<div class="flex flex-wrap gap-1.5" aria-label="Selected capabilities">
					{#each capabilityFilters as cap (cap)}
						<button
							type="button"
							class="badge badge--info cursor-pointer select-none"
							aria-label="Remove {cap} filter"
							onclick={() => toggleCapability(cap)}
						>
							{cap}
							<span class="ml-1" aria-hidden="true">×</span>
						</button>
					{/each}
				</div>
			{/if}

			{#if capabilitiesOpen}
				<div id="shortlist-capability-filters">
					<CapabilityFilterTiers
						selected={capabilityFilters}
						counts={capabilityCounts}
						onToggle={toggleCapability}
						compact
					/>
				</div>
			{/if}

			{#if showRangeFilters && rangeOpen}
				<div id="shortlist-range-filters" class="grid gap-4 sm:grid-cols-2">
					<FilterSlider
						id="shortlist-filter-context-min"
						label="Minimum context window"
						min={0}
						max={REGISTRY_CONTEXT_MAX}
						step={REGISTRY_CONTEXT_STEP}
						bind:value={minContextTokens}
						formatValue={formatContextFilterValue}
					/>
					<div class="space-y-3">
						<div>
							<p class="text-sm font-medium text-slate-700 dark:text-slate-300">
								Price per 1K tokens
							</p>
							<p class="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
								Drag left to set a maximum — right end means no limit
							</p>
						</div>
						<FilterSlider
							id="shortlist-filter-price-input-max"
							label="Input"
							min={0}
							max={REGISTRY_PRICE_INPUT_MAX}
							step={REGISTRY_PRICE_STEP}
							bind:value={maxPriceInput}
							formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_INPUT_MAX)}
						/>
						<FilterSlider
							id="shortlist-filter-price-output-max"
							label="Output"
							min={0}
							max={REGISTRY_PRICE_OUTPUT_MAX}
							step={REGISTRY_PRICE_STEP}
							bind:value={maxPriceOutput}
							formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_OUTPUT_MAX)}
						/>
					</div>
				</div>
			{:else if showRangeFilters && rangeFiltersActive && rangeSummary}
				<p class="text-xs text-slate-500 dark:text-slate-400">{rangeSummary}</p>
			{/if}
		</div>

		<div class="card flex flex-col min-h-0 overflow-hidden">
			<div
				class="shrink-0 border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
			>
				<div class="flex items-start justify-between gap-3">
					<div>
						{#if layout !== "workflow"}
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">All models</h2>
						{/if}
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
							{selectionHint}
						</p>
					</div>
					{#if showRangeFilters}
						<div class="flex flex-wrap justify-end gap-1.5" role="group" aria-label="Sort models">
							<button
								type="button"
								class="badge cursor-pointer select-none {sortBy === 'context'
									? 'badge--info'
									: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
								aria-pressed={sortBy === "context"}
								onclick={() => (sortBy = "context")}
							>
								Largest context
							</button>
							<button
								type="button"
								class="badge cursor-pointer select-none {sortBy === 'input-price'
									? 'badge--info'
									: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
								aria-pressed={sortBy === "input-price"}
								onclick={() => (sortBy = "input-price")}
							>
								Lowest input price
							</button>
						</div>
					{/if}
				</div>
			</div>

			<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(60vh,36rem)]">
				{#if loading}
					<div class="space-y-2 p-4">
						{#each Array(6) as _}
							<div class="h-12 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
						{/each}
					</div>
				{:else if displayCatalogRows.length === 0}
					<div class="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
						{#if filtersActive}
							No models match your filters.
							{#if lastMatchingRefinement?.categoryId === categoryId && lastMatchingRefinement?.taskId === taskId}
								<button type="button" class="ml-2 text-xs font-medium text-primary hover:underline" onclick={restoreLastMatchingRefinement}>Restore last matching filters</button>
							{/if}
						{:else}
							No models available.
						{/if}
					</div>
				{:else}
					<div class="divide-y divide-slate-100 dark:divide-gray-800">
						{#each displayCatalogRows as match (`${match.inferenceId ?? match.modelId}:${match.providerName}`)}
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
{/snippet}

{#snippet collectionsBody()}
	<div class="space-y-3">
		{#if layout === "workflow"}
			<div class="flex items-center justify-between gap-3">
				<p class="text-sm text-slate-600 dark:text-slate-300">
					Open a collection and add its models to this match.
				</p>
				{#if collectionCount != null && collectionCount > 0}
					<a
						href={REGISTRY_ROUTES.collections()}
						class="shrink-0 text-xs font-medium text-primary hover:underline"
					>
						Manage
					</a>
				{/if}
			</div>
		{/if}
		<ModelCollectionAccordion
			{orgId}
			{activeTeamId}
			{matchModelIds}
			selectedIds={shortlistedIds}
			onToggle={toggleModel}
			onSelectAll={onMergeSelection}
			onRowsLoaded={handleCollectionRowsLoaded}
			includeCatalogMatches={layout === "workflow"}
			showEmpty={layout === "workflow"}
			hideHeading={layout === "workflow"}
			listMaxClass={layout === "workflow" ? "max-h-[min(60vh,36rem)]" : "max-h-48"}
			onCount={(count) => (collectionCount = count)}
		/>
	</div>
{/snippet}

{#snippet selectionAside()}
	<aside
		class="w-full card flex flex-col min-h-0 overflow-hidden lg:sticky lg:top-4
			{layout === 'workflow'
			? 'lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100vh-6rem)]'
			: 'lg:w-72 shrink-0 lg:max-h-[calc(100vh-8rem)]'}"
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
				class="btn btn--ghost btn--sm text-danger hover:bg-danger/10"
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
								class="shrink-0 p-1 rounded text-slate-400 hover:text-danger hover:bg-danger/10"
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

		{#if asideFooter}
			<div class="shrink-0 border-t border-slate-200 dark:border-gray-700 p-4 space-y-3 bg-white dark:bg-gray-900">
				{@render asideFooter()}
			</div>
		{/if}
	</aside>
{/snippet}

{#if layout === "workflow"}
	<div class="space-y-4">
		{#if showStepNav}
			<MatchFlowNav
				steps={flowSteps}
				current={activeStep}
				onselect={(id) => setStep(id === "models" ? "models" : "prompt")}
			/>
		{/if}
		<div
			class="grid grid-cols-1 items-start gap-4 {activeStep === 'models'
				? ''
				: 'lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6'}"
		>
		<div class="min-w-0 lg:col-start-1 lg:row-start-1 space-y-4">
			<div class={activeStep === "prompt" ? "space-y-4" : "hidden"}>
				{#if leading}
					{@render leading()}
				{/if}
				<div class="flex justify-end">
					<button type="button" class="btn btn--secondary text-sm" onclick={() => setStep("models")}>
						Choose models
					</button>
				</div>
			</div>

			<div class={activeStep === "models" ? "space-y-4" : "hidden"}>
				{#if promptPreview.trim()}
					<p class="flex items-baseline gap-2 text-sm text-slate-500 dark:text-slate-400">
						<span class="min-w-0 truncate">{promptPreview}</span>
						<button
							type="button"
							class="shrink-0 font-medium text-primary hover:underline"
							onclick={() => setStep("prompt")}
						>
							Edit
						</button>
					</p>
				{/if}

				<section aria-label="Models in this run">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">In this run</h3>
					{#if shortlistedRows.length === 0}
						<p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
							None yet. Search below to add a model.
						</p>
					{:else}
						<ul
							class="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900"
						>
							{#each shortlistedRows as match (match.modelId)}
								<li class="flex items-center justify-between gap-3 px-4 py-3">
									<div class="min-w-0">
										<p class="truncate text-sm font-medium text-slate-900 dark:text-white">
											{match.modelName}
										</p>
										<p class="truncate text-xs text-slate-500 dark:text-slate-400">
											{match.providerName}
										</p>
									</div>
									<button
										type="button"
										class="shrink-0 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400"
										onclick={() => onRemove(match.modelId)}
									>
										Remove
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				<div>
					<label class="sr-only" for="workflow-model-search">Search models</label>
					<input
						id="workflow-model-search"
						type="search"
						bind:value={searchQuery}
						placeholder="Search to add a model"
						class="form-input w-full"
					/>
					{#if searchQuery.trim()}
						<ul
							class="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900"
						>
							{#each displayCatalogRows.slice(0, 8) as match (`${match.inferenceId ?? match.modelId}:${match.providerName}`)}
								{@const selected = shortlistedIds.has(match.modelId)}
								<li>
									<button
										type="button"
										class="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-gray-800/60"
										aria-pressed={selected}
										onclick={() => toggleModel(match.modelId)}
									>
										<span class="min-w-0">
											<span class="block truncate text-sm font-medium text-slate-900 dark:text-white">
												{match.modelName}
											</span>
											<span class="block truncate text-xs text-slate-500">{match.providerName}</span>
										</span>
										<span class="shrink-0 text-xs font-medium {selected ? 'text-primary' : 'text-slate-400'}">
											{selected ? "Added" : "Add"}
										</span>
									</button>
								</li>
							{:else}
								<li class="px-4 py-3 text-sm text-slate-500">No models match that search.</li>
							{/each}
							{#if displayCatalogRows.length > 8}
								<li class="px-4 py-2 text-xs text-slate-500">
									{displayCatalogRows.length - 8} more. Keep typing, or browse the catalog.
								</li>
							{/if}
						</ul>
					{/if}
				</div>

				<div class="flex flex-wrap gap-4 text-sm">
					<button
						type="button"
						class="font-medium text-primary hover:underline"
						aria-expanded={browseCatalog}
						onclick={() => (browseCatalog = !browseCatalog)}
					>
						{browseCatalog ? "Hide catalog" : "Browse all models"}
					</button>
					<button
						type="button"
						class="font-medium text-slate-600 hover:underline dark:text-slate-300"
						aria-expanded={showCollections}
						onclick={() => (showCollections = !showCollections)}
					>
						Collections{collectionCount != null ? ` (${collectionCount})` : ""}
					</button>
				</div>

				{#if browseCatalog}
					{@render catalogBody()}
				{/if}
				{#if showCollections}
					{@render collectionsBody()}
				{/if}

				{#if asideFooter}
					<div class="flex flex-wrap items-center gap-3 [&_.btn]:!w-auto">
						{@render asideFooter()}
					</div>
				{/if}
			</div>
		</div>

		{#if activeStep !== "models"}
			{@render selectionAside()}
		{/if}
		</div>
	</div>
{:else}
	<div class="flex flex-col lg:flex-row gap-4 lg:gap-6 items-start">
		<div class="flex-1 min-w-0 space-y-4 w-full">
			{@render catalogBody()}
			{@render collectionsBody()}
		</div>
		{@render selectionAside()}
	</div>
{/if}
