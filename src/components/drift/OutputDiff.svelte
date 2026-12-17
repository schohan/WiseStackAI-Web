<script lang="ts">
	/** A baseline answer and a re-run answer side by side, with removed and added words marked. */
	import { wordDiff } from "../../lib/word-diff";

	interface Props {
		baseline: string;
		latest: string;
		baselineLabel?: string;
		latestLabel?: string;
	}

	let { baseline, latest, baselineLabel = "Baseline answer", latestLabel = "Latest answer" }: Props = $props();

	const parts = $derived(wordDiff(baseline, latest));
</script>

<div class="grid gap-3 md:grid-cols-2">
	<section class="min-w-0 rounded-lg border border-slate-200 p-3 dark:border-gray-700" aria-label={baselineLabel}>
		<h4 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{baselineLabel}</h4>
		<p class="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap wrap-anywhere text-sm">
			{#if parts}
				{#each parts as part, index (index)}
					{#if part.kind === "removed"}<del class="rounded bg-red-100 text-red-900 decoration-red-500 dark:bg-red-950/60 dark:text-red-200">{part.text}</del>{:else if part.kind === "same"}{part.text}{/if}
				{/each}
			{:else}
				{baseline}
			{/if}
		</p>
	</section>
	<section class="min-w-0 rounded-lg border border-slate-200 p-3 dark:border-gray-700" aria-label={latestLabel}>
		<h4 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{latestLabel}</h4>
		<p class="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap wrap-anywhere text-sm">
			{#if parts}
				{#each parts as part, index (index)}
					{#if part.kind === "added"}<ins class="rounded bg-emerald-100 text-emerald-900 no-underline dark:bg-emerald-950/60 dark:text-emerald-200">{part.text}</ins>{:else if part.kind === "same"}{part.text}{/if}
				{/each}
			{:else}
				{latest}
			{/if}
		</p>
	</section>
</div>
{#if parts}
	<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
		<span class="rounded bg-red-100 px-1 text-red-900 dark:bg-red-950/60 dark:text-red-200">Removed</span>
		<span class="ml-1 rounded bg-emerald-100 px-1 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">Added</span>
		words, compared with the baseline.
	</p>
{/if}
