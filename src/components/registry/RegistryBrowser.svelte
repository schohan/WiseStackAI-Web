<script lang="ts">
	import FilterSidebar from "./FilterSidebar.svelte";
	import ModelCard from "./ModelCard.svelte";
	import ModelCollectionsPanel from "./ModelCollectionsPanel.svelte";
	import SaveToCollectionModal from "./SaveToCollectionModal.svelte";
	import {
		REGISTRY_PRICE_INPUT_MAX,
		REGISTRY_PRICE_OUTPUT_MAX,
		defaultRegistryFilters,
		type RegistryFilters,
	} from "./registry-filter-config";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		embedded?: boolean;
	}

	let { orgId, activeTeamId, embedded = false }: Props = $props();

	interface Provider {
		_id: string;
		name: string;
		slug: string;
	}

	interface ScenarioOption {
		id: string;
		title: string;
		category: string;
	}

	interface RegistryInferenceRow {
		inferenceId: string;
		name: string;
		outputModalities: string[];
		contextTokens: number;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		benchmarks: Record<string, number | undefined>;
		status?: string;
		providerLabel: string;
		catalogModelId?: string;
	}

	let providers = $state<Provider[]>([]);
	let scenarios = $state<ScenarioOption[]>([]);
	let models = $state<RegistryInferenceRow[]>([]);
	let total = $state(0);
	/** Documents in `inferenceModels` before filters (from API). */
	let inferenceSourceCount = $state<number | null>(null);
	let inferenceRecognizedCount = $state<number | null>(null);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let viewMode = $state<"grid" | "list">("grid");
	let sidebarOpen = $state(false);
	let selectionMode = $state(false);
	let selectedIds = $state<Set<string>>(new Set());
	let catalogIdByInference = $state<Map<string, string>>(new Map());
	let saveModalOpen = $state(false);
	let collectionsRefreshKey = $state(0);
	let saveMessage = $state<string | null>(null);

	let filters = $state<RegistryFilters>(defaultRegistryFilters());

	let search = $state("");
	let sortField = $state("displayName");
	let sortOrder = $state<"asc" | "desc">("asc");
	let currentOffset = $state(0);
	let pageSize = $state(20);

	let totalPages = $derived(Math.ceil(total / pageSize));
	let currentPage = $derived(Math.floor(currentOffset / pageSize) + 1);

	let debounceTimer: ReturnType<typeof setTimeout> | undefined;

	function debouncedFetch() {
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			currentOffset = 0;
			fetchModels();
		}, 300);
	}

	function buildQueryParams(): URLSearchParams {
		const params = new URLSearchParams();

		if (filters.provider) params.set("provider", filters.provider);
		if (filters.scenarioId) params.set("scenario", filters.scenarioId);
		for (const cap of filters.capabilities) params.append("capability", cap);
		if (filters.minContextTokens > 0) {
			params.set("minContext", String(filters.minContextTokens));
		}
		if (filters.maxPriceInput < REGISTRY_PRICE_INPUT_MAX) {
			params.set("maxPriceInput", String(filters.maxPriceInput));
		}
		if (filters.maxPriceOutput < REGISTRY_PRICE_OUTPUT_MAX) {
			params.set("maxPriceOutput", String(filters.maxPriceOutput));
		}
		if (filters.status) params.set("status", filters.status);

		const benchmarks: Record<string, number> = {};
		if (filters.minMmluPercent > 0) {
			benchmarks.mmlu = filters.minMmluPercent / 100;
		}
		if (filters.minHumanEvalPercent > 0) {
			benchmarks.humanEval = filters.minHumanEvalPercent / 100;
		}
		if (Object.keys(benchmarks).length) {
			params.set("benchmark", JSON.stringify(benchmarks));
		}

		if (search.trim()) params.set("search", search.trim());
		params.set("sort", sortField);
		params.set("order", sortOrder);
		params.set("limit", String(pageSize));
		params.set("offset", String(currentOffset));

		return params;
	}

	async function fetchModels() {
		loading = true;
		error = null;

		try {
			const params = buildQueryParams();
			const res = await fetch(`/api/registry/inference-models?${params.toString()}`);
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error((data as Record<string, string>).error ?? `HTTP ${res.status}`);
			}
			const data = await res.json() as {
				models: RegistryInferenceRow[];
				total: number;
				inferenceSourceCount?: number;
				inferenceRecognizedCount?: number;
			};
			models = data.models ?? [];
			total = data.total ?? 0;
			inferenceSourceCount =
				typeof data.inferenceSourceCount === "number" ? data.inferenceSourceCount : null;
			inferenceRecognizedCount =
				typeof data.inferenceRecognizedCount === "number"
					? data.inferenceRecognizedCount
					: null;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load models";
		} finally {
			loading = false;
		}
	}

	async function fetchProviders() {
		try {
			const res = await fetch("/api/providers");
			if (res.ok) {
				const data = await res.json() as { providers: Provider[] };
				providers = data.providers;
			}
		} catch {
			// providers are non-critical; sidebar will work without them
		}
	}

	async function fetchScenarioOptions() {
		try {
			const res = await fetch("/api/registry/evaluation-scenarios");
			if (res.ok) {
				const data = (await res.json()) as { scenarios: ScenarioOption[] };
				scenarios = data.scenarios ?? [];
			}
		} catch {
			// scenarios are non-critical; sidebar will work without them
		}
	}

	function handleSort(field: string) {
		if (sortField === field) {
			sortOrder = sortOrder === "asc" ? "desc" : "asc";
		} else {
			sortField = field;
			sortOrder = "asc";
		}
		currentOffset = 0;
		fetchModels();
	}

	function goToPage(page: number) {
		currentOffset = (page - 1) * pageSize;
		fetchModels();
	}

	const selectedCount = $derived(selectedIds.size);
	const selectedInferenceIds = $derived([...selectedIds]);
	const selectedCatalogModelIds = $derived(
		[...selectedIds]
			.map((id) => catalogIdByInference.get(id))
			.filter((id): id is string => Boolean(id)),
	);

	function toggleSelection(inferenceId: string, next: boolean, catalogModelId?: string) {
		const nextSet = new Set(selectedIds);
		const nextCatalog = new Map(catalogIdByInference);
		if (next) {
			nextSet.add(inferenceId);
			if (catalogModelId) nextCatalog.set(inferenceId, catalogModelId);
		} else {
			nextSet.delete(inferenceId);
			nextCatalog.delete(inferenceId);
		}
		selectedIds = nextSet;
		catalogIdByInference = nextCatalog;
	}

	function clearSelection() {
		selectedIds = new Set();
		catalogIdByInference = new Map();
		selectionMode = false;
	}

	function openSaveModal() {
		if (selectedCount === 0) return;
		saveModalOpen = true;
	}

	function handleSaved(message: string) {
		saveMessage = message;
		collectionsRefreshKey += 1;
		clearSelection();
	}

	$effect(() => {
		fetchProviders();
		fetchScenarioOptions();
		fetchModels();
	});

	const SORT_OPTIONS = [
		{ value: "displayName", label: "Name" },
		{ value: "pricing.input1kTokens", label: "Price (Input)" },
		{ value: "pricing.output1kTokens", label: "Price (Output)" },
		{ value: "contextWindow", label: "Context Window" },
		{ value: "benchmarks.mmlu", label: "MMLU Score" },
	];
</script>

<main class="{embedded ? '' : 'max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6'}">
	<!-- Page header -->
	{#if !embedded}
		<div class="mb-6">
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Model Registry</h1>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				{total} models in the inference catalog — capabilities and pricing from OpenRouter-style records; benchmarks from the registry when the slug matches.
			</p>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
				Select models and save them to named collections for your team — use later in evaluations or share for application work without a golden dataset.
			</p>
		</div>
	{:else}
		<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
			{total} models — filter, compare, and save to collections.
		</p>
	{/if}

	{#if saveMessage}
		<div
			class="mb-4 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2 text-sm text-emerald-800 dark:text-emerald-300"
			role="status"
		>
			{saveMessage}
			<button
				type="button"
				class="ml-2 text-emerald-700 dark:text-emerald-400 underline text-xs"
				onclick={() => (saveMessage = null)}
			>
				Dismiss
			</button>
		</div>
	{/if}

	<!-- Toolbar -->
	<div class="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-5">
		<!-- Search -->
		<div class="relative flex-1 w-full sm:max-w-md">
			<svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
			</svg>
			<input
				type="text"
				placeholder="Search models..."
				class="form-input pl-10"
				bind:value={search}
				oninput={debouncedFetch}
			/>
		</div>

		<!-- Sort -->
		<div class="flex items-center gap-2">
			<label for="sort-select" class="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">Sort by</label>
			<select
				id="sort-select"
				class="form-select text-sm py-1.5 pr-8"
				bind:value={sortField}
				onchange={() => { currentOffset = 0; fetchModels(); }}
			>
				{#each SORT_OPTIONS as opt}
					<option value={opt.value}>{opt.label}</option>
				{/each}
			</select>
			<button
				class="btn btn--ghost p-1.5"
				onclick={() => handleSort(sortField)}
				title="Toggle sort order"
			>
				{#if sortOrder === "asc"}
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
					</svg>
				{:else}
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h9m5-4v12m0 0l-4-4m4 4l4-4" />
					</svg>
				{/if}
			</button>
		</div>

		<!-- View mode toggle -->
		<div class="flex items-center gap-1 border border-slate-200 dark:border-gray-700 rounded-md p-0.5">
			<button
				class="p-1.5 rounded {viewMode === 'grid' ? 'bg-slate-100 dark:bg-gray-700 text-slate-900 dark:text-white' : 'text-slate-400 hover:text-slate-600'}"
				onclick={() => (viewMode = "grid")}
				title="Grid view"
			>
				<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
					<path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
				</svg>
			</button>
			<button
				class="p-1.5 rounded {viewMode === 'list' ? 'bg-slate-100 dark:bg-gray-700 text-slate-900 dark:text-white' : 'text-slate-400 hover:text-slate-600'}"
				onclick={() => (viewMode = "list")}
				title="List view"
			>
				<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
					<path fill-rule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clip-rule="evenodd" />
				</svg>
			</button>
		</div>

		<button
			type="button"
			class="btn {selectionMode ? 'btn--primary' : 'btn--secondary'} text-sm"
			onclick={() => {
				selectionMode = !selectionMode;
				if (!selectionMode) selectedIds = new Set();
			}}
		>
			{selectionMode ? "Cancel selection" : "Select models"}
		</button>

		<!-- Mobile filter toggle -->
		<button
			class="btn btn--secondary lg:hidden"
			onclick={() => (sidebarOpen = true)}
		>
			<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
			</svg>
			Filters
		</button>
	</div>

	<!-- Main content area -->
	<div class="flex gap-8 lg:gap-10">
		<!-- Sidebar -->
		<div class="hidden lg:block w-72 shrink-0 space-y-4">
			<ModelCollectionsPanel {orgId} {activeTeamId} refreshKey={collectionsRefreshKey} />
			<FilterSidebar
				{providers}
				{scenarios}
				bind:filters
				onchange={debouncedFetch}
				bind:open={sidebarOpen}
			/>
		</div>

		<!-- Mobile sidebar -->
		<div class="lg:hidden">
			<FilterSidebar
				{providers}
				{scenarios}
				bind:filters
				onchange={debouncedFetch}
				bind:open={sidebarOpen}
			/>
		</div>

		<!-- Results -->
		<div class="flex-1 min-w-0">
			{#if error}
				<div class="card p-6 text-center">
					<p class="text-sm text-danger">{error}</p>
					<button class="btn btn--secondary mt-3 text-sm" onclick={fetchModels}>Retry</button>
				</div>
			{:else if loading && models.length === 0}
				<div class="grid {viewMode === 'grid' ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3' : 'grid-cols-1'} gap-4">
					{#each Array(6) as _}
						<div class="card p-4 animate-pulse">
							<div class="h-3 bg-slate-200 dark:bg-gray-700 rounded w-1/3 mb-3"></div>
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-2/3 mb-4"></div>
							<div class="grid grid-cols-2 gap-2 mb-3">
								<div class="h-10 bg-slate-100 dark:bg-gray-800 rounded"></div>
								<div class="h-10 bg-slate-100 dark:bg-gray-800 rounded"></div>
							</div>
							<div class="h-3 bg-slate-200 dark:bg-gray-700 rounded w-1/2 mb-2"></div>
							<div class="flex gap-1">
								<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-12"></div>
								<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-10"></div>
							</div>
						</div>
					{/each}
				</div>
			{:else if models.length === 0}
				<div class="card p-12 text-center">
					<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
					</svg>
					{#if inferenceSourceCount === 0}
						<p class="text-sm text-slate-500 dark:text-slate-400">No documents found in the <code class="text-xs bg-slate-100 dark:bg-gray-800 px-1 rounded">inferenceModels</code> collection.</p>
						<p class="text-xs text-slate-400 dark:text-slate-500 mt-2">Load or sync inference catalog data into MongoDB, then refresh this page.</p>
					{:else if inferenceSourceCount != null && inferenceSourceCount > 0 && inferenceRecognizedCount === 0}
						<p class="text-sm text-slate-500 dark:text-slate-400">
							Found {inferenceSourceCount} document(s) in <code class="text-xs bg-slate-100 dark:bg-gray-800 px-1 rounded">inferenceModels</code>, but none have a recognizable model id.
						</p>
						<p class="text-xs text-slate-400 dark:text-slate-500 mt-2">
							Ensure each document exposes <code class="text-xs bg-slate-100 dark:bg-gray-800 px-1 rounded">id</code> or <code class="text-xs bg-slate-100 dark:bg-gray-800 px-1 rounded">slug</code> (OpenRouter style), or nest fields under <code class="text-xs bg-slate-100 dark:bg-gray-800 px-1 rounded">inferenceModel</code> / <code class="text-xs bg-slate-100 dark:bg-gray-800 px-1 rounded">data</code>.
						</p>
					{:else if inferenceSourceCount != null && inferenceSourceCount > 0}
						<p class="text-sm text-slate-500 dark:text-slate-400">No models match your filters ({inferenceRecognizedCount ?? inferenceSourceCount} with ids in catalog).</p>
						<p class="text-xs text-slate-400 dark:text-slate-500 mt-1">Try clearing filters or search.</p>
					{:else}
						<p class="text-sm text-slate-500 dark:text-slate-400">No models match your filters.</p>
						<p class="text-xs text-slate-400 dark:text-slate-500 mt-1 mb-3">
							Try adjusting your search or filter criteria, or start from an application scenario.
						</p>
						<a href="/app/workspaces/new" class="btn btn--secondary text-sm inline-flex">Find models by scenario</a>
					{/if}
				</div>
			{:else}
				<!-- Model grid/list -->
				<div class="grid {viewMode === 'grid' ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3' : 'grid-cols-1'} gap-4 {loading ? 'opacity-60' : ''}">
					{#each models as model (model.inferenceId)}
						<ModelCard
							{model}
							href={`/app/registry/${model.inferenceId.split("/").map(encodeURIComponent).join("/")}`}
							selectable={selectionMode}
							selected={selectedIds.has(model.inferenceId)}
							onToggle={toggleSelection}
						/>
					{/each}
				</div>

				<!-- Pagination -->
				{#if totalPages > 1}
					<div class="flex items-center justify-between mt-6 pt-4 border-t border-slate-200 dark:border-gray-800">
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Showing {currentOffset + 1}–{Math.min(currentOffset + pageSize, total)} of {total}
						</p>
						<div class="flex items-center gap-1">
							<button
								class="btn btn--ghost text-sm px-2 py-1"
								disabled={currentPage <= 1}
								onclick={() => goToPage(currentPage - 1)}
							>
								Previous
							</button>
							{#each Array(Math.min(totalPages, 7)) as _, i}
								{@const page = totalPages <= 7 ? i + 1 : (
									currentPage <= 4 ? i + 1 :
									currentPage >= totalPages - 3 ? totalPages - 6 + i :
									currentPage - 3 + i
								)}
								<button
									class="text-sm px-2.5 py-1 rounded-md transition-colors {currentPage === page ? 'bg-brand-600 text-white font-medium' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-800'}"
									onclick={() => goToPage(page)}
								>
									{page}
								</button>
							{/each}
							<button
								class="btn btn--ghost text-sm px-2 py-1"
								disabled={currentPage >= totalPages}
								onclick={() => goToPage(currentPage + 1)}
							>
								Next
							</button>
						</div>
					</div>
				{/if}
			{/if}
		</div>
	</div>

	{#if selectionMode && selectedCount > 0}
		<div
			class="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-gray-800 bg-white/95 dark:bg-gray-950/95 backdrop-blur px-4 py-3"
		>
			<div class="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
				<p class="text-sm font-medium text-slate-900 dark:text-white">
					{selectedCount} model{selectedCount === 1 ? "" : "s"} selected
				</p>
				<div class="flex items-center gap-2">
					<button type="button" class="btn btn--ghost text-sm" onclick={clearSelection}>
						Clear
					</button>
					<button type="button" class="btn btn--primary text-sm" onclick={openSaveModal}>
						Save to collection
					</button>
				</div>
			</div>
		</div>
	{/if}

	<SaveToCollectionModal
		{orgId}
		{activeTeamId}
		selectedInferenceIds={selectedInferenceIds}
		selectedCatalogModelIds={selectedCatalogModelIds}
		open={saveModalOpen}
		onclose={() => (saveModalOpen = false)}
		onsaved={handleSaved}
	/>
</main>
