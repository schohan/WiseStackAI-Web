<script lang="ts">
	import type { BenchmarkScenarioSummary } from "../../../find/types";

	interface Props {
		scenario: BenchmarkScenarioSummary | null;
		/** Where "Set one" goes when the workspace has no scenario. */
		settingsHref?: string;
		models: Array<{ id: string; name: string }>;
		onRemoveModel?: (id: string) => void;
		datasetLabel?: string | null;
		/** Credits for the run as configured; null until a dataset is chosen. */
		estimate: number | null;
		disabled?: boolean;
	}

	let {
		scenario,
		settingsHref,
		models,
		onRemoveModel,
		datasetLabel = null,
		estimate,
		disabled = false,
	}: Props = $props();
</script>

<aside class="card p-5 space-y-5 h-fit lg:sticky lg:top-4" aria-label="Benchmark summary">
	<section>
		<h2 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">Scenario</h2>
		{#if scenario}
			<p class="text-sm font-semibold text-slate-900 dark:text-white">{scenario.title}</p>
			<p class="text-xs text-slate-500 dark:text-slate-400">{scenario.category}</p>
			{#if scenario.goldenDatasetRequirements}
				<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">{scenario.goldenDatasetRequirements}</p>
			{/if}
			{#if scenario.evalMetrics.length}
				<div class="mt-2 flex flex-wrap gap-1.5">
					{#each scenario.evalMetrics as metric (metric)}
						<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">{metric}</span>
					{/each}
				</div>
			{/if}
		{:else}
			<p class="text-sm text-slate-600 dark:text-slate-300">
				No scenario.
				{#if settingsHref}<a class="text-primary hover:underline" href={settingsHref}>Set one</a>{/if}
			</p>
		{/if}
	</section>

	<section>
		<h2 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
			Models ({models.length})
		</h2>
		{#if models.length === 0}
			<p class="text-sm text-slate-500 dark:text-slate-400">None yet.</p>
		{:else}
			<ul class="space-y-1">
				{#each models as model (model.id)}
					<li class="flex items-center justify-between gap-2 text-sm text-slate-800 dark:text-slate-200">
						<span class="min-w-0 truncate" title={model.name}>{model.name}</span>
						{#if onRemoveModel}
							<button
								type="button"
								class="shrink-0 text-slate-400 hover:text-danger disabled:opacity-50"
								aria-label="Remove {model.name}"
								{disabled}
								onclick={() => onRemoveModel?.(model.id)}
							>×</button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section>
		<h2 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">Dataset</h2>
		<p class="text-sm text-slate-800 dark:text-slate-200">{datasetLabel ?? "Not chosen yet"}</p>
	</section>

	<section class="border-t border-slate-200 dark:border-gray-700 pt-4">
		<h2 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">Estimate</h2>
		<p class="text-sm font-semibold text-slate-900 dark:text-white">
			{estimate === null ? "After you choose a dataset" : `~${estimate.toLocaleString()} credits`}
		</p>
	</section>
</aside>
