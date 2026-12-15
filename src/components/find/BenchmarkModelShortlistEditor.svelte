<script lang="ts">
	import { onMount, untrack, type Snippet } from "svelte";
	import { fetchPublishedDiscoveryCategories } from "../../lib/find/inference-model-selection";
	import { countDiscoveryMatches } from "../../lib/features/model-registry/workflows/catalog/discovery-facets";
	import { REGISTRY_CAPABILITY_FILTER_OPTIONS } from "../../lib/features/model-registry/workflows/catalog/registry-capabilities";
	import DiscoveryFilters from "../shared/DiscoveryFilters.svelte";
	import MoreFilters from "../shared/MoreFilters.svelte";
	import { matchesDiscoveryTasks, type DiscoveryCategory } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";
	import { formatPerKPrice, sortModelRows, type ModelSort } from "../../lib/find/model-pricing";
	import ModelCollectionAccordion from "./ModelCollectionAccordion.svelte";
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		catalogCapabilitiesMatchFilters,
		catalogModelMatchesRange,
	} from "../../lib/find/catalog-model-filter";
	import { catalogModelToRow } from "../../lib/find/catalog-model-rows";
	import { modelReadsImages } from "../../lib/model-image-input";
	import type { ProjectMatchResult } from "../../lib/find";
	import CapabilityFilterTiers from "../shared/CapabilityFilterTiers.svelte";
	import FilterSlider from "../registry/FilterSlider.svelte";
	import MatchFlowNav from "../shared/MatchFlowNav.svelte";
	import { complianceGaps, filterModels, type ComplianceRequirementsInput } from "../../lib/find/model-filter";
	import { modelAccessGap, pricedHost, type ModelAccess } from "../../lib/find/model-access";
	import { fetchModelAccess, modelAccessGapLabel } from "../../lib/find/model-access-api";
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
		collectionRows?: ProjectMatchResult[];
		collectionLabel?: string | null;
		loading: boolean;
		shortlistedIds: Set<string>;
		onAdd: (modelId: string) => void;
		onRemove: (modelId: string) => void;
		onClear?: () => void;
		onMergeSelection: (modelIds: string[]) => void;
		onExtraRowsChange: (rows: ProjectMatchResult[], collectionName: string | null) => void;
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
		quickCompareCreation?: boolean;
		step?: "prompt" | "models";
		onStepChange?: (step: "prompt" | "models") => void;
		/** Numbered Prompt / Models navigator. Turn off when the parent draws the flow. */
		showStepNav?: boolean;
		promptDetail?: string;
		modelsDetail?: string;
		/** Shown on the models step so the prompt stays in view while choosing models. */
		promptPreview?: string;
		/** The cases or the Quick Compare have images: offer only models that read images. */
		requireImageInput?: boolean;
		/** The scenario's task (filter layer 3). It starts the task filter, and the person can show all. */
		initialDiscovery?: { categoryId: string; taskId?: string } | null;
		/** The project's compliance requirements (filter layer 2). Models that miss them are never offered. */
		projectCompliance?: ComplianceRequirementsInput | null;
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
		selectionHint = "Click a model to add or remove it from your benchmark.",
		layout = "split",
		leading,
		asideFooter,
		quickCompareCreation = false,
		step,
		onStepChange,
		showStepNav = true,
		promptDetail,
		modelsDetail,
		promptPreview = "",
		requireImageInput = false,
		initialDiscovery = null,
		projectCompliance = null,
	}: Props = $props();

	/** The org's model access lists (filter layer 1). Null until loaded. */
	let orgAccess = $state<ModelAccess | null>(null);
	$effect(() => {
		let cancelled = false;
		void fetchModelAccess(orgId).then((access) => {
			if (!cancelled) orgAccess = access;
		});
		return () => {
			cancelled = true;
		};
	});
	const accessFacts = (model: RegistryModelForMatch) => ({
		creatorSlug: model.creatorSlug ?? model.identifier.split("/")[0].toLowerCase(),
		hosts: model.hosts,
	});

	/** Under a hosting list, each model is shown, sorted and filtered at its cheapest allowed host's price. */
	const pricedModels = $derived(
		allModels.map((model) => {
			const host = pricedHost(accessFacts(model), orgAccess);
			return host
				? { ...model, pricing: { ...model.pricing, input1kTokens: host.inputPer1m / 1000, output1kTokens: host.outputPer1m / 1000 } }
				: model;
		}),
	);

	// Layers 1 and 2 are hard: models that fail them are never listed. Layer 3 (the scenario) is the task filter below.
	const layered = $derived(filterModels(pricedModels, {
		orgGap: (model) => modelAccessGap(accessFacts(model), orgAccess),
		compliance: projectCompliance,
		complianceOf: (model) => model.compliance,
		discoveryCapabilitiesOf: (model) => model.discoveryCapabilities ?? [],
	}));
	/** Shortlisted models the org's lists or the project's compliance requirements rule out, and why. */
	const blockedShortlist = $derived(
		allModels.flatMap((model) => {
			if (!shortlistedIds.has(model._id)) return [];
			const orgReason = modelAccessGapLabel(accessFacts(model), orgAccess);
			if (orgReason) return [{ model, reason: orgReason }];
			const gaps = complianceGaps(model.compliance, projectCompliance);
			return gaps.length ? [{ model, reason: `doesn't meet this project's requirements: ${gaps.join(", ")}` }] : [];
		}),
	);

	const imageModelIds = $derived(
		new Set(allModels.filter(modelReadsImages).map((model) => model._id)),
	);
	const hiddenForImages = $derived(requireImageInput ? layered.allowed.length - layered.allowed.filter((model) => imageModelIds.has(model._id)).length : 0);

	let discoveryCategories = $state<DiscoveryCategory[]>([]);
	let categoryId = $state("");
	let taskId = $state("");
	let discoveryError = $state(false);
	/** The scenario task last applied, so a new scenario re-seeds the filter but a manual change sticks. */
	let appliedDiscoveryKey: string | null = null;

	// Start from the scenario's task once categories load, and again when the scenario changes.
	// Ids the admin removed are skipped. General (null) clears the filter.
	$effect(() => {
		if (discoveryCategories.length === 0) return;
		const key = initialDiscovery ? `${initialDiscovery.categoryId}/${initialDiscovery.taskId ?? ""}` : "";
		if (key === appliedDiscoveryKey) return;
		const firstApply = appliedDiscoveryKey === null;
		appliedDiscoveryKey = key;
		if (!initialDiscovery) {
			if (!firstApply) {
				categoryId = "";
				taskId = "";
			}
			return;
		}
		const category = discoveryCategories.find((entry) => entry.id === initialDiscovery.categoryId);
		if (!category) return;
		categoryId = category.id;
		taskId = category.tasks.some((entry) => entry.id === initialDiscovery.taskId) ? initialDiscovery.taskId ?? "" : "";
	});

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
	let minContextTokens = $state(0);
	let maxPriceInput = $state(REGISTRY_PRICE_INPUT_MAX);
	let maxPriceOutput = $state(REGISTRY_PRICE_OUTPUT_MAX);
	let sortBy = $state<ModelSort>("recommended");
	let loadedCollectionRowsById = $state<Map<string, ProjectMatchResult[]>>(new Map());

	const maxPriceInputCap = $derived(
		maxPriceInput < REGISTRY_PRICE_INPUT_MAX ? maxPriceInput : null,
	);
	const maxPriceOutputCap = $derived(
		maxPriceOutput < REGISTRY_PRICE_OUTPUT_MAX ? maxPriceOutput : null,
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
	const rangeModels = $derived(layered.allowed.filter((model) =>
		(!requireImageInput || imageModelIds.has(model._id)) &&
		(!showRangeFilters || catalogModelMatchesRange(model, {
			minContextTokens,
			maxPriceInput: maxPriceInputCap,
			maxPriceOutput: maxPriceOutputCap,
		})),
	));
	const filteredModels = $derived(rangeModels.filter((model) =>
		matchesDiscovery(model) && catalogCapabilitiesMatchFilters(model.capabilities ?? [], capabilityFilters),
	));
	const discoveryCapabilities = (model: RegistryModelForMatch) => model.discoveryCapabilities ?? [];
	const availableDiscovery = $derived(countDiscoveryMatches(layered.allowed, discoveryCategories, discoveryCapabilities));
	/** The task filter still shows the scenario's task, so the list is narrowed to the scenario. */
	const scenarioFilterOn = $derived(Boolean(initialDiscovery && categoryId === initialDiscovery.categoryId && taskId === (initialDiscovery.taskId ?? "")));
	const scenarioTasks = $derived.by(() => {
		if (!initialDiscovery) return null;
		const category = discoveryCategories.find((entry) => entry.id === initialDiscovery.categoryId);
		return category?.tasks.filter((entry) => !initialDiscovery.taskId || entry.id === initialDiscovery.taskId) ?? null;
	});
	const outsideScenario = $derived(scenarioTasks
		? filterModels(rangeModels, { complianceOf: () => undefined, discoveryCapabilitiesOf: discoveryCapabilities, scenarioTasks }).outsideScenario
		: 0);

	function showScenarioFit(on: boolean) {
		if (on && initialDiscovery) changeDiscovery(initialDiscovery.categoryId, initialDiscovery.taskId ?? "");
		else changeDiscovery("", "");
	}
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
		return sortModelRows(rows, showRangeFilters ? sortBy : "recommended", shortlistedIds);
	});

	const matchById = $derived.by(() => {
		const map = new Map<string, ProjectMatchResult>();
		for (const model of pricedModels) {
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
		const rows: ProjectMatchResult[] = [];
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

	const matchingProviders = $derived(
		[...providerCounts.keys()].sort((a, b) => a.localeCompare(b)),
	);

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

	const moreFilterChips = $derived.by(() => {
		const chips = capabilityFilters.map((capability) => ({
			id: `capability-${capability}`,
			label: capability,
			remove: () => toggleCapability(capability),
		}));
		if (quickCompareCreation && categoryId) {
			const category = discoveryCategories.find((item) => item.id === categoryId);
			const task = category?.tasks.find((item) => item.id === taskId);
			chips.unshift({
				id: "discovery",
				label: task?.label ?? category?.label ?? categoryId,
				remove: () => changeDiscovery("", ""),
			});
		}
		if (providerFilter) {
			chips.unshift({ id: "creator", label: providerFilter, remove: () => (providerFilter = "") });
		}
		if (showRangeFilters && minContextTokens > 0) {
			chips.push({
				id: "context",
				label: `Context ≥ ${formatContextFilterValue(minContextTokens)}`,
				remove: () => (minContextTokens = 0),
			});
		}
		if (showRangeFilters && maxPriceInputCap != null) {
			chips.push({
				id: "input-price",
				label: `Input ${formatPriceFilterMax(maxPriceInput, REGISTRY_PRICE_INPUT_MAX)}`,
				remove: () => (maxPriceInput = REGISTRY_PRICE_INPUT_MAX),
			});
		}
		if (showRangeFilters && maxPriceOutputCap != null) {
			chips.push({
				id: "output-price",
				label: `Output ${formatPriceFilterMax(maxPriceOutput, REGISTRY_PRICE_OUTPUT_MAX)}`,
				remove: () => (maxPriceOutput = REGISTRY_PRICE_OUTPUT_MAX),
			});
		}
		return chips;
	});

	const filtersActive = $derived(
		Boolean(categoryId || searchQuery.trim() || moreFilterChips.length),
	);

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
		return formatPerKPrice(pricing);
	}

	function formatContextWindow(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(0)}K`;
		return tokens > 0 ? tokens.toString() : "—";
	}

	function handleCollectionRowsLoaded(
		collectionId: string,
		rows: ProjectMatchResult[],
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

{#snippet discoveryFilters()}
	<DiscoveryFilters categories={discoveryCategories} {categoryId} {taskId}
		counts={loading ? undefined : discoveryCounts} availableCounts={availableDiscovery}
		refinements={refinementNames} {loading} compact onChange={changeDiscovery} />
	{#if discoveryError}
		<p class="text-sm text-slate-600 dark:text-slate-400">Task categories are unavailable.</p>
	{/if}
{/snippet}

{#snippet filterNotes()}
	{#if layered.hiddenByOrg > 0}
		<p class="text-xs text-slate-600 dark:text-slate-400" role="note">
			Hidden by your organization's model access:
			{[
				layered.hiddenByOrgList.creator ? `${layered.hiddenByOrgList.creator} by the creator list` : "",
				layered.hiddenByOrgList.host ? `${layered.hiddenByOrgList.host} by the hosting provider list` : "",
			].filter(Boolean).join(", ")}.
		</p>
	{/if}
	{#if layered.hiddenByProject > 0}
		<p class="text-xs text-slate-600 dark:text-slate-400" role="note">
			{layered.hiddenByProject} {layered.hiddenByProject === 1 ? "model is" : "models are"} hidden because {layered.hiddenByProject === 1 ? "it doesn't" : "they don't"} meet this project's compliance requirements.
		</p>
	{/if}
	{#if initialDiscovery && scenarioTasks && !loading}
		<p class="text-xs text-slate-600 dark:text-slate-400" role="note">
			{#if scenarioFilterOn}
				Showing models that fit this scenario.{#if outsideScenario > 0}{" "}{outsideScenario} more {outsideScenario === 1 ? "is" : "are"} hidden.{/if}
				<button type="button" class="ml-1 font-medium text-primary hover:underline" onclick={() => showScenarioFit(false)}>Show all</button>
			{:else}
				Showing models outside this scenario too.
				<button type="button" class="ml-1 font-medium text-primary hover:underline" onclick={() => showScenarioFit(true)}>Only models that fit</button>
			{/if}
		</p>
	{/if}
	{#if blockedShortlist.length > 0}
		<div class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="alert">
			{#each blockedShortlist as entry (entry.model._id)}
				<p>
					{entry.model.displayName}: {entry.reason}.
					<button type="button" class="ml-1 font-medium underline" onclick={() => onRemove(entry.model._id)}>Remove</button>
				</p>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet catalogBody()}
	<div class="space-y-3">
		{@render filterNotes()}
		{#if layout !== "workflow" || quickCompareCreation}
			<div>
				<label for="model-search" class="form-label text-xs">Search models</label>
				<input
					id="model-search"
					type="search"
					class="form-input text-sm"
					placeholder="Search by model name or creator…"
					bind:value={searchQuery}
					onkeydown={(event) => {
						if (event.key === "Enter") event.preventDefault();
					}}
				/>
			</div>
		{/if}
		{#if !quickCompareCreation}
			{@render discoveryFilters()}
		{/if}
		<MoreFilters chips={moreFilterChips} onReset={filtersActive ? clearFilters : undefined}>
			{#if quickCompareCreation}
				{@render discoveryFilters()}
			{/if}
			<div class={quickCompareCreation ? "grid gap-4 sm:grid-cols-2" : "sm:max-w-xs"}>
				<div>
					<label for="model-provider-filter" class="form-label text-xs">Model creator</label>
					<select id="model-provider-filter" class="form-select text-sm" bind:value={providerFilter}>
						<option value="">All creators</option>
						{#each matchingProviders as provider (provider)}
							<option value={provider}>{provider} ({providerCounts.get(provider)})</option>
						{/each}
						{#if providerFilter && !providerCounts.has(providerFilter)}
							<option value={providerFilter}>{providerFilter} (0)</option>
						{/if}
					</select>
				</div>
				{#if quickCompareCreation}
					<div>
						<label for="quick-compare-model-sort" class="form-label text-xs">Sort models</label>
						<select id="quick-compare-model-sort" class="form-select text-sm" bind:value={sortBy}>
							<option value="recommended">Recommended</option>
							<option value="context">Largest context</option>
							<option value="input-price">Lowest input price</option>
						</select>
					</div>
				{/if}
			</div>
			<section class="space-y-2" aria-label="Capabilities">
				<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Capabilities</h3>
				<CapabilityFilterTiers
					selected={capabilityFilters}
					counts={capabilityCounts}
					onToggle={toggleCapability}
					compact
				/>
			</section>
			{#if showRangeFilters}
				<div class="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-gray-700">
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
								The right end of each slider means no limit.
							</p>
						</div>
						<FilterSlider
							id="shortlist-filter-price-input-max"
							label="Maximum input price"
							min={0}
							max={REGISTRY_PRICE_INPUT_MAX}
							step={REGISTRY_PRICE_STEP}
							bind:value={maxPriceInput}
							formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_INPUT_MAX)}
						/>
						<FilterSlider
							id="shortlist-filter-price-output-max"
							label="Maximum output price"
							min={0}
							max={REGISTRY_PRICE_OUTPUT_MAX}
							step={REGISTRY_PRICE_STEP}
							bind:value={maxPriceOutput}
							formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_OUTPUT_MAX)}
						/>
					</div>
				</div>
			{/if}
		</MoreFilters>
		<div class="card flex flex-col min-h-0 overflow-hidden">
			<div
				class="shrink-0 border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
			>
				<div class="flex items-start justify-between gap-3">
					<div>
						<div role="status">
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
								{loading ? "Loading models…" : `${displayCatalogRows.length} matching model${displayCatalogRows.length === 1 ? "" : "s"}`}
							</h2>
						</div>
						{#if !quickCompareCreation}
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
								{selectionHint}
							</p>
						{/if}
					</div>
					{#if showRangeFilters && !quickCompareCreation}
						<div class="flex flex-wrap justify-end gap-1.5" role="group" aria-label="Sort models">
							<button
								type="button"
								class="badge cursor-pointer select-none {sortBy === 'recommended'
									? 'badge--info'
									: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
								aria-pressed={sortBy === "recommended"}
								onclick={() => (sortBy = "recommended")}
							>
								Recommended
							</button>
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

			<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain {quickCompareCreation ? 'max-h-[min(44vh,25rem)] lg:max-h-[min(60vh,36rem)]' : 'max-h-[min(60vh,36rem)]'}">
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
						{:else if hiddenForImages > 0}
							No models that read images are available. {hiddenForImages} {hiddenForImages === 1 ? "model is" : "models are"} hidden because {hiddenForImages === 1 ? "it can't" : "they can't"} read images.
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
										{#if imageModelIds.has(match.modelId)}
											<span class="rounded-full bg-sky-100 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
												Reads images
											</span>
										{/if}
									</div>
									<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
										{formatPrice(match.pricing)} · {formatContextWindow(match.contextWindow)} ctx
									</p>
								</div>
								{#if quickCompareCreation}
									<span aria-hidden="true" class="shrink-0 text-sm font-medium {selected ? 'text-primary' : 'text-slate-600 dark:text-slate-300'}">
										{selected ? "Added" : "Add"}
									</span>
								{/if}
							</button>
						{/each}
					</div>
					{#if hiddenForImages > 0}
						<p class="border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-gray-800 dark:text-slate-400" role="note">
							{hiddenForImages} {hiddenForImages === 1 ? "model is" : "models are"} hidden because {hiddenForImages === 1 ? "it can't" : "they can't"} read images.
						</p>
					{/if}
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
					Open a collection and add its models to this Quick Compare.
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
			{quickCompareCreation ? 'lg:max-h-[28rem]' : layout === 'workflow'
			? 'lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100vh-6rem)]'
			: 'lg:w-72 shrink-0 lg:max-h-[calc(100vh-8rem)]'}"
		aria-label="Selected models"
	>
		<div
			class="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-gray-700 px-4 py-3 bg-slate-50/80 dark:bg-gray-800/40"
		>
			<div>
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{quickCompareCreation ? "Selected models" : "Selected"}</h2>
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
						{quickCompareCreation ? "Add models to build your comparison." : "No models selected yet. Choose from the catalog or a collection."}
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

		{#if asideFooter && !quickCompareCreation}
			<div class="shrink-0 border-t border-slate-200 dark:border-gray-700 p-4 space-y-3 bg-white dark:bg-gray-900">
				{@render asideFooter()}
			</div>
		{/if}
	</aside>
{/snippet}

{#if quickCompareCreation}
	<div class="space-y-4">
		<MatchFlowNav steps={flowSteps} current={activeStep} label="Quick Compare steps"
			onselect={(id) => setStep(id === "models" ? "models" : "prompt")} />
		<div class:hidden={activeStep !== "prompt"}>
			{#if leading}
				{@render leading()}
			{/if}
		</div>
		<div class:hidden={activeStep !== "models"} class="space-y-4">
			<div class="flex flex-wrap items-start justify-between gap-2">
				<div class="min-w-0 flex-1">
					<h3 id="quick-compare-models-heading" tabindex="-1" class="text-lg font-semibold">Choose models</h3>
					{#if promptPreview.trim()}
						<p class="mt-1 truncate text-sm text-slate-600 dark:text-slate-400">{promptPreview}</p>
					{/if}
				</div>
				<button type="button" class="btn btn--ghost btn--sm shrink-0" onclick={() => setStep("prompt")}>Back to prompt</button>
			</div>
			<div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-6">
				<section aria-label="Find models" class="min-w-0 space-y-3">
					<div class="flex flex-wrap gap-2" role="group" aria-label="Model source">
						<button type="button" class="btn btn--sm {showCollections ? 'btn--ghost' : 'btn--secondary'}"
							aria-pressed={!showCollections} onclick={() => (showCollections = false)}>Model catalog</button>
						<button type="button" class="btn btn--sm {showCollections ? 'btn--secondary' : 'btn--ghost'}"
							aria-pressed={showCollections} onclick={() => (showCollections = true)}>Collections</button>
					</div>
					{#if showCollections}
						{@render collectionsBody()}
					{:else}
						{@render catalogBody()}
					{/if}
				</section>
				{@render selectionAside()}
			</div>
		</div>
		{#if asideFooter}
			<div class="sticky bottom-0 z-10 rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-4 dark:border-gray-700 dark:bg-gray-900">
				{@render asideFooter()}
			</div>
		{/if}
	</div>
{:else if layout === "workflow"}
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
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">In this run</h3>
					</div>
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
