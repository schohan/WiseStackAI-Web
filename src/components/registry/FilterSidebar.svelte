<script lang="ts">
	import { REGISTRY_CAPABILITY_FILTER_OPTIONS } from "../../lib/modules/model-registry/registry-capabilities";

	interface Provider {
		_id: string;
		name: string;
		slug: string;
	}

	interface Filters {
		provider: string;
		capabilities: string[];
		minContextWindow: string;
		maxPriceInput: string;
		maxPriceOutput: string;
		hipaa: boolean;
		gdpr: boolean;
		soc2: boolean;
		mmlu: string;
		humanEval: string;
		status: string;
	}

	let {
		providers = [],
		filters = $bindable<Filters>(),
		onchange,
		open = $bindable(false),
	}: {
		providers: Provider[];
		filters: Filters;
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

	function clearAll() {
		filters.provider = "";
		filters.capabilities = [];
		filters.minContextWindow = "";
		filters.maxPriceInput = "";
		filters.maxPriceOutput = "";
		filters.hipaa = false;
		filters.gdpr = false;
		filters.soc2 = false;
		filters.mmlu = "";
		filters.humanEval = "";
		filters.status = "";
		onchange?.();
	}

	let activeCount = $derived(
		(filters.provider ? 1 : 0) +
		filters.capabilities.length +
		(filters.minContextWindow ? 1 : 0) +
		(filters.maxPriceInput ? 1 : 0) +
		(filters.maxPriceOutput ? 1 : 0) +
		(filters.hipaa ? 1 : 0) +
		(filters.gdpr ? 1 : 0) +
		(filters.soc2 ? 1 : 0) +
		(filters.mmlu ? 1 : 0) +
		(filters.humanEval ? 1 : 0) +
		(filters.status ? 1 : 0)
	);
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
	<div class="p-4 space-y-5">
		<!-- Header -->
		<div class="flex items-center justify-between">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white">
				Filters
				{#if activeCount > 0}
					<span class="ml-1.5 badge badge--info">{activeCount}</span>
				{/if}
			</h2>
			{#if activeCount > 0}
				<button class="text-xs text-brand-600 hover:text-brand-500 font-medium" onclick={clearAll}>
					Clear all
				</button>
			{/if}
			<button class="lg:hidden p-1 text-slate-400 hover:text-slate-600" onclick={() => (open = false)} aria-label="Close filters">
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>

		<!-- Provider -->
		<div class="form-group">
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
		</div>

		<!-- Capabilities -->
		<fieldset class="form-group">
			<legend class="form-label mb-2">Capabilities</legend>
			<div class="flex flex-wrap gap-2">
				{#each REGISTRY_CAPABILITY_FILTER_OPTIONS as cap}
					<button
						class="badge cursor-pointer select-none transition-colors {filters.capabilities.includes(cap) ? 'badge--info' : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
						onclick={() => toggleCapability(cap)}
					>
						{cap}
					</button>
				{/each}
			</div>
		</fieldset>

		<!-- Status -->
		<div class="form-group">
			<label for="filter-status" class="form-label">Status</label>
			<select
				id="filter-status"
				class="form-select"
				bind:value={filters.status}
				onchange={() => onchange?.()}
			>
				<option value="">All</option>
				<option value="active">Active</option>
				<option value="preview">Preview</option>
				<option value="deprecated">Deprecated</option>
				<option value="inactive">Inactive</option>
			</select>
		</div>

		<!-- Price range -->
		<fieldset class="form-group">
			<legend class="form-label mb-2">Max price (per 1K tokens)</legend>
			<div class="grid grid-cols-2 gap-2">
				<div>
					<label for="filter-price-in" class="text-xs text-slate-500 dark:text-slate-400">Input</label>
					<input
						id="filter-price-in"
						type="number"
						step="0.001"
						min="0"
						placeholder="$ max"
						class="form-input"
						bind:value={filters.maxPriceInput}
						onchange={() => onchange?.()}
					/>
				</div>
				<div>
					<label for="filter-price-out" class="text-xs text-slate-500 dark:text-slate-400">Output</label>
					<input
						id="filter-price-out"
						type="number"
						step="0.001"
						min="0"
						placeholder="$ max"
						class="form-input"
						bind:value={filters.maxPriceOutput}
						onchange={() => onchange?.()}
					/>
				</div>
			</div>
		</fieldset>

		<!-- Context window -->
		<div class="form-group">
			<label for="filter-context" class="form-label">Min context window</label>
			<input
				id="filter-context"
				type="number"
				step="1000"
				min="0"
				placeholder="e.g. 128000"
				class="form-input"
				bind:value={filters.minContextWindow}
				onchange={() => onchange?.()}
			/>
		</div>

		<!-- Compliance -->
		<fieldset class="form-group">
			<legend class="form-label mb-2">Compliance</legend>
			<div class="space-y-2">
				<label class="flex items-center gap-2 cursor-pointer">
					<input type="checkbox" class="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500" bind:checked={filters.hipaa} onchange={() => onchange?.()} />
					<span class="text-sm text-slate-700 dark:text-slate-300">HIPAA</span>
				</label>
				<label class="flex items-center gap-2 cursor-pointer">
					<input type="checkbox" class="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500" bind:checked={filters.gdpr} onchange={() => onchange?.()} />
					<span class="text-sm text-slate-700 dark:text-slate-300">GDPR</span>
				</label>
				<label class="flex items-center gap-2 cursor-pointer">
					<input type="checkbox" class="rounded border-slate-300 dark:border-gray-600 text-brand-600 focus:ring-brand-500" bind:checked={filters.soc2} onchange={() => onchange?.()} />
					<span class="text-sm text-slate-700 dark:text-slate-300">SOC 2</span>
				</label>
			</div>
		</fieldset>

		<!-- Benchmarks -->
		<fieldset class="form-group">
			<legend class="form-label mb-2">Benchmark thresholds</legend>
			<div class="space-y-2">
				<div>
					<label for="filter-mmlu" class="text-xs text-slate-500 dark:text-slate-400">MMLU (0-1)</label>
					<input
						id="filter-mmlu"
						type="number"
						step="0.01"
						min="0"
						max="1"
						placeholder="e.g. 0.85"
						class="form-input"
						bind:value={filters.mmlu}
						onchange={() => onchange?.()}
					/>
				</div>
				<div>
					<label for="filter-humaneval" class="text-xs text-slate-500 dark:text-slate-400">HumanEval (0-1)</label>
					<input
						id="filter-humaneval"
						type="number"
						step="0.01"
						min="0"
						max="1"
						placeholder="e.g. 0.80"
						class="form-input"
						bind:value={filters.humanEval}
						onchange={() => onchange?.()}
					/>
				</div>
			</div>
		</fieldset>
	</div>
</aside>
