<script lang="ts">
	import type { BenchmarkScenarioSummary } from "../../../find/types";
	import { benchmarkMetricLabel } from "./metric-labels";

	interface Props {
		scenario: BenchmarkScenarioSummary | null;
		models: Array<{ id: string; name: string }>;
		onRemoveModel?: (id: string) => void;
		datasetLabel?: string | null;
		/** The metrics this run will score, once chosen; until then the scenario's suggestions show. */
		scoredMetrics?: string[];
		/** Credits for the run as configured; null until a dataset is chosen. */
		estimate: number | null;
		/** Shown instead of the estimate while there is none. */
		estimateNote?: string;
		/** Credits left, when known. */
		balance?: number | null;
		/** Inside another box: no card of its own. */
		plain?: boolean;
		disabled?: boolean;
	}

	let {
		scenario,
		models,
		onRemoveModel,
		datasetLabel = null,
		scoredMetrics,
		estimate,
		estimateNote = "After you choose a dataset",
		balance = null,
		plain = false,
		disabled = false,
	}: Props = $props();
</script>

<aside class="space-y-5 {plain ? '' : 'card h-fit p-5 lg:sticky lg:top-4'}" aria-label="Benchmark summary">
	<section>
		<h2 class="eyebrow mb-1">Scenario</h2>
		{#if scenario}
			<p class="text-sm font-semibold text-ink">{scenario.title}</p>
			<p class="text-xs text-ink-subtle">{scenario.category}</p>
			{#if scenario.goldenDatasetRequirements}
				<p class="mt-2 text-sm text-ink-muted">{scenario.goldenDatasetRequirements}</p>
			{/if}
		{:else}
			<p class="text-sm text-ink-muted">No scenario yet.</p>
		{/if}
	</section>

	{#if scoredMetrics || scenario?.evalMetrics.length}
		<section>
			<h2 class="eyebrow mb-1">{scoredMetrics ? `Scored by (${scoredMetrics.length})` : "Suggested metrics"}</h2>
			{#if scoredMetrics?.length === 0}
				<p class="text-sm text-ink-subtle">No metric chosen yet.</p>
			{:else}
				<div class="flex flex-wrap gap-1.5">
					{#each scoredMetrics ?? scenario?.evalMetrics ?? [] as metric (metric)}
						<span class="badge badge--neutral">{benchmarkMetricLabel(metric)}</span>
					{/each}
				</div>
			{/if}
		</section>
	{/if}

	<section>
		<h2 class="eyebrow mb-1">
			Models ({models.length})
		</h2>
		{#if models.length === 0}
			<p class="text-sm text-ink-subtle">None yet.</p>
		{:else}
			<ul class="space-y-1">
				{#each models as model (model.id)}
					<li class="flex items-center justify-between gap-2 text-sm text-ink">
						<span class="min-w-0 truncate" title={model.name}>{model.name}</span>
						{#if onRemoveModel}
							<button
								type="button"
								class="shrink-0 text-ink-subtle hover:text-red-700 disabled:opacity-50 dark:hover:text-red-300"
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
		<h2 class="eyebrow mb-1">Dataset</h2>
		<p class="text-sm text-ink">{datasetLabel ?? "Not chosen yet"}</p>
	</section>

	<section class="border-t border-line pt-4">
		<h2 class="eyebrow mb-1">Estimate</h2>
		<p class="text-sm font-semibold text-ink">
			{estimate === null ? estimateNote : `~${estimate.toLocaleString()} credits`}
		</p>
		{#if balance !== null}
			<p class="text-sm {estimate !== null && estimate > balance ? 'text-danger' : 'text-ink-muted'}">You have {balance.toLocaleString()}.</p>
		{/if}
	</section>
</aside>
