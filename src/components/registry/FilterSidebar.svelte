<script lang="ts">
	import type { RegistryFacetCounts } from "../../lib/features/model-registry/workflows/catalog/inference-registry.service";
	import FilterPanel from "../shared/FilterPanel.svelte";
	import CapabilityFilterTiers from "../shared/CapabilityFilterTiers.svelte";
	import FilterSlider from "./FilterSlider.svelte";
	import {
		REGISTRY_BENCHMARK_SLIDER_MAX,
		REGISTRY_BENCHMARK_STEP,
		REGISTRY_CONTEXT_MAX,
		REGISTRY_CONTEXT_STEP,
		REGISTRY_PRICE_INPUT_MAX,
		REGISTRY_PRICE_OUTPUT_MAX,
		REGISTRY_PRICE_STEP,
		defaultRegistryFilters,
		formatBenchmarkFilterMin,
		formatContextFilterValue,
		formatPriceFilterMax,
		type RegistryFilters,
	} from "./registry-filter-config";

	interface Provider {
		name: string;
		slug: string;
	}

	const STATUS_OPTIONS: { value: string; label: string }[] = [
		{ value: "", label: "All" },
		{ value: "active", label: "Active" },
		{ value: "preview", label: "Preview" },
		{ value: "deprecated", label: "Deprecated" },
		{ value: "inactive", label: "Inactive" },
	];

	let {
		providers = [],
		filters = $bindable<RegistryFilters>(defaultRegistryFilters()),
		onchange, facets, loading, activeCount, onClear, onClearRefinements,
	}: {
		providers: Provider[];
		filters: RegistryFilters;
		onchange?: () => void;
		facets?: RegistryFacetCounts;
		loading: boolean;
		activeCount: number;
		onClear: () => void;
		onClearRefinements?: () => void;
	} = $props();

	function toggleCapability(cap: string) {
		if (filters.capabilities.includes(cap)) {
			filters.capabilities = filters.capabilities.filter((c) => c !== cap);
		} else {
			filters.capabilities = [...filters.capabilities, cap];
		}
		onchange?.();
	}

	function setStatus(value: string) {
		filters.status = value;
		onchange?.();
	}

</script>

<FilterPanel {activeCount} {onClear}>
	{#if onClearRefinements}
		<button type="button" class="text-xs font-medium text-primary hover:underline" onclick={onClearRefinements}>Clear refinements</button>
	{/if}
	<!-- Provider -->
	<section class="space-y-2">
		<label for="filter-provider" class="form-label">Model creator</label>
		<select
			id="filter-provider"
			class="form-select"
			bind:value={filters.provider}
			onchange={() => onchange?.()}
		>
			<option value="">All creators{#if facets} ({facets.allCreators}){/if}</option>
			{#each providers as p}
				{@const count = facets && (facets.creators[p.slug.toLowerCase()] ?? 0)}
				<option value={p.slug} disabled={p.slug !== filters.provider && (loading || count === 0)}>
					{p.name}{#if count != null} ({count}){/if}
				</option>
			{/each}
		</select>
	</section>

	<!-- Status -->
	<section class="space-y-2">
		<p class="form-label mb-0">Status</p>
		<div class="flex flex-wrap gap-1.5">
			{#each STATUS_OPTIONS as opt}
				{@const count = facets && (opt.value ? (facets.statuses[opt.value] ?? 0) : facets.allStatuses)}
				<button
					type="button"
					class="badge cursor-pointer select-none transition-colors disabled:cursor-default disabled:opacity-50 {filters.status === opt.value ? 'badge--info' : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
					aria-pressed={filters.status === opt.value}
					disabled={Boolean(opt.value) && filters.status !== opt.value && (loading || count === 0)}
					onclick={() => setStatus(opt.value)}
				>
					{opt.label}{#if count != null} ({count}){/if}
				</button>
			{/each}
		</div>
	</section>

	<!-- Capabilities -->
	<section class="space-y-2">
		<p class="form-label mb-0">Capabilities</p>
		<CapabilityFilterTiers
			selected={filters.capabilities}
			onToggle={toggleCapability}
			counts={facets?.capabilities}
			{loading}
		/>
	</section>

	<!-- Context -->
	<section class="rounded-lg border border-slate-200 dark:border-gray-800 p-3 space-y-3 bg-slate-50/50 dark:bg-gray-900/40">
		<p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
			Context window
		</p>
		<FilterSlider
			id="filter-context-min"
			label="Minimum tokens"
			min={0}
			max={REGISTRY_CONTEXT_MAX}
			step={REGISTRY_CONTEXT_STEP}
			bind:value={filters.minContextTokens}
			formatValue={formatContextFilterValue}
			{onchange}
		/>
	</section>

	<!-- Price -->
	<section class="rounded-lg border border-slate-200 dark:border-gray-800 p-3 space-y-4 bg-slate-50/50 dark:bg-gray-900/40">
		<div>
			<p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
				Price per 1K tokens
			</p>
			<p class="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
				Drag left to set a maximum — right end means no limit
			</p>
		</div>
		<FilterSlider
			id="filter-price-input-max"
			label="Input"
			min={0}
			max={REGISTRY_PRICE_INPUT_MAX}
			step={REGISTRY_PRICE_STEP}
			bind:value={filters.maxPriceInput}
			formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_INPUT_MAX)}
			{onchange}
		/>
		<FilterSlider
			id="filter-price-output-max"
			label="Output"
			min={0}
			max={REGISTRY_PRICE_OUTPUT_MAX}
			step={REGISTRY_PRICE_STEP}
			bind:value={filters.maxPriceOutput}
			formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_OUTPUT_MAX)}
			{onchange}
		/>
	</section>

	<!-- Compliance -->
	<section class="space-y-2">
		<p class="form-label mb-0">Compliance</p>
		<div class="flex flex-wrap gap-3 text-sm">
			<label class="flex items-center gap-2 cursor-pointer">
				<input
					type="checkbox"
					class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
					bind:checked={filters.hipaa}
					onchange={() => onchange?.()}
				/>
				HIPAA
			</label>
			<label class="flex items-center gap-2 cursor-pointer">
				<input
					type="checkbox"
					class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
					bind:checked={filters.gdpr}
					onchange={() => onchange?.()}
				/>
				GDPR
			</label>
			<label class="flex items-center gap-2 cursor-pointer">
				<input
					type="checkbox"
					class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
					bind:checked={filters.soc2}
					onchange={() => onchange?.()}
				/>
				SOC 2
			</label>
		</div>
	</section>

	<!-- Hosting -->
	<section class="rounded-lg border border-slate-200 dark:border-gray-800 p-3 space-y-3 bg-slate-50/50 dark:bg-gray-900/40">
		<p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
			OpenRouter hosting
		</p>
		<label class="flex items-center gap-2 text-sm cursor-pointer">
			<input
				type="checkbox"
				class="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
				bind:checked={filters.multiHostOnly}
				onchange={() => onchange?.()}
			/>
			Multi-host only (2+ providers)
		</label>
		<FilterSlider
			id="filter-min-uptime"
			label="Min uptime (30d %)"
			min={0}
			max={100}
			step={1}
			bind:value={filters.minUptimePercent}
			formatValue={(n) => (n <= 0 ? "Any" : `≥ ${n}%`)}
			{onchange}
		/>
	</section>

	<!-- Benchmarks -->
	<section class="rounded-lg border border-slate-200 dark:border-gray-800 p-3 space-y-4 bg-slate-50/50 dark:bg-gray-900/40">
		<div>
			<p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
				Benchmarks
			</p>
			<p class="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
				Minimum score — only models with catalog benchmark data
			</p>
		</div>
		<FilterSlider
			id="filter-mmlu-min"
			label="MMLU"
			min={0}
			max={REGISTRY_BENCHMARK_SLIDER_MAX}
			step={REGISTRY_BENCHMARK_STEP}
			bind:value={filters.minMmluPercent}
			formatValue={formatBenchmarkFilterMin}
			{onchange}
		/>
		<FilterSlider
			id="filter-humaneval-min"
			label="HumanEval"
			min={0}
			max={REGISTRY_BENCHMARK_SLIDER_MAX}
			step={REGISTRY_BENCHMARK_STEP}
			bind:value={filters.minHumanEvalPercent}
			formatValue={formatBenchmarkFilterMin}
			{onchange}
		/>
	</section>
</FilterPanel>
