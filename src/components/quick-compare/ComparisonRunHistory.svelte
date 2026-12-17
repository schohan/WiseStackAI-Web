<script lang="ts">
	import type { QuickCompareRunView } from "../../lib/quick-compare-runs";

	/** Earlier runs of this comparison, newest first, each answer opening on demand. */
	interface Props {
		runs: QuickCompareRunView[];
		/** The current prompt; a run's prompt shows only when it differs. */
		currentPrompt: string;
	}

	let { runs, currentPrompt }: Props = $props();

	function formatRunWhen(iso?: string): string {
		if (!iso) return "";
		return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
	}
</script>

<section aria-labelledby="comparison-history-title">
	<h2 id="comparison-history-title" class="mb-3 text-base font-semibold">Earlier runs</h2>
	<ol class="space-y-3">
		{#each runs as run (run.id)}
			<li class="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-gray-700 dark:bg-gray-900">
				<header class="flex flex-wrap items-baseline justify-between gap-2">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">
						Run {run.number}
						<span class="font-normal text-slate-600 dark:text-slate-300">· {run.status}</span>
					</h3>
					{#if formatRunWhen(run.completedAt ?? run.createdAt)}
						<p class="text-xs text-slate-600 dark:text-slate-300">{formatRunWhen(run.completedAt ?? run.createdAt)}</p>
					{/if}
				</header>
				<p class="mt-1 text-xs text-slate-600 dark:text-slate-300">
					Models: {run.models.map((model) => model.displayName).join(", ") || "None recorded"}
				</p>
				{#if run.prompt.trim() !== currentPrompt.trim()}
					<p class="mt-2 line-clamp-3 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:bg-gray-800/60 dark:text-slate-200">{run.prompt}</p>
				{/if}
				{#if run.errorMessage}
					<p class="mt-2 text-sm text-amber-700 dark:text-amber-300">{run.errorMessage}</p>
				{/if}
				<div class="mt-3 space-y-2">
					{#each run.models as model (model.inferenceId)}
						{@const out = run.outputs.find((row) => row.inferenceId === model.inferenceId)}
						<details class="rounded-lg border border-slate-200 dark:border-gray-700">
							<summary class="cursor-pointer px-3 py-2 text-sm font-medium text-slate-900 dark:text-white">
								{model.displayName}
								<span class="font-normal text-slate-500 dark:text-slate-400">{model.inferenceId}</span>
							</summary>
							<div class="space-y-2 px-3 pb-3">
								{#if out?.error}
									<p class="text-sm text-red-600">{out.error}</p>
								{:else if out?.text}
									<p class="whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{out.text}</p>
								{:else}
									<p class="text-sm text-slate-600 dark:text-slate-300">No response recorded.</p>
								{/if}
							</div>
						</details>
					{/each}
				</div>
			</li>
		{/each}
	</ol>
</section>
