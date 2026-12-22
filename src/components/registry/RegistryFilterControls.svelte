<script lang="ts">
	import type { RegistryFacetCounts } from "../../lib/features/model-registry/workflows/catalog/inference-registry.service";
	import CapabilityFilterTiers from "../shared/CapabilityFilterTiers.svelte";
	import FilterSlider from "./FilterSlider.svelte";
	import {
		REGISTRY_LEADERBOARD_SCORE_SLIDER_MAX,
		REGISTRY_LEADERBOARD_SCORE_STEP,
		REGISTRY_CONTEXT_MAX,
		REGISTRY_CONTEXT_STEP,
		REGISTRY_PRICE_INPUT_MAX,
		REGISTRY_PRICE_OUTPUT_MAX,
		REGISTRY_PRICE_STEP,
		defaultRegistryFilters,
		formatLeaderboardScoreFilterMin,
		formatContextFilterValue,
		formatPriceFilterMax,
		type RegistryFilters,
	} from "./registry-filter-config";

	interface Provider {
		name: string;
		slug: string;
	}

	const STATUS_OPTIONS: { value: string; label: string }[] = [
		{ value: "", label: "All statuses" },
		{ value: "active", label: "Active" },
		{ value: "preview", label: "Preview" },
		{ value: "deprecated", label: "Deprecated" },
		{ value: "inactive", label: "Inactive" },
	];

	let {
		providers = [],
		filters = $bindable<RegistryFilters>(defaultRegistryFilters()),
		onchange, facets, loading,
	}: {
		providers: Provider[];
		filters: RegistryFilters;
		onchange?: () => void;
		facets?: RegistryFacetCounts;
		loading: boolean;
	} = $props();

	function toggleCapability(cap: string) {
		if (filters.capabilities.includes(cap)) {
			filters.capabilities = filters.capabilities.filter((c) => c !== cap);
		} else {
			filters.capabilities = [...filters.capabilities, cap];
		}
		onchange?.();
	}

</script>

<div class="grid gap-3 sm:grid-cols-2">
	<!-- Provider -->
	<section class="space-y-2">
		<label for="filter-provider" class="form-label text-xs">Model creator</label>
		<select
			id="filter-provider"
			class="form-select text-sm"
			bind:value={filters.provider}
			onchange={() => onchange?.()}
		>
			<option value="">All creators{facets ? ` (${facets.allCreators})` : ""}</option>
			{#each providers as p (p.slug)}
				{@const count = facets && (facets.creators[p.slug.toLowerCase()] ?? 0)}
				{#if p.slug === filters.provider || count !== 0}
					<option value={p.slug}>
						{p.name}{count != null ? ` (${count})` : ""}
					</option>
				{/if}
			{/each}
		</select>
	</section>

	<section>
		<label for="filter-status" class="form-label text-xs">Status</label>
		<select id="filter-status" class="form-select text-sm" bind:value={filters.status} onchange={onchange}>
			{#each STATUS_OPTIONS as opt (opt.value)}
				{@const count = facets && (opt.value ? (facets.statuses[opt.value] ?? 0) : facets.allStatuses)}
				<option value={opt.value} disabled={Boolean(opt.value) && filters.status !== opt.value && (loading || count === 0)}>
					{opt.label}{count != null ? ` (${count})` : ""}
				</option>
			{/each}
		</select>
	</section>
</div>
<!-- Capabilities -->
<section class="space-y-2">
	<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Capabilities</h3>
	<CapabilityFilterTiers
		selected={filters.capabilities}
		onToggle={toggleCapability}
		counts={facets?.capabilities}
		compact
		{loading}
	/>
</section>

<div class="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-gray-700">
	<!-- Context -->
	<section class="space-y-3">
		<p class="text-sm font-semibold text-slate-900 dark:text-white">
			Context window
		</p>
		<FilterSlider
			id="filter-context-min"
			label="Minimum context tokens"
			min={0}
			max={REGISTRY_CONTEXT_MAX}
			step={REGISTRY_CONTEXT_STEP}
			bind:value={filters.minContextTokens}
			formatValue={formatContextFilterValue}
			{onchange}
		/>
	</section>

	<!-- Price -->
	<section class="space-y-3">
		<div>
			<p class="text-sm font-semibold text-slate-900 dark:text-white">
				Price per 1M tokens
			</p>
			<p class="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
				The right end of each slider means no limit.
			</p>
		</div>
		<FilterSlider
			id="filter-price-input-max"
			label="Maximum input price"
			min={0}
			max={REGISTRY_PRICE_INPUT_MAX}
			step={REGISTRY_PRICE_STEP}
			bind:value={filters.maxPriceInput}
			formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_INPUT_MAX)}
			{onchange}
		/>
		<FilterSlider
			id="filter-price-output-max"
			label="Maximum output price"
			min={0}
			max={REGISTRY_PRICE_OUTPUT_MAX}
			step={REGISTRY_PRICE_STEP}
			bind:value={filters.maxPriceOutput}
			formatValue={(n) => formatPriceFilterMax(n, REGISTRY_PRICE_OUTPUT_MAX)}
			{onchange}
		/>
	</section>
</div>
<div class="grid gap-5 border-t border-slate-200 pt-4 sm:grid-cols-2 xl:grid-cols-3 dark:border-gray-700">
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
	<section class="space-y-3">
		<p class="text-sm font-semibold text-slate-900 dark:text-white">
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
			label="Min uptime (30 min)"
			min={0}
			max={100}
			step={1}
			bind:value={filters.minUptimePercent}
			formatValue={(n) => (n <= 0 ? "Any" : `≥ ${n}%`)}
			{onchange}
		/>
	</section>

	<!-- Benchmarks -->
	<section class="space-y-3">
		<div>
			<p class="text-sm font-semibold text-slate-900 dark:text-white">
				Leaderboard scores
			</p>
			<p class="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
				Minimum score — only models with leaderboard score data
			</p>
		</div>
		<FilterSlider
			id="filter-mmlu-min"
			label="MMLU"
			min={0}
			max={REGISTRY_LEADERBOARD_SCORE_SLIDER_MAX}
			step={REGISTRY_LEADERBOARD_SCORE_STEP}
			bind:value={filters.minMmluPercent}
			formatValue={formatLeaderboardScoreFilterMin}
			{onchange}
		/>
		<FilterSlider
			id="filter-humaneval-min"
			label="HumanEval"
			min={0}
			max={REGISTRY_LEADERBOARD_SCORE_SLIDER_MAX}
			step={REGISTRY_LEADERBOARD_SCORE_STEP}
			bind:value={filters.minHumanEvalPercent}
			formatValue={formatLeaderboardScoreFilterMin}
			{onchange}
		/>
	</section>
</div>
