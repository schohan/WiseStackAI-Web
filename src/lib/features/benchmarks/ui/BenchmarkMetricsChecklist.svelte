<script lang="ts">
	/** What each answer is scored on, in plain words, and which of it ranks the models. */
	import { metricUsesJudge } from "../workflows/runs/benchmark.schema";
	import { rankingMetrics } from "../workflows/runs/model-ranking";
	import type { GoldenDatasetCaseKind } from "../../golden-datasets/workflows/datasets/golden-dataset.schema";
	import { metricChoices } from "./dataset-scores";
	import { benchmarkMetricDescription, benchmarkMetricLabel } from "./metric-labels";

	interface Props {
		suggestedMetrics?: string[];
		selectedMetrics?: string[];
		/** Scores this dataset can't give, with the reason. */
		blocked?: Record<string, string>;
		disabled?: boolean;
		taskKinds?: GoldenDatasetCaseKind[];
		includeRetrieverMetrics?: boolean;
		onchange?: (metrics: string[]) => void;
	}

	let {
		suggestedMetrics = [],
		selectedMetrics = $bindable<string[]>([]),
		blocked = {},
		disabled = false,
		taskKinds = [],
		includeRetrieverMetrics = false,
		onchange,
	}: Props = $props();

	const uid = $props.id();
	const choices = $derived(metricChoices(suggestedMetrics, taskKinds, includeRetrieverMetrics));
	const suggested = $derived(choices.filter((metric) => suggestedMetrics.includes(metric)));
	const more = $derived(choices.filter((metric) => !suggestedMetrics.includes(metric)));
	const ranking = $derived(rankingMetrics(selectedMetrics));
	const names = (metrics: string[]) => new Intl.ListFormat("en").format(metrics.map(benchmarkMetricLabel));
	/** A score to add when none of the chosen ones can rank. */
	const ranker = $derived([...suggested, ...more].find((metric) => !blocked[metric] && rankingMetrics([metric]).length > 0));
	/** Opens by itself for a score chosen there, e.g. in a copied benchmark. */
	let moreOpen = $state(false);
	$effect(() => {
		if (more.some((metric) => selectedMetrics.includes(metric))) moreOpen = true;
	});

	function toggle(metric: string) {
		const next = selectedMetrics.includes(metric) ? selectedMetrics.filter((id) => id !== metric) : [...selectedMetrics, metric];
		selectedMetrics = next;
		onchange?.(next);
	}
</script>

{#snippet rows(metrics: string[])}
	<ul class="space-y-2.5">
		{#each metrics as metric (metric)}
			{@const reason = blocked[metric]}
			{@const chosen = selectedMetrics.includes(metric)}
			<li>
				<label class="flex items-start gap-3 text-sm {disabled || (reason && !chosen) ? 'cursor-not-allowed' : 'cursor-pointer'}">
					<!-- A blocked score that is already chosen can still be taken off. -->
					<input type="checkbox" class="mt-0.5 shrink-0" checked={chosen} disabled={disabled || (!!reason && !chosen)}
						aria-describedby="{uid}-{metric}" onchange={() => toggle(metric)} />
					<span class="min-w-0">
						<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
							<span class="font-medium {reason ? 'text-ink-muted' : 'text-ink'}">{benchmarkMetricLabel(metric)}</span>
							{#if metricUsesJudge(metric)}<span class="badge badge--neutral">Uses a judge</span>{/if}
						</span>
						<span id="{uid}-{metric}" class="block text-xs text-ink-muted">{reason ?? benchmarkMetricDescription(metric)}</span>
					</span>
				</label>
			</li>
		{/each}
	</ul>
{/snippet}

<fieldset id="run-scores" tabindex="-1" class="space-y-3 outline-none">
	<legend class="card-title">Scores</legend>
	<p class="text-xs text-ink-subtle">A judge adds half a credit per answer, however many of its scores you choose.</p>
	{#if suggested.length > 0}
		<p class="eyebrow">Suggested for this dataset</p>
		{@render rows(suggested)}
	{/if}
	{#if more.length > 0}
		<details bind:open={moreOpen}>
			<summary class="link cursor-pointer text-sm">More scores ({more.length})</summary>
			<div class="mt-3">{@render rows(more)}</div>
		</details>
	{/if}
	<div aria-live="polite">
		{#if selectedMetrics.length > 0 && ranking.length === 0}
			<p class="notice notice--warning">
				None of these can rank the models, so they would be ordered by cost alone.{ranker ? ` Add ${benchmarkMetricLabel(ranker)} to rank them on quality.` : ""}
			</p>
		{:else if ranking.length > 0}
			<p class="text-sm text-ink-muted">
				Models are ranked by {ranking.length > 1 ? `the average of ${names(ranking)}` : names(ranking)}. Ties go to the cheaper one.
			</p>
		{/if}
	</div>
</fieldset>
