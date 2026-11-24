<script lang="ts">
	import WorkspaceWorkCard from "./WorkspaceWorkCard.svelte";
	import WorkspaceWorkOutcome from "./WorkspaceWorkOutcome.svelte";
	import {
		FIND_ROUTES,
		sortWorkspaceEvaluationViewModels,
		toRunViewModel,
		toWorkspaceEvaluationViewModel,
	} from "../../lib/find";
	import {
		deleteEvaluationDefinition,
		discardEvaluationDraft,
		setEvaluationArchived,
	} from "../../lib/find/evaluation-api";
	import type { WorkspaceEvaluation } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		evaluations: WorkspaceEvaluation[];
		canRun?: boolean;
		view?: "active" | "archived";
		onChanged?: () => void;
	}

	let {
		orgId,
		workspaceId,
		evaluations,
		canRun = true,
		view = "active",
		onChanged,
	}: Props = $props();

	let expandedIds = $state<Set<string>>(new Set());
	let openMenuId = $state<string | null>(null);
	let actingId = $state<string | null>(null);
	let actionError = $state<string | null>(null);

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

	function toggleMenu(id: string) {
		openMenuId = openMenuId === id ? null : id;
	}

	function closeMenuFromWindow(event: MouseEvent) {
		const target = event.target;
		if (target instanceof Element && target.closest("[data-eval-menu]")) return;
		openMenuId = null;
	}

	function closeMenuOnEscape(event: KeyboardEvent) {
		if (event.key === "Escape") openMenuId = null;
	}

	function runViewModels(definitionId: string, evaluation: WorkspaceEvaluation) {
		const runs = evaluation.runs ?? [];
		return runs.map((run, index) =>
			toRunViewModel(workspaceId, definitionId, run, runs.length - index),
		);
	}

	async function archiveEvaluation(evaluation: WorkspaceEvaluation) {
		if (!canRun || actingId) return;
		actingId = evaluation._id;
		actionError = null;
		openMenuId = null;
		try {
			await setEvaluationArchived(orgId, evaluation._id, view !== "archived");
			onChanged?.();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not update this evaluation";
		} finally {
			actingId = null;
		}
	}

	async function removeEvaluation(evaluation: WorkspaceEvaluation) {
		if (!canRun || actingId) return;
		const isDraft = evaluation.status === "draft";
		const activeRun = (evaluation.runs ?? []).some(
			(run) => run.status === "queued" || run.status === "running",
		);
		const message = isDraft
			? `Discard “${evaluation.name}”? This draft has not been run and will be permanently removed.`
			: activeRun
				? `Delete “${evaluation.name}”? In-progress runs will be cancelled, and the evaluation will be permanently removed.`
				: `Delete “${evaluation.name}”? This permanently removes the evaluation and its runs.`;
		if (!confirm(message)) return;
		actingId = evaluation._id;
		actionError = null;
		openMenuId = null;
		try {
			if (isDraft) await discardEvaluationDraft(orgId, evaluation._id);
			else await deleteEvaluationDefinition(orgId, evaluation._id);
			onChanged?.();
		} catch (err) {
			actionError =
				err instanceof Error
					? err.message
					: isDraft
						? "Could not discard this evaluation"
						: "Could not delete this evaluation";
		} finally {
			actingId = null;
		}
	}

</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

{#if actionError}
	<div role="alert" class="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
		{actionError}
	</div>
{/if}

<ul class="space-y-3">
	{#each views as view (view.evaluation._id)}
		{@const menuOpen = openMenuId === view.evaluation._id}
		{@const runCount = view.runCount}
		{@const hasResult = view.primaryActionLabel === "View results"}
		<li>
			<WorkspaceWorkCard
				title={view.evaluation.name}
				href={view.primaryActionHref}
				actionLabel={view.primaryActionLabel === "Open" ? "View evaluation" : view.primaryActionLabel}
				statusLabel={view.statusLabel}
				statusClass={view.statusClass}
				updatedAt={view.updatedAt}
				metadata={[view.modelsLabel, view.datasetLabel, `${runCount} ${runCount === 1 ? "run" : "runs"}`]}
				{menuOpen}
				menu={evaluationMenu}
				children={view.activeRunCount || view.attentionLabel || hasResult ? evaluationOutcome : undefined}
				runs={runCount ? runList : undefined}
			/>
			{#snippet evaluationMenu()}
				<div class="relative shrink-0" data-eval-menu>
					<button
						type="button"
						class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
						aria-label="Actions for {view.evaluation.name}"
						aria-haspopup="menu"
						aria-expanded={menuOpen}
						aria-controls={menuOpen ? `eval-menu-${view.evaluation._id}` : undefined}
						onclick={() => toggleMenu(view.evaluation._id)}
					>
						<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
							<path
								d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM10 8.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM11.5 15.5a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z"
							/>
						</svg>
					</button>
					{#if menuOpen}
						<div
							id="eval-menu-{view.evaluation._id}"
							role="menu"
							class="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
						>
							<a
								role="menuitem"
								href={FIND_ROUTES.workspaceEvaluationDetail(workspaceId, view.evaluation._id)}
								class="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
								onclick={() => (openMenuId = null)}
							>
								Manage
							</a>
							{#if view.secondaryActionLabel && view.secondaryActionHref && canRun && view.evaluation.status !== "archived"}
								<a
									role="menuitem"
									href={view.secondaryActionHref}
									class="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
									onclick={() => (openMenuId = null)}
								>
									{view.secondaryActionLabel}
								</a>
							{/if}
							{#if canRun}
								<button
									type="button"
									role="menuitem"
									class="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
									disabled={actingId === view.evaluation._id}
									onclick={() => archiveEvaluation(view.evaluation)}
								>
									{view.evaluation.status === "archived" ? "Restore" : "Archive"}
								</button>
								<button
									type="button"
									role="menuitem"
									class="block w-full border-t border-slate-100 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-gray-700 dark:text-red-400 dark:hover:bg-red-950/40"
									disabled={actingId === view.evaluation._id}
									onclick={() => removeEvaluation(view.evaluation)}
								>
									{view.evaluation.status === "draft" ? "Discard" : "Delete"}
								</button>
							{/if}
						</div>
					{/if}
				</div>
			{/snippet}
			{#snippet evaluationOutcome()}
				{#if view.activeRunCount}
					<WorkspaceWorkOutcome label="Run progress" text={`${view.activeRunCount} active ${view.activeRunCount === 1 ? "run" : "runs"}`} />
				{:else if view.attentionLabel}
					<WorkspaceWorkOutcome label="Needs attention" text={view.attentionLabel} />
				{:else if hasResult}
					<WorkspaceWorkOutcome
						label="Results"
						text={view.resultsLabel.endsWith(" result") || view.resultsLabel.endsWith(" results") ? `${view.resultsLabel} available` : "Model results available"}
						detail={view.evaluation.championSelection ? `Champion: ${view.evaluation.championSelection.tier}` : undefined}
					/>
				{/if}
			{/snippet}
			{#snippet runList()}
				<div class="border-t border-slate-100 dark:border-gray-800 px-4 pb-3 sm:px-5">
					<button
						type="button"
						class="mt-2.5 flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-primary"
						aria-expanded={expandedIds.has(view.evaluation._id)}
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
						<ul class="mt-2 space-y-1">
							{#each runViewModels(view.evaluation._id, view.evaluation) as runView (runView.run._id)}
								<li
									class="flex flex-col gap-1 rounded-lg px-2 py-2 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50 dark:hover:bg-gray-800/40"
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
										<p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
											{runView.resultsLabel}
											<span aria-hidden="true"> · </span>
											{runView.dateLabel}
										</p>
										{#if runView.failureMessage}
											<p class="mt-1 text-[11px] text-danger">
												{runView.failureMessage}
												{#if runView.failureNeedsCredits}
													<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
														Add credits
													</a>
												{/if}
											</p>
										{/if}
										{#if runView.run.status === "running" && runView.run.progress}
											<div
												class="mt-2 h-1.5 max-w-xs rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden"
											>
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
									<a
										href={runView.primaryActionHref}
										class="shrink-0 text-xs font-medium text-primary hover:underline"
									>
										{runView.primaryActionLabel}
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/snippet}
		</li>
	{/each}
</ul>
