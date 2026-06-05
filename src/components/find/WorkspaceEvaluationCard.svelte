<script lang="ts">
	import type { WorkspaceEvaluationViewModel } from "../../lib/find";

	interface Props {
		view: WorkspaceEvaluationViewModel;
		compact?: boolean;
		highlight?: boolean;
	}

	let { view, compact = false, highlight = false }: Props = $props();

	const pipelineItems = $derived([
		{ label: "Scenario", value: view.scenarioLabel },
		{ label: "Models", value: view.modelsLabel },
		{ label: "Dataset", value: view.datasetLabel },
		{ label: "Results", value: view.resultsLabel },
		{ label: "Report", value: view.reportLabel },
		{ label: "Drift", value: view.driftLabel },
	]);

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
		});
	}
</script>

<article
	class="rounded-xl border bg-white dark:bg-gray-900/40 transition-colors
		{highlight
		? 'border-brand-300 dark:border-brand-800 shadow-sm'
		: 'border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600'}"
>
	<div class="{compact ? 'p-4' : 'p-5'}">
		<div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
			<div class="min-w-0 flex-1">
				<div class="flex flex-wrap items-center gap-2">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white truncate">
						{view.evaluation.name}
					</h3>
					<span class="badge {view.statusClass} text-xs">{view.statusLabel}</span>
					{#if view.attentionLabel}
						<span class="badge badge--warning text-xs">{view.attentionLabel}</span>
					{/if}
				</div>

				{#if view.evaluation.description && !compact}
					<p class="mt-1.5 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
						{view.evaluation.description}
					</p>
				{/if}

				<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
					Updated {formatDate(view.updatedAt)}
					{#if view.evaluation.championSelection}
						<span class="text-slate-300 dark:text-gray-600" aria-hidden="true"> · </span>
						Champion: {view.evaluation.championSelection.tier}
					{/if}
				</p>
			</div>

			<a
				href={view.primaryActionHref}
				class="btn btn--primary btn--sm text-xs shrink-0 justify-center"
			>
				{view.primaryActionLabel}
			</a>
		</div>

		<div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
			{#each pipelineItems as item (item.label)}
				<div class="rounded-lg border border-slate-100 dark:border-gray-800 bg-slate-50/70 dark:bg-gray-950/30 px-3 py-2">
					<p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
						{item.label}
					</p>
					<p class="mt-1 text-xs font-medium text-slate-700 dark:text-slate-200 line-clamp-2">
						{item.value}
					</p>
				</div>
			{/each}
		</div>
	</div>
</article>
