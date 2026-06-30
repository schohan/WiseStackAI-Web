<script lang="ts">
	import WorkspaceEvaluationCard from "./WorkspaceEvaluationCard.svelte";
	import {
		FIND_ROUTES,
		sortWorkspaceEvaluationViewModels,
		startEvaluationHref,
		toRunViewModel,
		toWorkspaceEvaluationViewModel,
	} from "../../lib/find";
	import type { WorkspaceEvaluation } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		evaluations: WorkspaceEvaluation[];
		canRun?: boolean;
		compact?: boolean;
		showHeader?: boolean;
	}

	let {
		orgId,
		workspaceId,
		evaluations,
		canRun = true,
		compact = false,
		showHeader = true,
	}: Props = $props();

	let expandedIds = $state<Set<string>>(new Set());

	const views = $derived(
		sortWorkspaceEvaluationViewModels(
			evaluations.map((evaluation) =>
				toWorkspaceEvaluationViewModel(workspaceId, evaluation),
			),
		),
	);

	function toggleExpanded(id: string) {
		const next = new Set(expandedIds);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		expandedIds = next;
	}

	function runViewModels(definitionId: string, evaluation: WorkspaceEvaluation) {
		const runs = evaluation.runs ?? [];
		return runs.map((run, index) =>
			toRunViewModel(workspaceId, definitionId, run, runs.length - index),
		);
	}
</script>

{#if showHeader}
	<div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-4">
		<div>
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Evaluations</h2>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
				{views.length === 0
					? "Create your first evaluation to compare models on a golden dataset."
					: `${views.length} evaluation${views.length === 1 ? "" : "s"} with run history and re-run controls.`}
			</p>
		</div>
		{#if canRun}
			<a href={startEvaluationHref(workspaceId)} class="btn btn--primary text-sm shrink-0">
				New evaluation
			</a>
		{/if}
	</div>
{/if}

{#if views.length === 0}
	<div
		class="rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-10 text-center"
	>
		<svg
			class="mx-auto w-10 h-10 text-slate-300 dark:text-gray-600 mb-3"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
			/>
		</svg>
		<p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
			Shortlist models, attach a dataset, and submit jobs you can track and re-run from here.
		</p>
	</div>
{:else}
	<div class="space-y-3">
		{#each views as view (view.evaluation._id)}
			<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 overflow-hidden">
				<WorkspaceEvaluationCard {view} {compact} />

				{#if view.runCount > 0}
					<div class="border-t border-slate-100 dark:border-gray-800 px-4 pb-4 sm:px-5">
						<button
							type="button"
							class="mt-3 flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-primary"
							onclick={() => toggleExpanded(view.evaluation._id)}
						>
							<span>
								{view.runCount} run{view.runCount === 1 ? "" : "s"}
								{#if view.activeRunCount > 0}
									<span class="text-primary"> · {view.activeRunCount} active</span>
								{/if}
							</span>
							<svg
								class="h-4 w-4 shrink-0 transition-transform {expandedIds.has(view.evaluation._id)
									? 'rotate-180'
									: ''}"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								viewBox="0 0 24 24"
								aria-hidden="true"
							>
								<path stroke-linecap="round" stroke-linejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
							</svg>
						</button>

						{#if expandedIds.has(view.evaluation._id)}
							<ul class="mt-3 space-y-2">
								{#each runViewModels(view.evaluation._id, view.evaluation) as runView (runView.run._id)}
									<li
										class="flex flex-col gap-2 rounded-lg border border-slate-100 dark:border-gray-800 bg-slate-50/70 dark:bg-gray-950/30 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
									>
										<div class="min-w-0">
											<div class="flex flex-wrap items-center gap-2">
												<span class="text-xs font-semibold text-slate-900 dark:text-white">
													Run #{runView.runNumber}
												</span>
												<span class="badge {runView.statusClass} text-[10px]">
													{runView.statusLabel}
												</span>
												<span class="text-[11px] text-slate-500 dark:text-slate-400">
													{runView.triggerLabel}
												</span>
											</div>
											<p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
												{runView.resultsLabel}
												<span aria-hidden="true"> · </span>
												{runView.dateLabel}
											</p>
											{#if runView.run.status === "running" && runView.run.progress}
												<div class="mt-2 h-1.5 max-w-xs rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden">
													<div
														class="h-full bg-primary transition-all"
														style="width: {Math.min(
															100,
															Math.round(
																(runView.run.progress.completed /
																	Math.max(runView.run.progress.total, 1)) *
																	100,
															),
														)}%"
													></div>
												</div>
											{/if}
										</div>
										<div class="flex shrink-0 gap-2">
											<a
												href={runView.primaryActionHref}
												class="btn btn--secondary btn--sm text-xs"
											>
												{runView.primaryActionLabel}
											</a>
										</div>
									</li>
								{/each}
							</ul>
						{/if}
					</div>
				{/if}

				<div class="border-t border-slate-100 dark:border-gray-800 px-4 py-3 sm:px-5 flex flex-wrap gap-2">
					<a
						href={FIND_ROUTES.workspaceEvaluationDetail(workspaceId, view.evaluation._id)}
						class="btn btn--secondary btn--sm text-xs"
					>
						Manage
					</a>
					{#if view.secondaryActionLabel && canRun}
						<a
							href={FIND_ROUTES.workspaceEvaluationDetail(workspaceId, view.evaluation._id)}
							class="btn btn--primary btn--sm text-xs"
						>
							{view.secondaryActionLabel}
						</a>
					{/if}
				</div>
			</div>
		{/each}
	</div>
{/if}
