<script lang="ts">
	import { hasModelAccessRules, type ModelAccess } from "../../lib/find/model-access";
	import { fetchModelAccess, modelAccessGapLabel } from "../../lib/find/model-access-api";
	import { untrack } from "svelte";
	import type { RegistryFacetCounts } from "../../lib/features/model-registry/workflows/catalog/inference-registry.service";
	import type { RegistryInferenceListRow } from "../../lib/features/model-registry/workflows/catalog/inference-model.schema";
	import DiscoveryFilters from "../shared/DiscoveryFilters.svelte";
	import type { DiscoveryCategory } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";
	import MoreFilters from "../shared/MoreFilters.svelte";
	import RegistryFilterControls from "./RegistryFilterControls.svelte";
	import ModelCard from "./ModelCard.svelte";
	import SaveToCollectionModal from "./SaveToCollectionModal.svelte";
	import {
		REGISTRY_PRICE_INPUT_MAX,
		REGISTRY_PRICE_OUTPUT_MAX,
		defaultRegistryFilters,
		formatContextFilterValue,
		formatPriceFilterMax,
		formatLeaderboardScoreFilterMin,
		type RegistryFilters,
	} from "./registry-filter-config";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		embedded?: boolean;
	}

	let { orgId, activeTeamId, embedded = false }: Props = $props();

	/** The org's model access lists. Models they exclude are hidden by default, and marked when shown. */
	let orgAccess = $state<ModelAccess | null>(null);
	$effect(() => {
		void fetchModelAccess(orgId).then((access) => (orgAccess = access));
	});
	/** List only the models the org's admins approved. Off shows the whole registry. */
	let approvedOnly = $state(true);
	const orgRestricts = $derived(hasModelAccessRules(orgAccess));

	interface Provider {
		name: string;
		slug: string;
	}

	let providers = $state<Provider[]>([]);
	let models = $state<RegistryInferenceListRow[]>([]);
	let total = $state(0);
	/** Documents in `inferenceModels` before filters (from API). */
	let inferenceSourceCount = $state<number | null>(null);
	let inferenceRecognizedCount = $state<number | null>(null);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let viewMode = $state<"grid" | "table">("table");
	let selectionMode = $state(false);
	let selectedIds = $state<Set<string>>(new Set());
	let catalogIdByInference = $state<Map<string, string>>(new Map());
	let saveModalOpen = $state(false);
	let saveMessage = $state<string | null>(null);

	let filters = $state<RegistryFilters>(defaultRegistryFilters());

	let categories = $state<DiscoveryCategory[]>([]);
	let categoryId = $state("");
	let taskId = $state("");

	let facets = $state<RegistryFacetCounts>();
	let search = $state("");
	const filterChips = $derived.by(() => {
		const defaults = defaultRegistryFilters();
		const chips = filters.capabilities.map((capability) => ({
			id: `capability-${capability}`,
			label: capability,
			remove: () => {
				filters.capabilities = filters.capabilities.filter((value) => value !== capability);
				currentOffset = 0;
			},
		}));

		function add<K extends keyof RegistryFilters>(key: K, label: string) {
			if (filters[key] === defaults[key]) return;
			chips.push({
				id: key,
				label,
				remove: () => {
					filters[key] = defaults[key];
					currentOffset = 0;
				},
			});
		}

		add("provider", providers.find((provider) => provider.slug === filters.provider)?.name ?? filters.provider);
		add("status", filters.status.charAt(0).toUpperCase() + filters.status.slice(1));
		add("minContextTokens", `Context ${formatContextFilterValue(filters.minContextTokens)}`);
		add("maxPriceInput", `Input ${formatPriceFilterMax(filters.maxPriceInput, REGISTRY_PRICE_INPUT_MAX)}`);
		add("maxPriceOutput", `Output ${formatPriceFilterMax(filters.maxPriceOutput, REGISTRY_PRICE_OUTPUT_MAX)}`);
		add("hipaa", "HIPAA");
		add("gdpr", "GDPR");
		add("soc2", "SOC 2");
		add("multiHostOnly", "Multi-host only");
		add("minUptimePercent", `Uptime ≥ ${filters.minUptimePercent}%`);
		add("minMmluPercent", `MMLU ${formatLeaderboardScoreFilterMin(filters.minMmluPercent)}`);
		add("minHumanEvalPercent", `HumanEval ${formatLeaderboardScoreFilterMin(filters.minHumanEvalPercent)}`);
		return chips;
	});
	const refinementNames = $derived([
		...(search.trim() ? ["search"] : []),
		...filterChips.map((chip) => chip.label),
	]);
	const filtersActive = $derived(Boolean(categoryId || taskId || refinementNames.length));

	function clearRefinements() {
		filters = defaultRegistryFilters();
		search = "";
		currentOffset = 0;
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
		currentOffset = 0;
	}

	let sortField = $state("displayName");
	let sortOrder = $state<"asc" | "desc">("asc");
	let currentOffset = $state(0);
	let pageSize = $state(20);

	let totalPages = $derived(Math.ceil(total / pageSize));
	let currentPage = $derived(Math.floor(currentOffset / pageSize) + 1);

	let lastMatchingRefinement = $state<{ filters: RegistryFilters; search: string; categoryId: string; taskId: string } | null>(null);
	const canUndoRefinement = $derived(lastMatchingRefinement?.categoryId === categoryId && lastMatchingRefinement?.taskId === taskId);

	function undoRefinement() {
		if (!lastMatchingRefinement) return;
		filters = $state.snapshot(lastMatchingRefinement.filters);
		search = lastMatchingRefinement.search;
		currentOffset = 0;
	}

	function buildQueryParams(): URLSearchParams {
		const params = new URLSearchParams();
		if (categoryId) params.set("category", categoryId);
		if (taskId) params.set("task", taskId);

		if (filters.provider) params.set("provider", filters.provider);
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
		if (filters.hipaa) params.set("hipaa", "true");
		if (filters.gdpr) params.set("gdpr", "true");
		if (filters.soc2) params.set("soc2", "true");
		if (filters.multiHostOnly) params.set("multiHost", "true");
		if (filters.minUptimePercent > 0) {
			params.set("minUptime", String(filters.minUptimePercent));
		}

		const leaderboardScores: Record<string, number> = {};
		if (filters.minMmluPercent > 0) {
			leaderboardScores.mmlu = filters.minMmluPercent / 100;
		}
		if (filters.minHumanEvalPercent > 0) {
			leaderboardScores.humanEval = filters.minHumanEvalPercent / 100;
		}
		if (Object.keys(leaderboardScores).length) {
			params.set("leaderboardScore", JSON.stringify(leaderboardScores));
		}

		if (search.trim()) params.set("search", search.trim());
		if (approvedOnly) params.set("approvedFor", orgId);
		params.set("sort", sortField);
		params.set("order", sortOrder);
		params.set("limit", String(pageSize));
		params.set("offset", String(currentOffset));

		return params;
	}

	let requestNumber = 0;

	async function fetchModels() {
		const request = ++requestNumber;
		loading = true;
		error = null;

		try {
			const params = buildQueryParams();
			const refinement = { filters: $state.snapshot(filters), search, categoryId, taskId };
			const res = await fetch(`/api/registry/inference-models?${params.toString()}`);
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error((data as Record<string, string>).error ?? `HTTP ${res.status}`);
			}
			const data = await res.json() as {
				models: RegistryInferenceListRow[];
				facets?: RegistryFacetCounts;
				discoveryCategories?: DiscoveryCategory[];
				total: number;
				creators?: Provider[];
				inferenceSourceCount?: number;
				inferenceRecognizedCount?: number;
			};
			if (request !== requestNumber) return;
			categories = data.discoveryCategories ?? [];
			models = data.models ?? [];
			facets = data.facets;
			providers = data.creators ?? [];
			total = data.total ?? 0;
			if (total > 0) lastMatchingRefinement = refinement;
			inferenceSourceCount =
				typeof data.inferenceSourceCount === "number" ? data.inferenceSourceCount : null;
			inferenceRecognizedCount =
				typeof data.inferenceRecognizedCount === "number"
					? data.inferenceRecognizedCount
					: null;
		} catch (err) {
			if (request === requestNumber) error = err instanceof Error ? err.message : "Failed to load models";
		} finally {
			if (request === requestNumber) loading = false;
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
	}

	function goToPage(page: number) {
		currentOffset = (page - 1) * pageSize;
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
		clearSelection();
	}

	$effect(() => {
		buildQueryParams();
		requestNumber++;
		loading = true;
		const timer = setTimeout(() => untrack(fetchModels), 150);
		return () => clearTimeout(timer);
	});

	const SORT_OPTIONS = [
		{ value: "displayName", label: "Name" },
		{ value: "pricing.input1kTokens", label: "Price (Input)" },
		{ value: "pricing.output1kTokens", label: "Price (Output)" },
		{ value: "contextWindow", label: "Context Window" },
		{ value: "leaderboardScores.mmlu", label: "MMLU Score" },
	];

	function modelHref(inferenceId: string): string {
		return `/app/registry/${inferenceId.split("/").map(encodeURIComponent).join("/")}`;
	}

	function formatTokenPrice(per1k?: number, currency = "USD"): string {
		if (!per1k) return "—";
		return new Intl.NumberFormat("en", {
			style: "currency",
			currency: /^[a-z]{3}$/i.test(currency) ? currency : "USD",
			maximumFractionDigits: 8,
			minimumFractionDigits: 2,
		}).format(per1k * 1_000);
	}

	const contextFormat = new Intl.NumberFormat("en");
	const scoreFormat = new Intl.NumberFormat("en", {
		style: "percent",
		maximumFractionDigits: 1,
	});
</script>

{#snippet sortHeader(label: string, field: string, numeric = false)}
	<th scope="col" class="whitespace-nowrap px-3 py-3 {numeric ? 'text-right' : 'text-left'}"
		aria-sort={sortField === field ? (sortOrder === "asc" ? "ascending" : "descending") : undefined}>
		<button type="button" class="font-semibold hover:underline" onclick={() => handleSort(field)}>
			{label}
			{#if sortField === field}
				<span aria-hidden="true">{sortOrder === "asc" ? "↑" : "↓"}</span>
			{/if}
		</button>
	</th>
{/snippet}

<main class="{embedded ? '' : 'max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6'}">
	<!-- Page header -->
	{#if !embedded}
		<div class="mb-6">
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Model Registry</h1>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				Browse model capabilities, pricing, and leaderboard scores.
			</p>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
				Select models and save them to a
				<a href="/app/collections" class="font-medium text-brand-600 hover:text-brand-500">model collection</a>.
				Manage those lists from Model Collections.
			</p>
		</div>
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

	<div class="mb-4 space-y-3">
		<div>
			<label for="registry-model-search" class="form-label text-xs">Search models</label>
			<input
				id="registry-model-search"
				type="search"
				placeholder="Search models…"
				class="form-input text-sm"
				bind:value={search}
				oninput={() => (currentOffset = 0)}
			/>
		</div>

		<DiscoveryFilters {categories} {categoryId} {taskId} counts={facets?.discovery} {loading}
			availableCounts={facets?.availableDiscovery} refinements={refinementNames} compact onChange={changeDiscovery} />

		<MoreFilters chips={filterChips} onReset={filtersActive ? clearFilters : undefined}>
			<RegistryFilterControls {providers} bind:filters {facets} {loading} onchange={() => (currentOffset = 0)} />
		</MoreFilters>
	</div>

	<div class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
		<div role="status" class="mr-auto">
			{#if !error}
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
					{loading ? "Loading models…" : `${total.toLocaleString()} matching ${orgRestricts && approvedOnly ? "approved " : ""}model${total === 1 ? "" : "s"}`}
				</h2>
			{/if}
		</div>
		{#if orgRestricts}
			<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"
				title="Your organization's admins choose which models may be used in Model access settings.">
				<input type="checkbox" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
					bind:checked={approvedOnly} onchange={() => (currentOffset = 0)} />
				Approved by my organization only
			</label>
		{/if}
		<!-- Sort -->
		<div class="flex items-center gap-2">
			<label for="sort-select" class="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">Sort by</label>
			<select
				id="sort-select"
				class="form-select text-sm py-1.5 pr-8"
				bind:value={sortField}
				onchange={() => (currentOffset = 0)}
			>
				{#each SORT_OPTIONS as opt}
					<option value={opt.value}>{opt.label}</option>
				{/each}
			</select>
			<button
				class="btn btn--ghost btn--icon"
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
				aria-label="Grid view"
				aria-pressed={viewMode === "grid"}
			>
				<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
					<path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
				</svg>
			</button>
			<button
				class="p-1.5 rounded {viewMode === 'table' ? 'bg-slate-100 dark:bg-gray-700 text-slate-900 dark:text-white' : 'text-slate-400 hover:text-slate-600'}"
				onclick={() => (viewMode = "table")}
				title="Table view"
				aria-label="Table view"
				aria-pressed={viewMode === "table"}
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
	</div>

	<div class="min-w-0">
		{#if error}
			<div class="card p-6 text-center">
				<p class="text-sm text-danger">{error}</p>
				<button class="btn btn--secondary mt-3 text-sm" onclick={fetchModels}>Retry</button>
			</div>
		{:else if loading && models.length === 0}
			{#if viewMode === "table"}
				<p role="status" class="card p-6 text-sm text-slate-500 dark:text-slate-400">Loading models…</p>
			{:else}
				<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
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
			{/if}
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
					<p class="text-sm text-slate-500 dark:text-slate-400">No {orgRestricts && approvedOnly ? "approved " : ""}models match your filters ({inferenceRecognizedCount ?? inferenceSourceCount} with ids in catalog).</p>
					{#if orgRestricts && approvedOnly}
						<button type="button" class="mt-2 text-xs font-medium text-primary hover:underline" onclick={() => { approvedOnly = false; currentOffset = 0; }}>Show models not approved by your organization</button>
					{/if}
					<p class="text-xs text-slate-400 dark:text-slate-500 mt-1">Try clearing filters or search.</p>
					{#if canUndoRefinement}
						<button type="button" class="mt-2 text-xs font-medium text-primary hover:underline" onclick={undoRefinement}>Restore last matching filters</button>
					{/if}
				{:else}
					<p class="text-sm text-slate-500 dark:text-slate-400">No models match your filters.</p>
					<p class="text-xs text-slate-400 dark:text-slate-500 mt-1 mb-3">
						Try adjusting your search or filter criteria, or start from an application scenario.
					</p>
					<a href="/app/projects/new" class="btn btn--secondary text-sm inline-flex">Create a project</a>
				{/if}
			</div>
		{:else}
			{#if viewMode === "grid"}
				<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 {loading ? 'opacity-60' : ''}">
					{#each models as model (model.inferenceId)}
						<ModelCard
							{model}
							notAllowed={modelAccessGapLabel(model, orgAccess)}
							href={modelHref(model.inferenceId)}
							selectable={selectionMode}
							selected={selectedIds.has(model.inferenceId)}
							onToggle={toggleSelection}
						/>
					{/each}
				</div>
			{:else}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll the table.) -->
				<div class="card overflow-x-auto {loading ? 'opacity-60' : ''}" role="region" aria-label="Model comparison" tabindex="0">
					<table class="w-full text-left text-sm" aria-busy={loading}>
						<caption class="sr-only">Registry models</caption>
						<thead class="bg-slate-50 text-xs text-slate-600 dark:bg-gray-900 dark:text-slate-300">
							<tr>
								{#if selectionMode}
									<th scope="col" class="px-3 py-3"><span class="sr-only">Select</span></th>
								{/if}
								{@render sortHeader("Model", "displayName")}
								<th scope="col" class="px-3 py-3 font-semibold">Model creator</th>
								<th scope="col" class="px-3 py-3 font-semibold">Capabilities</th>
								{@render sortHeader("Context", "contextWindow", true)}
								{@render sortHeader("Input / 1M", "pricing.input1kTokens", true)}
								{@render sortHeader("Output / 1M", "pricing.output1kTokens", true)}
								{@render sortHeader("MMLU", "leaderboardScores.mmlu", true)}
								<th scope="col" class="px-3 py-3 font-semibold">Status</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-200 border-t border-slate-200 text-slate-700 dark:divide-gray-800 dark:border-gray-800 dark:text-slate-300">
							{#each models as model (model.inferenceId)}
								{@const selected = selectedIds.has(model.inferenceId)}
								{@const mmlu = model.leaderboardScores?.mmlu}
								<tr class={selected ? "bg-brand-50 dark:bg-brand-950/30" : "hover:bg-slate-50 dark:hover:bg-gray-900"}>
									{#if selectionMode}
										<td class="px-3 py-3">
											<input type="checkbox" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
												checked={selected} aria-label={`Select ${model.name}`}
												onchange={(event) => toggleSelection(model.inferenceId, event.currentTarget.checked, model.catalogModelId)} />
										</td>
									{/if}
									<th scope="row" class="min-w-36 px-3 py-3 font-medium">
										<a class="text-brand-700 hover:underline dark:text-brand-300" href={modelHref(model.inferenceId)}>{model.name}</a>
										{#if modelAccessGapLabel(model, orgAccess)}
											<span class="block text-xs font-normal text-amber-700 dark:text-amber-300">Not allowed in this organization: {modelAccessGapLabel(model, orgAccess)}</span>
										{/if}
									</th>
									<td class="px-3 py-3">{model.providerLabel || "—"}</td>
									<td class="px-3 py-3 capitalize">{model.outputModalities?.join(", ") || "—"}</td>
									<td class="whitespace-nowrap px-3 py-3 text-right tabular-nums">{model.contextTokens ? contextFormat.format(model.contextTokens) : "—"}</td>
									<td class="whitespace-nowrap px-3 py-3 text-right tabular-nums">{formatTokenPrice(model.pricing?.input1kTokens, model.pricing?.currency)}</td>
									<td class="whitespace-nowrap px-3 py-3 text-right tabular-nums">{formatTokenPrice(model.pricing?.output1kTokens, model.pricing?.currency)}</td>
									<td class="whitespace-nowrap px-3 py-3 text-right tabular-nums">{mmlu == null ? "—" : scoreFormat.format(mmlu > 1 ? mmlu / 100 : mmlu)}</td>
									<td class="px-3 py-3 capitalize">{model.status || "—"}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}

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
