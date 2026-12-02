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
	const visible = $derived(filterScenarios(scenarios, query));
	const selected = $derived(scenarios.find((s) => s.id === selectedId) ?? null);

	function cardClass(active: boolean): string {
		return `card p-4 text-left transition-all disabled:opacity-60 ${
			active ? "ring-2 ring-primary bg-primary/5" : "hover:shadow-sm"
		}`;
	}
</script>

<div class="grid gap-4 {layout === 'side' ? 'lg:grid-cols-[minmax(0,1fr)_18rem]' : ''}">
	<div class="space-y-3 min-w-0">
		<input
			class="form-input"
			type="search"
			placeholder="Search scenarios"
			aria-label="Search scenarios"
			bind:value={query}
			{disabled}
		/>
		{#if loading}
			<div class="card p-6 text-sm text-slate-500 dark:text-slate-400">Loading scenarios…</div>
		{:else}
			<div class="grid gap-3 sm:grid-cols-2 max-h-[28rem] overflow-y-auto pr-1" role="listbox" aria-label="Scenarios">
				{#if allowBlank && !query.trim()}
					<button
						type="button"
						role="option"
						aria-selected={selectedId === ""}
						class={cardClass(selectedId === "")}
						onclick={() => onselect(null)}
						{disabled}
					>
						<p class="text-sm font-semibold text-slate-900 dark:text-white">Blank</p>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">No scenario</p>
						<p class="text-sm text-slate-600 dark:text-slate-400 mt-2">
							Start empty and pick metrics from your dataset. You can set a scenario later.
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
						<p class="text-sm font-semibold text-slate-900 dark:text-white">{scenario.title}</p>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{scenario.category}</p>
						<p class="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-2">{scenario.description}</p>
					</button>
				{:else}
					<p class="text-sm text-slate-500 dark:text-slate-400 sm:col-span-2">No scenarios match "{query}".</p>
				{/each}
			</div>
		{/if}
	</div>

	<aside class="card p-5 h-fit" aria-live="polite">
		<h3 class="text-sm font-semibold text-slate-900 dark:text-white mb-2">Scenario preview</h3>
		{#if selected}
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">{selected.description}</p>
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
				What a good dataset looks like
			</p>
			<p class="text-sm text-slate-700 dark:text-slate-300 mb-4">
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
