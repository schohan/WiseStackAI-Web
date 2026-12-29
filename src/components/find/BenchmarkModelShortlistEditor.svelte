<script lang="ts">
	import { onMount, untrack, type Snippet } from "svelte";
	import { fetchPublishedDiscoveryCategories } from "../../lib/find/inference-model-selection";
	import { countDiscoveryMatches } from "../../lib/features/model-registry/workflows/catalog/discovery-facets";
	import { REGISTRY_CAPABILITY_FILTER_OPTIONS } from "../../lib/features/model-registry/workflows/catalog/registry-capabilities";
	import DiscoveryFilters from "../shared/DiscoveryFilters.svelte";
	import MoreFilters from "../shared/MoreFilters.svelte";
	import { matchesDiscoveryTasks, type DiscoveryCategory } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";
	import { formatModelPrice, MODEL_SORTS, sortModelRows, type ModelSort } from "../../lib/find/model-pricing";
	import { matchesModelSearch } from "../../lib/find/model-search";
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import ModelCollectionAccordion from "./ModelCollectionAccordion.svelte";
	import ModelPickRow from "./ModelPickRow.svelte";
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";
	import { COMFORTABLE_MODELS_MAX, pickSuggestedModels, type SuggestedModel } from "../../lib/find/suggested-models";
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
	import { filterModels } from "../../lib/find/model-filter";
	import { resolveScenarioDiscovery } from "../../lib/find/scenario-discovery";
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
		 * `workflow` shows the prompt or the models, whichever `step` says; the parent draws the steps.
		 * `split` stacks the catalog and collections, with selection on the side.
		 */
		layout?: "split" | "workflow";
		/** Prompt step, rendered when `layout` is `workflow`. */
		leading?: Snippet;
		/** Run actions, pinned under the selection list. */
		asideFooter?: Snippet;
		/** The new comparison screen: the selected models as a short list, and the catalog in a panel. */
		quickCompareCreation?: boolean;
		/** What the short list is for. A dataset test takes one model or more, and scores them for you. */
		purpose?: "compare" | "test";
		/** Inference ids, best rated first, to suggest models from. Null until loaded. */
		ranking?: readonly string[] | null;
		/** The models to start from, each time what is on offer changes. Empty when there is nothing to suggest. */
		onSuggest?: (models: SuggestedModel[]) => void;
		/** The model approved for this scenario now, by catalog id: suggested first, to compare the others with. */
		currentModelId?: string | null;
		/** Suggests only the models this allows, such as those under a cost limit. */
		canSuggest?: (model: RegistryModelForMatch) => boolean;
		/** What `canSuggest` leaves out, in words. */
		suggestLimit?: string | null;
		/** Selects the suggested models again. */
		onUseSuggested?: () => void;
		step?: "prompt" | "models";
		onStepChange?: (step: "prompt" | "models") => void;
		/** Shown on the models step so the prompt stays in view while choosing models. */
		promptPreview?: string;
		/** The cases or the Quick Compare have images: offer only models that read images. */
		requireImageInput?: boolean;
		/** The scenario's task (filter layer 3). It starts the task filter, and the person can show all. */
		initialDiscovery?: { categoryId: string; taskId?: string } | null;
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
		selectionHint = "Click a model to add or remove it.",
		layout = "split",
		leading,
		asideFooter,
		quickCompareCreation = false,
		purpose = "compare",
		ranking = null,
		onSuggest,
		currentModelId = null,
		canSuggest,
		suggestLimit = null,
		onUseSuggested,
		step = "prompt",
		onStepChange,
		promptPreview = "",
		requireImageInput = false,
		initialDiscovery = null,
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

	// Layer 1 is hard: models that fail it are never listed. Layer 2 (the scenario) is the task filter below.
	const layered = $derived(filterModels(pricedModels, {
		orgGap: (model) => modelAccessGap(accessFacts(model), orgAccess),
		discoveryCapabilitiesOf: (model) => model.discoveryCapabilities ?? [],
	}));
	/** Shortlisted models the org's lists rule out, and why. */
	const blockedShortlist = $derived(
		allModels.flatMap((model) => {
			if (!shortlistedIds.has(model._id)) return [];
			const orgReason = modelAccessGapLabel(accessFacts(model), orgAccess);
			return orgReason ? [{ model, reason: orgReason }] : [];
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
	/** The scenario's task, or the general one that covers it when no model on offer is tagged for it. */
	const scenarioDiscovery = $derived(resolveScenarioDiscovery(
		initialDiscovery,
		discoveryCategories,
		layered.allowed
			.filter((model) => !requireImageInput || imageModelIds.has(model._id))
			.map((model) => model.discoveryCapabilities ?? []),
	));
	/** The approved model, when it can run here. */
	const currentModel = $derived(layered.allowed.find((model) => model._id === currentModelId && (!requireImageInput || imageModelIds.has(model._id))) ?? null);
	/** What to start from, among the models this person, project, scenario and any files allow. Null until known. */
	const suggested = $derived.by(() => {
		if (!ranking || loading || !orgAccess || (discoveryCategories.length === 0 && !discoveryError)) return null;
		const tasks = scenarioDiscovery?.tasks ?? [];
		const picks = pickSuggestedModels(ranking, layered.allowed
			.filter((model) => (!requireImageInput || imageModelIds.has(model._id))
				&& (tasks.length === 0 || matchesDiscoveryTasks(tasks, model.discoveryCapabilities ?? []))
				&& (!canSuggest || canSuggest(model)))
			.map((model) => ({ modelId: model._id, inferenceId: model.identifier, creator: modelCreator(model), pricing: model.pricing })));
		return currentModel ? [{ modelId: currentModel._id, reason: "Approved for this scenario. Compare the others with it." }, ...picks.filter((pick) => pick.modelId !== currentModel._id)] : picks;
	});
	$effect(() => {
		const models = suggested;
		if (models) untrack(() => onSuggest?.(models));
	});
	const suggestedReasons = $derived(new Map((suggested ?? []).map((model) => [model.modelId, model.reason])));
	const imageReason = $derived(purpose === "test" ? "the dataset sends images" : "files are attached");
	const onlySuggested = $derived(suggestedReasons.size > 0 && shortlistedIds.size === suggestedReasons.size
		&& [...shortlistedIds].every((id) => suggestedReasons.has(id)));

	/** The scenario filter last applied, so a new scenario re-seeds the filter but a manual change sticks. */
	let appliedDiscovery = { key: "", categoryId: "", taskId: "" };

	// Start from the scenario's task once categories load, and again when the scenario changes, or when
	// the models on offer change which task fits and the person hasn't picked another. General (null) clears it.
	$effect(() => {
		if (discoveryCategories.length === 0) return;
		const next = {
			key: initialDiscovery ? `${initialDiscovery.categoryId}/${initialDiscovery.taskId ?? ""}` : "",
			categoryId: scenarioDiscovery?.categoryId ?? "",
			taskId: scenarioDiscovery?.taskId ?? "",
		};
		untrack(() => {
			const changedByHand = categoryId !== appliedDiscovery.categoryId || taskId !== appliedDiscovery.taskId;
			if (next.key === appliedDiscovery.key && changedByHand) return;
			appliedDiscovery = next;
			categoryId = next.categoryId;
			taskId = next.taskId;
		});
	});

	onMount(() => {
		const controller = new AbortController();
		void fetchPublishedDiscoveryCategories(controller.signal)
			.then((categories) => { discoveryCategories = categories; })
			.catch(() => { if (!controller.signal.aborted) discoveryError = true; });
		return () => controller.abort();
	});

	let searchQuery = $state("");
	let browseCatalog = $state(false);
	let showCollections = $state(false);
	/** The new comparison screen: the catalog panel. */
	let catalogOpen = $state(false);
	/** The selected models, opened above the list instead of far below it. */
	let showSelected = $state(false);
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
	let sortBy = $state<ModelSort>("context");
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
		return matchesModelSearch(searchQuery, [model.displayName, modelCreator(model), model.identifier]);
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
	const scenarioFilterOn = $derived(Boolean(scenarioDiscovery && categoryId === scenarioDiscovery.categoryId && taskId === scenarioDiscovery.taskId));
	const outsideScenario = $derived(scenarioDiscovery
		? filterModels(rangeModels, { discoveryCapabilitiesOf: discoveryCapabilities, scenarioTasks: scenarioDiscovery.tasks }).outsideScenario
		: 0);

	function showScenarioFit(on: boolean) {
		if (on && scenarioDiscovery) changeDiscovery(scenarioDiscovery.categoryId, scenarioDiscovery.taskId);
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
		return sortModelRows(rows, sortBy);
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

	const displayCatalogRows = $derived(catalogRows.filter((row) =>
		(!providerFilter || row.providerName === providerFilter)
			&& matchesModelSearch(searchQuery, [row.modelName, row.providerName, row.inferenceId]),
	));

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

	/** Suggested models first, in the order they were suggested, then the ones the person added. */
	const cardRows = $derived.by(() => {
		const order = [...suggestedReasons.keys()];
		const place = (id: string) => (suggestedReasons.has(id) ? order.indexOf(id) : order.length);
		return [...shortlistedRows].sort((a, b) => place(a.modelId) - place(b.modelId));
	});

	const matchModelIds = $derived(new Set(catalogRows.map((m) => m.modelId)));

	const matchingProviders = $derived(
		[...providerCounts.keys()].sort((a, b) => a.localeCompare(b)),
	);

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

	function formatContextWindow(tokens: number): string {
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(0)}K`;
		return tokens.toString();
	}

	function modelFacts(row: ProjectMatchResult): string {
		return [
			formatModelPrice(row.pricing),
			row.contextWindow > 0 ? `${formatContextWindow(row.contextWindow)} context` : null,
			imageModelIds.has(row.modelId) ? "Reads images" : null,
		].filter(Boolean).join(" · ");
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
		<p class="text-sm text-ink-muted">Task categories are unavailable.</p>
	{/if}
{/snippet}

{#snippet blockedNotes()}
	{#if blockedShortlist.length > 0}
		<div class="notice notice--warning px-3 py-2 text-xs" role="alert">
			{#each blockedShortlist as entry (entry.model._id)}
				<p>
					{entry.model.displayName}: {entry.reason}.
					<button type="button" class="ml-1 font-medium underline" onclick={() => onRemove(entry.model._id)}>Remove</button>
				</p>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet filterNotes()}
	{#if layered.hiddenByOrg > 0}
		<p class="text-xs text-ink-muted" role="note">
			Hidden by your organization's model access:
			{[
				layered.hiddenByOrgList.creator ? `${layered.hiddenByOrgList.creator} by the creator list` : "",
				layered.hiddenByOrgList.host ? `${layered.hiddenByOrgList.host} by the hosting provider list` : "",
			].filter(Boolean).join(", ")}.
		</p>
	{/if}
	{#if scenarioDiscovery && !loading}
		<p class="text-xs text-ink-muted" role="note">
			{#if !scenarioDiscovery.categoryId}
				No models are tagged "{scenarioDiscovery.untagged}", so this scenario doesn't narrow the list.
			{:else if scenarioFilterOn}
				{#if scenarioDiscovery.untagged}
					No models are tagged "{scenarioDiscovery.untagged}", so this shows the closest models instead.{:else}Showing models that fit this scenario.{/if}{#if outsideScenario > 0}{" "}{outsideScenario} more {outsideScenario === 1 ? "is" : "are"} hidden.{/if}
				<button type="button" class="ml-1 link" onclick={() => showScenarioFit(false)}>Show all</button>
			{:else}
				Showing models outside this scenario too.
				<button type="button" class="ml-1 link" onclick={() => showScenarioFit(true)}>Only models that fit</button>
			{/if}
		</p>
	{/if}
	{@render blockedNotes()}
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
			<div class="sm:max-w-xs">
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
			<section class="space-y-2" aria-label="Capabilities">
				<h3 class="text-sm font-semibold text-ink">Capabilities</h3>
				<CapabilityFilterTiers
					selected={capabilityFilters}
					counts={capabilityCounts}
					onToggle={toggleCapability}
					compact
				/>
			</section>
			{#if showRangeFilters}
				<div class="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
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
							<p class="text-sm font-medium text-ink-muted">
								Price per 1M tokens
							</p>
							<p class="text-[11px] text-ink-subtle mt-0.5">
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
				class="shrink-0 border-b border-line px-4 py-3 bg-surface-muted"
			>
				<div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
					<div>
						<div role="status">
							<h2 class="text-sm font-semibold text-ink">
								{loading ? "Loading models…" : `${displayCatalogRows.length} matching model${displayCatalogRows.length === 1 ? "" : "s"}`}
							</h2>
						</div>
						{#if !quickCompareCreation}
							<p class="mt-0.5 text-xs text-ink-subtle">
								{selectionHint}
							</p>
						{/if}
					</div>
					<div class="max-sm:hidden">
						<SegmentedControl size="sm" label="Sort models" options={MODEL_SORTS} value={sortBy} onChange={(sort) => (sortBy = sort)} />
					</div>
					<select class="form-select w-full text-sm sm:hidden" aria-label="Sort models" bind:value={sortBy}>
						{#each MODEL_SORTS as sort (sort.id)}
							<option value={sort.id}>{sort.label}</option>
						{/each}
					</select>
				</div>
			</div>

			<div class="flex-1 min-h-0 overflow-y-auto overscroll-contain max-h-[min(60vh,36rem)]">
				{#if loading}
					<div class="space-y-2 p-4">
						{#each Array(6) as _}
							<div class="h-12 bg-line/60 rounded-lg animate-pulse"></div>
						{/each}
					</div>
				{:else if displayCatalogRows.length === 0}
					<div class="p-8 text-center text-sm text-ink-subtle">
						{#if filtersActive}
							No models match your filters.
							{#if lastMatchingRefinement?.categoryId === categoryId && lastMatchingRefinement?.taskId === taskId}
								<button type="button" class="ml-2 text-xs link" onclick={restoreLastMatchingRefinement}>Restore last matching filters</button>
							{/if}
						{:else if hiddenForImages > 0}
							No models that read images are available. {hiddenForImages} {hiddenForImages === 1 ? "model is" : "models are"} hidden because {hiddenForImages === 1 ? "it can't" : "they can't"} read images.
						{:else}
							No models available.
						{/if}
					</div>
				{:else}
					<div class="divide-y divide-line">
						{#each displayCatalogRows as match (`${match.inferenceId ?? match.modelId}:${match.providerName}`)}
							<ModelPickRow
								name={match.modelName}
								creator={match.providerName}
								facts={modelFacts(match)}
								selected={shortlistedIds.has(match.modelId)}
								onToggle={() => toggleModel(match.modelId)}
							/>
						{/each}
					</div>
					{#if hiddenForImages > 0}
						<p class="border-t border-line px-4 py-2 text-xs text-ink-subtle" role="note">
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
				<p class="text-sm text-ink-muted">
					Open a collection and add its models to this comparison.
				</p>
				{#if collectionCount != null && collectionCount > 0}
					<a
						href={REGISTRY_ROUTES.collections()}
						class="shrink-0 text-xs link"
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

{#snippet selectedList()}
	<ul class="divide-y divide-line">
		{#each shortlistedRows as match (match.modelId)}
			<li class="flex items-start gap-2 px-3 py-2.5 group">
				<div class="flex-1 min-w-0">
					<p class="text-sm font-medium text-ink truncate">
						{match.modelName}
					</p>
					<p class="text-xs text-ink-subtle truncate">
						{match.providerName}
					</p>
				</div>
				<button
					type="button"
					class="shrink-0 p-1 rounded text-ink-subtle hover:bg-surface-muted hover:text-red-700 dark:hover:text-red-300"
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
{/snippet}

<!-- For the catalog panel, and under `lg`, where the side panel would sit below the whole list. -->
{#snippet selectionSummary(className = "")}
	{#if shortlistedRows.length > 0}
		<div class="card overflow-hidden {className}">
			<div class="flex items-center justify-between gap-2 px-4 py-2">
				<button
					type="button"
					class="link text-sm"
					aria-expanded={showSelected}
					onclick={() => (showSelected = !showSelected)}
				>
					{shortlistedRows.length} selected · {showSelected ? "Hide" : "Show"}
				</button>
				<button type="button" class="btn btn--ghost btn--sm" disabled={loading} onclick={() => onClear?.()}>Clear</button>
			</div>
			{#if showSelected}
				<div class="border-t border-line">{@render selectedList()}</div>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet selectionAside()}
	<aside
		class="w-full card flex-col min-h-0 overflow-hidden lg:sticky lg:top-4 {layout === 'workflow' ? 'flex' : 'hidden lg:flex'}
			{layout === 'workflow'
			? 'lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100vh-6rem)]'
			: 'lg:w-72 shrink-0 lg:max-h-[calc(100vh-8rem)]'}"
		aria-label="Selected models"
	>
		<div
			class="shrink-0 flex items-center justify-between gap-2 border-b border-line px-4 py-3 bg-surface-muted"
		>
			<div>
				<h2 class="text-sm font-semibold text-ink">Selected</h2>
				<p class="text-xs text-ink-subtle mt-0.5">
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
						<div class="h-10 bg-line/60 rounded animate-pulse"></div>
					{/each}
				</div>
			{:else if shortlistedRows.length === 0}
				<div class="p-6 text-center">
					<p class="text-xs text-ink-subtle">
						No models selected yet. Choose from the catalog or a collection.
					</p>
				</div>
			{:else}
				{@render selectedList()}
			{/if}
		</div>

		{#if asideFooter}
			<div class="shrink-0 border-t border-line p-4 space-y-3 bg-surface">
				{@render asideFooter()}
			</div>
		{/if}
	</aside>
{/snippet}

{#if quickCompareCreation}
	<!-- One screen: the prompt (leading), then the models to send it to. The catalog opens in a panel. -->
	<div class="space-y-6">
		{#if leading}
			{@render leading()}
		{/if}
		<section class="card" aria-labelledby="quick-compare-models-title">
			<div class="card-header flex flex-wrap items-start justify-between gap-3">
				<div class="min-w-0 flex-1 basis-56">
					<h3 id="quick-compare-models-title" class="card-title">Models</h3>
					<p class="mt-0.5 text-sm text-ink-muted">
						{#if onlySuggested}
							{requireImageInput ? `Suggested models that read images, since ${imageReason}.` : "Suggested to start with. Keep them, or pick your own."}{suggestLimit ? ` ${suggestLimit}` : ""}
						{:else}
							{requireImageInput ? `Only models that read images are offered, since ${imageReason}.` : purpose === "test" ? "Each one answers every case." : "Pick two or more to compare."}
							{#if suggestedReasons.size > 0}<button type="button" class="link" onclick={() => onUseSuggested?.()}>Use suggested models</button>{/if}
							{#if currentModel && !shortlistedIds.has(currentModel._id)}<button type="button" class="link" onclick={() => onAdd(currentModel._id)}>Add the current model, {currentModel.displayName}</button>{/if}
						{/if}
					</p>
				</div>
				<button id="quick-compare-change-models" type="button" class="btn btn--secondary btn--sm" aria-haspopup="dialog" onclick={() => (catalogOpen = true)}>Change models</button>
			</div>
			{#if blockedShortlist.length > 0}<div class="border-b border-line p-4">{@render blockedNotes()}</div>{/if}
			{#if cardRows.length > 0}
				<ul class="divide-y divide-line">
					{#each cardRows as match (match.modelId)}
						{@const reason = suggestedReasons.get(match.modelId)}
						<li class="flex items-center gap-3 px-[var(--card-inline-padding,1rem)] py-3">
							<div class="min-w-0 flex-1">
								<p class="flex flex-wrap items-center gap-2 text-sm font-medium wrap-anywhere text-ink">{match.modelName}{#if match.modelId === currentModel?._id}<span class="badge badge--info">Current model</span>{/if}</p>
								<p class="text-xs text-ink-subtle">{[match.providerName, formatModelPrice(match.pricing)].join(" · ")}</p>
								{#if reason}<p class="text-xs text-ink-muted">{reason}</p>{/if}
							</div>
							<button type="button" class="btn btn--ghost btn--sm shrink-0" aria-label="Remove {match.modelName}" onclick={() => onRemove(match.modelId)}>Remove</button>
						</li>
					{/each}
				</ul>
				{#if purpose === "compare" && cardRows.length > COMFORTABLE_MODELS_MAX}
					<p class="border-t border-line px-4 py-3 text-xs text-ink-muted" role="note">
						{cardRows.length} models is a lot to read and vote on. Three to five is usually enough; you can still run them all.
					</p>
				{/if}
			{:else if loading || (ranking === null && shortlistedIds.size === 0)}
				<div class="space-y-2 p-4" role="status" aria-label="Finding models to suggest">
					{#each Array(3) as _}<div class="h-12 animate-pulse rounded bg-line/60"></div>{/each}
				</div>
			{:else}
				<p class="px-4 py-6 text-center text-sm text-ink-muted">{canSuggest && suggested?.length === 0 ? "No rated model is under your cost limit. Raise it, or pick models yourself." : "No models selected yet."}</p>
			{/if}
		</section>
		{#if asideFooter}
			<div class="sticky bottom-0 z-10 rounded-card border border-line bg-surface p-3 shadow-sm sm:p-4">
				{@render asideFooter()}
			</div>
		{/if}
	</div>
	<GuideSlideOver open={catalogOpen} title="Change models" subtitle="Click a model to add or remove it." wide onclose={() => (catalogOpen = false)}>
		{@render selectionSummary()}
		<div class="segmented" role="group" aria-label="Model source">
			<button type="button" class="segmented-item"
				aria-pressed={!showCollections} onclick={() => (showCollections = false)}>Model catalog</button>
			<button type="button" class="segmented-item"
				aria-pressed={showCollections} onclick={() => (showCollections = true)}>Collections</button>
		</div>
		{#if showCollections}
			{@render collectionsBody()}
		{:else}
			{@render catalogBody()}
		{/if}
		<div class="drawer-footer flex items-center justify-between gap-3 space-y-0">
			<p class="text-sm text-ink" role="status">{shortlistedIds.size} {shortlistedIds.size === 1 ? "model" : "models"} selected</p>
			<button type="button" class="btn btn--primary btn--sm" onclick={() => (catalogOpen = false)}>Done</button>
		</div>
	</GuideSlideOver>
{:else if layout === "workflow"}
	<div class="space-y-4">
		<div
			class="grid grid-cols-1 items-start gap-4 {step === 'models'
				? ''
				: 'lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6'}"
		>
		<div class="min-w-0 lg:col-start-1 lg:row-start-1 space-y-4">
			<div class={step === "prompt" ? "space-y-4" : "hidden"}>
				{#if leading}
					{@render leading()}
				{/if}
				<div class="flex justify-end">
					<button type="button" class="btn btn--secondary text-sm" onclick={() => onStepChange?.("models")}>
						Choose models
					</button>
				</div>
			</div>

			<div class={step === "models" ? "space-y-4" : "hidden"}>
				{#if promptPreview.trim()}
					<p class="flex items-baseline gap-2 text-sm text-ink-subtle">
						<span class="min-w-0 truncate">{promptPreview}</span>
						<button
							type="button"
							class="shrink-0 link"
							onclick={() => onStepChange?.("prompt")}
						>
							Edit
						</button>
					</p>
				{/if}

				<section aria-label="Models in this run">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h3 class="text-sm font-semibold text-ink">In this run</h3>
					</div>
					{#if shortlistedRows.length === 0}
						<p class="mt-2 text-sm text-ink-subtle">
							None yet. Search below to add a model.
						</p>
					{:else}
						<ul
							class="mt-2 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface"
						>
							{#each shortlistedRows as match (match.modelId)}
								<li class="flex items-center justify-between gap-3 px-4 py-3">
									<div class="min-w-0">
										<p class="truncate text-sm font-medium text-ink">
											{match.modelName}
										</p>
										<p class="truncate text-xs text-ink-subtle">
											{match.providerName}
										</p>
									</div>
									<button
										type="button"
										class="shrink-0 text-xs font-medium text-ink-subtle hover:text-red-700 dark:hover:text-red-300"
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
						placeholder={browseCatalog ? "Search the catalog below" : "Search to add a model"}
						class="form-input w-full"
					/>
					{#if searchQuery.trim() && !browseCatalog}
						<ul
							class="mt-2 max-h-64 divide-y divide-line overflow-y-auto rounded-card border border-line bg-surface"
						>
							{#each displayCatalogRows.slice(0, 8) as match (`${match.inferenceId ?? match.modelId}:${match.providerName}`)}
								<li>
									<ModelPickRow
										name={match.modelName}
										creator={match.providerName}
										facts={modelFacts(match)}
										selected={shortlistedIds.has(match.modelId)}
										onToggle={() => toggleModel(match.modelId)}
									/>
								</li>
							{:else}
								<li class="px-4 py-3 text-sm text-ink-subtle">No models match that search.</li>
							{/each}
							{#if displayCatalogRows.length > 8}
								<li class="px-4 py-2 text-xs text-ink-subtle">
									{displayCatalogRows.length - 8} more. Keep typing, or browse the catalog.
								</li>
							{/if}
						</ul>
					{/if}
				</div>

				<div class="flex flex-wrap gap-4 text-sm">
					<button
						type="button"
						class="link"
						aria-expanded={browseCatalog}
						onclick={() => (browseCatalog = !browseCatalog)}
					>
						{browseCatalog ? "Hide catalog" : "Browse all models"}
					</button>
					<button
						type="button"
						class="link"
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

		{#if step !== "models"}
			{@render selectionAside()}
		{/if}
		</div>
	</div>
{:else}
	<div class="flex flex-col lg:flex-row gap-4 lg:gap-6 items-start">
		<div class="flex-1 min-w-0 space-y-4 w-full">
			{@render selectionSummary("lg:hidden")}
			{@render catalogBody()}
			{@render collectionsBody()}
		</div>
		{@render selectionAside()}
	</div>
{/if}
