<script lang="ts">
	import type { BenchmarkScenarioSummary } from "../../lib/find/types";
	import { filterScenarios } from "../../lib/find/scenario-api";

	interface Props {
		scenarios: BenchmarkScenarioSummary[];
		/** Selected scenario id; "" means the Blank card. */
		selectedId: string;
		onselect: (scenario: BenchmarkScenarioSummary | null) => void;
		loading?: boolean;
		disabled?: boolean;
		/** Show a first "Blank" card that clears the selection. */
		allowBlank?: boolean;
		/** `stacked` puts the preview under the cards, for narrow columns such as a form. */
		layout?: "side" | "stacked";
	}

	let {
		scenarios,
		selectedId,
		onselect,
		loading = false,
		disabled = false,
		allowBlank = true,
		layout = "side",
	}: Props = $props();

	let query = $state("");
	let category = $state("");
	const categories = $derived([...new Set(scenarios.map((s) => s.category))].sort());
	const visible = $derived(
		filterScenarios(scenarios, query).filter((s) => !category || s.category === category),
	);
	const filtering = $derived(Boolean(query.trim() || category));
	const selected = $derived(scenarios.find((s) => s.id === selectedId) ?? null);

	function cardClass(active: boolean): string {
		return `card px-3 py-2.5 text-left transition-all disabled:opacity-60 ${
			active ? "ring-2 ring-primary bg-primary/5" : "hover:shadow-sm"
		}`;
	}
</script>

<div class="grid gap-4 {layout === 'side' ? 'lg:grid-cols-[minmax(0,1fr)_18rem]' : ''}">
	<div class="space-y-3 min-w-0">
		<div class="flex flex-wrap gap-2">
			<input
				class="form-input flex-1 min-w-[12rem]"
				type="search"
				placeholder="Search scenarios"
				aria-label="Search scenarios"
				bind:value={query}
				{disabled}
			/>
			<select class="form-select w-auto" aria-label="Scenario category" bind:value={category} {disabled}>
				<option value="">All categories</option>
				{#each categories as option (option)}
					<option value={option}>{option}</option>
				{/each}
			</select>
		</div>
		{#if loading}
			<div class="card p-6 text-sm text-slate-500 dark:text-slate-400">Loading scenarios…</div>
		{:else}
			<div
				class="grid gap-2 sm:grid-cols-2 {layout === 'side' ? 'xl:grid-cols-3' : 'lg:grid-cols-3'} max-h-[24rem] overflow-y-auto p-0.5"
				role="listbox"
				aria-label="Scenarios"
			>
				{#if allowBlank && !filtering}
					<button
						type="button"
						role="option"
						aria-selected={selectedId === ""}
						class={cardClass(selectedId === "")}
						onclick={() => onselect(null)}
						{disabled}
					>
						<p class="text-sm font-semibold text-slate-900 dark:text-white">Blank</p>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
							Start empty. You can set a scenario later.
						</p>
					</button>
				{/if}
				{#each visible as scenario (scenario.id)}
					<button
						type="button"
						role="option"
						aria-selected={selectedId === scenario.id}
						class={cardClass(selectedId === scenario.id)}
						onclick={() => onselect(scenario)}
						{disabled}
					>
						<p class="text-sm font-semibold leading-snug text-slate-900 dark:text-white">{scenario.title}</p>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
							{scenario.category}{scenario.runsSupported === false ? " · Shortlist only" : ""}
						</p>
						<p class="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{scenario.description}</p>
					</button>
				{:else}
					<p class="text-sm text-slate-500 dark:text-slate-400 sm:col-span-full">No scenarios match.</p>
				{/each}
			</div>
		{/if}
	</div>

	<aside class="card p-4 h-fit" aria-live="polite">
		<h3 class="text-sm font-semibold text-slate-900 dark:text-white mb-2">
			{selected ? selected.title : "Scenario preview"}
		</h3>
		{#if selected}
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">{selected.description}</p>
			{#if selected.runsSupported === false}
				<p class="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
					Benchmark runs can't call these models yet. The workspace can still shortlist and compare them.
				</p>
			{/if}
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
				What a good dataset looks like
			</p>
			<p class="text-sm text-slate-700 dark:text-slate-300 mb-3">
				{selected.goldenDatasetRequirements ?? "Input and expected output samples."}
			</p>
			{#if selected.evalMetrics.length > 0}
				<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
					Suggested metrics
				</p>
				<div class="flex flex-wrap gap-1.5">
					{#each selected.evalMetrics as metric (metric)}
						<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">{metric}</span>
					{/each}
				</div>
			{/if}
		{:else}
			<p class="text-sm text-slate-500 dark:text-slate-400">
				No scenario. Benchmarks here pick metrics from the dataset you attach.
			</p>
		{/if}
	</aside>
</div>
