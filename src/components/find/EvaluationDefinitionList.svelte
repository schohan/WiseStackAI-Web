<script lang="ts">
	import {
		FIND_ROUTES,
		sortWorkspaceEvaluationViewModels,
		startEvaluationHref,
		toRunViewModel,
		toWorkspaceEvaluationViewModel,
	} from "../../lib/find";
	import {
		deleteEvaluationDefinition,
		discardEvaluationDraft,
		setEvaluationArchived,
	} from "../../lib/find/evaluation-api";
	import type { WorkspaceEvaluation, WorkspaceEvaluationViewModel } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		evaluations: WorkspaceEvaluation[];
		canRun?: boolean;
		compact?: boolean;
		showHeader?: boolean;
		view?: "active" | "archived";
		onViewChange?: (view: "active" | "archived") => void;
		onChanged?: () => void;
	}

	let {
		orgId,
		workspaceId,
		evaluations,
		canRun = true,
		compact = false,
		showHeader = true,
		view = "active",
		onViewChange,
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

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
		});
	}

	function metadataLine(view: WorkspaceEvaluationViewModel): string {
		const parts: string[] = [];
		if (view.scenarioLabel !== "No scenario") parts.push(view.scenarioLabel);
		parts.push(view.modelsLabel, view.datasetLabel, view.resultsLabel);
		if (view.reportLabel !== "No report yet") parts.push(view.reportLabel);
		if (view.driftLabel !== "Not monitored") parts.push(view.driftLabel);
		if (view.evaluation.championSelection) {
			parts.push(`Champion: ${view.evaluation.championSelection.tier}`);
		}
		return parts.join(" · ");
	}
</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

{#if showHeader}
	<div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-4">
		<div>
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Evaluations</h2>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
				{view === "archived"
					? views.length === 0
						? "Archived evaluations stay out of the active list until you restore them."
						: `${views.length} archived evaluation${views.length === 1 ? "" : "s"}.`
					: views.length === 0
						? "Create your first evaluation to compare models on a golden dataset."
						: `${views.length} evaluation${views.length === 1 ? "" : "s"} with run history and re-run controls.`}
			</p>
			{#if onViewChange}
				<div class="mt-3 flex gap-2" role="group" aria-label="Evaluation list">
					<button
						type="button"
						class="rounded-full px-3 py-1 text-xs font-medium {view === 'active'
							? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
							: 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700'}"
						aria-pressed={view === "active"}
						onclick={() => onViewChange?.("active")}
					>
						Active
					</button>
					<button
						type="button"
						class="rounded-full px-3 py-1 text-xs font-medium {view === 'archived'
							? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
							: 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700'}"
						aria-pressed={view === "archived"}
						onclick={() => onViewChange?.("archived")}
					>
						Archived
					</button>
				</div>
			{/if}
		</div>
		{#if canRun && view !== "archived"}
			<a href={startEvaluationHref(workspaceId)} class="btn btn--primary text-sm shrink-0">
				New evaluation
			</a>
		{/if}
	</div>
{/if}

{#if actionError}
	<div class="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
		{actionError}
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
			{view === "archived"
				? "No archived evaluations."
				: "Shortlist models, attach a dataset, and submit jobs you can track and re-run from here."}
		</p>
	</div>
{:else}
	<div class="space-y-2">
		{#each views as view (view.evaluation._id)}
			{@const menuOpen = openMenuId === view.evaluation._id}
			<div
				class="relative rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 {menuOpen
					? 'z-20'
					: ''}"
			>
				<div
					class="flex items-start gap-1 transition-colors hover:bg-slate-50 dark:hover:bg-gray-800/40 {view.runCount > 0
						? 'rounded-t-xl'
						: 'rounded-xl'} {compact ? 'px-3 py-2' : 'px-4 py-3'} sm:px-5"
				>
					<a
						href={view.primaryActionHref}
						class="group min-w-0 flex-1 rounded-lg py-0.5 outline-offset-2"
						aria-label="{view.primaryActionLabel}: {view.evaluation.name}"
						title={view.evaluation.description || undefined}
					>
						<div class="flex items-start justify-between gap-3">
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-2">
									<span class="badge {view.statusClass} text-xs">{view.statusLabel}</span>
									<h3
										class="text-sm font-semibold text-slate-900 dark:text-white truncate group-hover:text-primary"
									>
										{view.evaluation.name}
									</h3>
								</div>
								<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
									{metadataLine(view)}
									<span class="sm:hidden">
										<span aria-hidden="true"> · </span>
										Updated {formatDate(view.updatedAt)}
									</span>
								</p>
								{#if view.attentionLabel}
									<p class="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
										{view.attentionLabel}
									</p>
								{/if}
							</div>
							<p class="hidden sm:block shrink-0 pt-0.5 text-xs text-slate-400 dark:text-slate-500">
								Updated {formatDate(view.updatedAt)}
							</p>
						</div>
					</a>

					<div class="relative shrink-0" data-eval-menu>
						<button
							type="button"
							class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
							aria-label="Actions for {view.evaluation.name}"
							aria-haspopup="menu"
							aria-expanded={menuOpen}
							aria-controls="eval-menu-{view.evaluation._id}"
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
				</div>

				{#if view.runCount > 0}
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
				{/if}
			</div>
		{/each}
	</div>
{/if}
