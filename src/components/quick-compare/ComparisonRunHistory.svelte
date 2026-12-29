<script lang="ts">
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import { rankModelsFromJudgments } from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
	import { successfulRunModels, type QuickCompareRunView } from "../../lib/quick-compare-runs";

	/** Earlier runs of this comparison, newest first, each answer opening on demand. */
	interface Props {
		runs: QuickCompareRunView[];
		/** The current prompt; a run's prompt shows only when it differs. */
		currentPrompt: string;
	}

	let { runs, currentPrompt }: Props = $props();

	/** The run's ranking from reviewer votes; empty when it had none. */
	function ranking(run: QuickCompareRunView) {
		return rankModelsFromJudgments(successfulRunModels(run), run.judgments, "human").filter((row) => row.games > 0);
	}

	function formatRunWhen(iso?: string): string {
		if (!iso) return "";
		return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
	}
</script>

<section aria-labelledby="comparison-history-title">
	<h2 id="comparison-history-title" class="mb-3 text-base font-semibold">Earlier prompt runs</h2>
	<ol class="space-y-3">
		{#each runs as run (run.id)}
			{@const ranked = ranking(run)}
			<li class="rounded-card border border-line bg-surface p-4 shadow-card">
				<header class="flex flex-wrap items-baseline justify-between gap-2">
					<h3 class="text-sm font-semibold text-ink">
						Prompt run {run.number}
						<span class="font-normal text-ink-muted">· {run.status}</span>
					</h3>
					{#if formatRunWhen(run.completedAt ?? run.createdAt)}
						<p class="text-xs text-ink-muted">{formatRunWhen(run.completedAt ?? run.createdAt)}</p>
					{/if}
				</header>
				<p class="mt-1 text-xs text-ink-muted">
					Models: {run.models.map((model) => model.displayName).join(", ") || "None recorded"}
				</p>
				{#if run.prompt.trim() !== currentPrompt.trim()}
					<p class="mt-2 line-clamp-3 whitespace-pre-wrap rounded-lg bg-surface-muted px-3 py-2 text-sm text-ink-muted">{run.prompt}</p>
				{/if}
				{#if ranked.length > 0}
					<p class="mt-1 text-xs text-ink-muted">
						Ranking from votes: {ranked.map((row, index) => `${index + 1}. ${row.displayName} (${row.wins} of ${row.wins + row.losses + row.ties})`).join(" · ")}
					</p>
				{/if}
				{#if run.errorMessage}
					<p class="mt-2 text-sm text-amber-700 dark:text-amber-300">{run.errorMessage}</p>
				{/if}
				<div class="mt-3 space-y-2">
					{#each run.models as model (model.inferenceId)}
						{@const out = run.outputs.find((row) => row.inferenceId === model.inferenceId)}
						<details class="rounded-lg border border-line">
							<summary class="cursor-pointer px-3 py-2 text-sm font-medium text-ink">
								{model.displayName}
								<span class="font-normal text-ink-subtle">{model.inferenceId}</span>
							</summary>
							<div class="space-y-2 px-3 pb-3">
								{#if out?.error}
									<p class="text-sm text-red-600 dark:text-red-400">{out.error}</p>
								{:else if out?.text?.trim() || out?.assets?.length}
									{#if out.assets?.length}<GeneratedOutput assets={out.assets} />{/if}
									{#if out.text?.trim()}<p class="whitespace-pre-wrap text-sm text-ink">{out.text.trim()}</p>{/if}
								{:else}
									<p class="text-sm text-ink-muted">No response recorded.</p>
								{/if}
							</div>
						</details>
					{/each}
				</div>
			</li>
		{/each}
	</ol>
</section>
