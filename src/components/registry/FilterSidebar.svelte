<script lang="ts">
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
		countActiveRegistryFilters,
		defaultRegistryFilters,
		formatBenchmarkFilterMin,
		formatContextFilterValue,
		formatPriceFilterMax,
		type RegistryFilters,
	} from "./registry-filter-config";

	interface Provider {
		_id: string;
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
		onchange,
		open = $bindable(false),
	}: {
		providers: Provider[];
		filters: RegistryFilters;
		onchange?: () => void;
		open: boolean;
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

	function clearAll() {
		Object.assign(filters, defaultRegistryFilters());
		onchange?.();
	}

	let activeCount = $derived(countActiveRegistryFilters(filters));
</script>

<!-- Mobile overlay -->
{#if open}
	<div
		class="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
		role="button"
		tabindex="-1"
		onclick={() => (open = false)}
		onkeydown={(e) => e.key === "Escape" && (open = false)}
	></div>
{/if}

<aside
	class="
		fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] bg-white dark:bg-gray-900
		border-r border-slate-200 dark:border-gray-800 overflow-y-auto
		transform transition-transform duration-200 ease-in-out
		lg:static lg:z-auto lg:translate-x-0 lg:border-r-0 lg:w-full lg:max-w-none
		{open ? 'translate-x-0' : '-translate-x-full'}
	"
>
	<div class="p-4 space-y-6">
		<!-- Header -->
		<div class="flex items-center justify-between gap-2">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
				Filters
				{#if activeCount > 0}
					<span class="ml-1.5 badge badge--info">{activeCount}</span>
				{/if}
			</h2>
			<div class="flex items-center gap-2">
				{#if activeCount > 0}
					<button
						type="button"
						class="text-xs text-brand-600 hover:text-brand-500 font-medium"
						onclick={clearAll}
					>
						Clear all
					</button>
				{/if}
				<button
					type="button"
					class="lg:hidden p-1 text-slate-400 hover:text-slate-600"
					onclick={() => (open = false)}
					aria-label="Close filters"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
		</div>

		<!-- Provider -->
		<section class="space-y-2">
			<label for="filter-provider" class="form-label">Provider</label>
			<select
				id="filter-provider"
				class="form-select"
				bind:value={filters.provider}
				onchange={() => onchange?.()}
			>
				<option value="">All providers</option>
				{#each providers as p}
					<option value={p.slug}>{p.name}</option>
				{/each}
			</select>
		</section>

		<!-- Status -->
		<section class="space-y-2">
			<p class="form-label mb-0">Status</p>
			<div class="flex flex-wrap gap-1.5">
				{#each STATUS_OPTIONS as opt}
					<button
						type="button"
						class="badge cursor-pointer select-none transition-colors {filters.status === opt.value ? 'badge--info' : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
						onclick={() => setStatus(opt.value)}
					>
						{opt.label}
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
	</div>
</aside>
