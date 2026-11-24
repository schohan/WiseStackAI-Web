<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import CopyEvaluationButton from "./CopyEvaluationButton.svelte";
	import DriftWatchPanel from "./DriftWatchPanel.svelte";
	import {
		FIND_ROUTES,
		evaluationsHref,
		toRunViewModel,
		toWorkspaceEvaluationViewModel,
	} from "../../lib/find";
	import {
		championModelLabel,
		championTierLabel,
		formatWorkspaceHomeDate,
	} from "../../lib/find/workspace-home";
	import {
		cancelEvaluationRun,
		createEvaluationRun,
		deleteEvaluationDefinition,
		discardEvaluationDraft,
		fetchEvaluationDefinition,
		listEvaluationRuns,
		setEvaluationArchived,
	} from "../../lib/find/evaluation-api";
	import { evaluationRunRecordToWorkspaceRun } from "../../lib/find/evaluation-mapper";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { WorkspaceEvaluation, WorkspaceEvaluationRun } from "../../lib/find";
	import {
		isActiveRunStatus,
		progressPercent,
		startEvaluationRunPolling,
	} from "../../lib/evaluation-poll";

	interface Props {
		orgId: string;
		workspaceId: string;
		definitionId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRun?: boolean;
	}

	let {
		orgId,
		workspaceId,
		definitionId,
		activeTeamId,
		activeTeamName,
		canRun = true,
	}: Props = $props();

	let workspaceName = $state<string | undefined>(undefined);
	let definition = $state<WorkspaceEvaluation | null>(null);
	let runs = $state<WorkspaceEvaluationRun[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let actionLoading = $state(false);
	let actionError = $state<string | null>(null);
	/** Non-reactive handles so polling restarts don't trigger effects. */
	let pollStops: Array<() => void> = [];

	const view = $derived(
		definition ? toWorkspaceEvaluationViewModel(workspaceId, { ...definition, runs }) : null,
	);

	const activeRuns = $derived(
		runs.filter((run) => isActiveRunStatus(run.status)),
	);
	const rerunBlocked = $derived(activeRuns.length > 0);

	/** Stable key — only changes when the set of active run ids changes, not on progress ticks. */
	const activeRunIdsKey = $derived(
		activeRuns
			.map((r) => r._id)
			.sort()
			.join(","),
	);

	const runViews = $derived(
		runs.map((run, index) =>
			toRunViewModel(workspaceId, definitionId, run, runs.length - index),
		),
	);

	const liveRunViews = $derived(runViews.filter(({ run }) => isActiveRunStatus(run.status)));
	const history = $derived(runViews.filter(({ run }) => !isActiveRunStatus(run.status)));

	/** Newest completed run. Run lists are ordered newest first. */
	const completedRun = $derived(runs.find((run) => run.status === "completed") ?? null);

	const driftSavedModel = $derived.by(() => {
		if (!definition?.championSelection) return undefined;
		const savedOn = formatWorkspaceHomeDate(definition.championSelection.acceptedAt);
		return {
			tierLabel: championTierLabel(definition.championSelection.tier),
			modelName: championModelLabel(definition),
			savedAtLabel: savedOn || null,
		};
	});

	const driftEmptyMessage = $derived.by(() => {
		if (!definition || definition.championSelection || completedRun) return undefined;
		if (definition.status === "draft") {
			return "Finish setup and run this evaluation. You can turn on drift monitoring after you save a model from the results.";
		}
		return "Run this evaluation first. Drift monitoring compares later runs to a model you save from the results.";
	});

	const driftNextAction = $derived.by(() => {
		if (!definition || definition.status === "archived" || definition.championSelection) return undefined;
		if (completedRun) {
			return {
				label: "Review results and save a model",
				href: FIND_ROUTES.workspaceEvaluationRunResults(
					workspaceId,
					definitionId,
					completedRun._id,
				),
			};
		}
		if (definition.status === "draft" && canRun) {
			return {
				label: "Continue setup",
				href: FIND_ROUTES.workspaceEvaluationNew(workspaceId, {
					evaluationId: definitionId,
				}),
			};
		}
		if (
			canRun &&
			!rerunBlocked &&
			(definition.defaultConfig?.metrics.length ?? 0) > 0
		) {
			return {
				label: actionLoading ? "Starting…" : "Re-run",
				disabled: actionLoading,
				onclick: () => {
					void handleRerun();
				},
			};
		}
		return undefined;
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const [def, runList] = await Promise.all([
				fetchEvaluationDefinition(orgId, definitionId),
				listEvaluationRuns(orgId, definitionId),
			]);
			if (def.kind === "run" && def.definitionId) {
				window.location.href = FIND_ROUTES.workspaceEvaluationRunResults(
					workspaceId,
					def.definitionId,
					def._id,
				);
				return;
			}
			definition = def;
			runs = runList;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load evaluation";
		} finally {
			loading = false;
		}
	}

	function stopAllPolling() {
		for (const stop of pollStops) stop();
		pollStops = [];
	}

	function applyRunUpdate(
		runId: string,
		updated: Record<string, unknown> & { status: string },
	) {
		runs = runs.map((r) =>
			r._id === runId
				? {
						...r,
						status: String(updated.status),
						errorMessage:
							typeof updated.errorMessage === "string" && updated.errorMessage.trim()
								? updated.errorMessage
								: undefined,
						progress:
							updated.progress &&
							typeof (updated.progress as { completed: number }).completed === "number"
								? {
										completed: (updated.progress as { completed: number }).completed,
										total: (updated.progress as { total: number }).total,
									}
								: r.progress,
						summary:
							updated.summary && typeof updated.summary === "object"
								? (evaluationRunRecordToWorkspaceRun(updated).summary ?? r.summary)
								: r.summary,
						updatedAt: String(updated.updatedAt ?? r.updatedAt),
						startedAt: updated.startedAt
							? String(updated.startedAt)
							: r.startedAt,
						completedAt: updated.completedAt
							? String(updated.completedAt)
							: r.completedAt,
					}
				: r,
		);
	}

	function startPollingRunIds(runIds: string[]) {
		stopAllPolling();
		if (runIds.length === 0) return;

		for (const runId of runIds) {
			const stop = startEvaluationRunPolling(orgId, runId, (updated) => {
				applyRunUpdate(runId, updated);
			});
			pollStops.push(stop);
		}
	}

	async function handleArchive() {
		if (!definition || !canRun) return;
		actionLoading = true;
		actionError = null;
		try {
			definition = await setEvaluationArchived(
				orgId,
				definitionId,
				definition.status !== "archived",
			);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not update this evaluation";
		} finally {
			actionLoading = false;
		}
	}

	async function handleDelete() {
		if (!definition || !canRun) return;
		const isDraft = definition.status === "draft";
		const activeRun = runs.some((run) => run.status === "queued" || run.status === "running");
		const message = isDraft
			? `Discard “${definition.name}”? This draft has not been run and will be permanently removed.`
			: activeRun
				? `Delete “${definition.name}”? In-progress runs will be cancelled, and the evaluation will be permanently removed.`
				: `Delete “${definition.name}”? This permanently removes the evaluation and its runs.`;
		if (!confirm(message)) return;
		actionLoading = true;
		actionError = null;
		try {
			if (isDraft) await discardEvaluationDraft(orgId, definitionId);
			else await deleteEvaluationDefinition(orgId, definitionId);
			window.location.href = evaluationsHref(workspaceId);
		} catch (err) {
			actionError =
				err instanceof Error
					? err.message
					: isDraft
						? "Could not discard this evaluation"
						: "Could not delete this evaluation";
			actionLoading = false;
		}
	}

	async function handleRerun() {
		if (!canRun || actionLoading || rerunBlocked || !definition?.defaultConfig?.metrics.length || definition.status === "archived") return;
		actionLoading = true;
		actionError = null;
		try {
			await createEvaluationRun(orgId, definitionId, {
				trigger: "manual_rerun",
			});
			await load();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to start re-run";
		} finally {
			actionLoading = false;
		}
	}

	async function handleCancelRun(runId: string) {
		if (!canRun || actionLoading) return;
		actionLoading = true;
		actionError = null;
		try {
			await cancelEvaluationRun(orgId, runId);
			await load();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to cancel run";
		} finally {
			actionLoading = false;
		}
	}

	async function handleDriftWatchUpdated() {
		try {
			definition = await fetchEvaluationDefinition(orgId, definitionId);
		} catch {
			// ignore refresh errors
		}
	}

	$effect(() => {
		orgId;
		workspaceId;
		definitionId;
		void load();
		return () => stopAllPolling();
	});

	$effect(() => {
		if (loading) return;
		const key = activeRunIdsKey;
		if (!key) {
			stopAllPolling();
			return;
		}
		startPollingRunIds(key.split(","));
		return () => stopAllPolling();
	});

	function onWorkspaceNameChange(name: string) {
		workspaceName = name;
	}

	$effect(() => {
		void fetchWorkspace(orgId, workspaceId)
			.then(({ workspace }) => {
				workspaceName = workspace.name;
			})
			.catch(() => {
				workspaceName = undefined;
			});
	});
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	{workspaceName}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<div class="mb-4">
		<a href={evaluationsHref(workspaceId)} class="text-sm text-primary hover:underline">
			← All evaluations
		</a>
	</div>

	{#if loading}
		<p role="status" class="text-sm text-slate-500">Loading evaluation…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">
			<p role="alert">{error}</p>
			<button type="button" class="btn btn--secondary mt-3 text-sm" onclick={load}>Retry</button>
		</div>
	{:else if definition && view}
		<div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between mb-6">
			<div>
				<h1 class="text-2xl font-semibold text-slate-900 dark:text-white">{definition.name}</h1>
				{#if definition.description}
					<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">{definition.description}</p>
				{/if}
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
					{view.modelsLabel} · {view.datasetLabel}
				</p>
			</div>
			{#if canRun}
				<div class="flex shrink-0 flex-wrap items-start gap-2">
					{#if !rerunBlocked && definition.status === "draft"}
						<a href={FIND_ROUTES.workspaceEvaluationNew(workspaceId, { evaluationId: definitionId })} class="btn btn--primary text-sm">
							Continue setup
						</a>
					{:else if !rerunBlocked && definition.status !== "archived" && definition.defaultConfig?.metrics.length}
						<button type="button" class="btn btn--primary text-sm" disabled={actionLoading} onclick={handleRerun}>
							{actionLoading ? "Starting…" : runs.length ? "Run again" : "Run evaluation"}
						</button>
					{/if}
					<CopyEvaluationButton {orgId} {workspaceId} evaluationId={definitionId} />
					<details class="relative">
						<summary class="btn btn--secondary cursor-pointer text-sm">More actions</summary>
						<div class="absolute z-20 mt-1 grid min-w-36 gap-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900 lg:right-0">
							{#if rerunBlocked && definition.status === "draft"}
								<a href={FIND_ROUTES.workspaceEvaluationNew(workspaceId, { evaluationId: definitionId })} class="btn text-sm">Continue setup</a>
							{:else if definition.status === "draft" && definition.defaultConfig?.metrics.length}
								<button type="button" class="btn text-sm" disabled={actionLoading} onclick={handleRerun}>
									{runs.length ? "Run again" : "Run evaluation"}
								</button>
							{/if}
							<button type="button" class="btn text-sm" disabled={actionLoading} onclick={handleArchive}>
								{definition.status === "archived" ? "Restore" : "Archive"}
							</button>
							<button type="button" class="btn btn--danger text-sm" disabled={actionLoading} onclick={handleDelete}>
								{definition.status === "draft" ? "Discard" : "Delete"}
							</button>
						</div>
					</details>
				</div>
			{/if}
		</div>

		{#if definition.status === "archived"}
			<div class="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-slate-300">
				This evaluation is archived and hidden from the active list. Restore it to run it again.
			</div>
		{/if}

		{#if actionError}
			<div role="alert" class="mb-4 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
				{actionError}
				{#if actionError.toLowerCase().includes("credit")}
					<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
			</div>
		{/if}

		{#if liveRunViews.length > 0}
			<section class="mb-6 rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/50 dark:bg-blue-950/20 sm:p-5" aria-labelledby="evaluation-progress-title">
				<h2 id="evaluation-progress-title" class="mb-3 text-base font-semibold">
					{liveRunViews.length === 1 ? "Current run" : "Current runs"}
				</h2>
				<ul class="space-y-3">
					{#each liveRunViews as { run, runNumber, statusClass, statusLabel, triggerLabel, dateLabel } (run._id)}
						{@const percent = progressPercent(run.progress)}
						<li class="rounded-lg border border-slate-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900 sm:p-4">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h3 class="text-sm font-semibold">Run #{runNumber}</h3>
										<span class="badge {statusClass} text-xs" role="status">{statusLabel}</span>
									</div>
									<p class="mt-1 text-xs text-slate-600 dark:text-slate-300">{triggerLabel} · {dateLabel}</p>
								</div>
								{#if canRun}
									<button
										type="button"
										class="btn btn--secondary text-xs"
										aria-label={`Cancel run #${runNumber}`}
										disabled={actionLoading}
										onclick={() => handleCancelRun(run._id)}
									>
										Cancel run
									</button>
								{/if}
							</div>

							{#if run.status === "running" && percent != null && run.progress}
								<div class="mt-3 flex flex-wrap justify-between gap-2 text-sm text-slate-600 dark:text-slate-300">
									<p>{run.progress.completed} of {run.progress.total} samples processed</p>
									<p class="font-medium tabular-nums">{percent}%</p>
								</div>
								<progress
									class="mt-1.5 block h-2 w-full accent-brand-600"
									value={Math.max(percent, 0)}
									max="100"
									aria-label={`Run #${runNumber} progress`}
								></progress>
							{:else}
								<p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
									{run.status === "queued" ? "Waiting to start" : "Waiting for the first progress update"}
								</p>
							{/if}
							{#if run.errorMessage}
								<div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
									<p role="status" class="min-w-0 break-words">{run.errorMessage}</p>
									<button type="button" class="btn btn--secondary text-xs" disabled={actionLoading} onclick={load}>Refresh progress</button>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section class="mb-6" aria-labelledby="evaluation-history-title">
			<h2 id="evaluation-history-title" class="mb-3 text-base font-semibold">Run history</h2>
			{#if history.length === 0}
				<p class="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-600 dark:border-gray-700 dark:text-slate-300">
					{liveRunViews.length ? "Runs appear here once they finish." : "No runs yet."}
				</p>
			{:else}
				<ul class="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900">
					{#each history as runView (runView.run._id)}
						<li class="px-4 py-3 sm:px-5">
							<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h3 class="text-sm font-semibold">Run #{runView.runNumber}</h3>
										<span class="badge {runView.statusClass} text-xs">{runView.statusLabel}</span>
									</div>
									<p class="mt-1 text-xs text-slate-600 dark:text-slate-300">
										{runView.triggerLabel} · {runView.dateLabel}
										{#if runView.run.status === "completed" && runView.run.summary?.modelResults.length}
											· {runView.resultsLabel}
										{/if}
									</p>
								</div>
								{#if runView.run.status === "completed"}
									<a
										href={runView.primaryActionHref}
										class="btn btn--secondary text-xs"
										aria-label={`View results for run #${runView.runNumber}`}
									>View results</a>
								{/if}
							</div>
							{#if runView.failureMessage}
								<details open={runView.run._id === runViews[0]?.run._id} class="mt-2 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
									<summary class="cursor-pointer font-medium">Failure details</summary>
									<p class="mt-1 break-words">{runView.failureMessage}</p>
									{#if runView.failureNeedsCredits}
										<a href="/app/settings/billing" class="mt-1 inline-block font-medium text-primary hover:underline">Add credits</a>
									{/if}
								</details>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<section class="mb-6">
			<DriftWatchPanel
				{orgId}
				evaluationId={definitionId}
				{workspaceId}
				hasSavedModel={Boolean(definition.championSelection)}
				driftWatch={definition.driftWatch}
				emptyMessage={driftEmptyMessage}
				nextAction={driftNextAction}
				showSetupSteps={Boolean(completedRun)}
				savedModel={driftSavedModel}
				onupdated={handleDriftWatchUpdated}
			/>
		</section>
	{/if}
</FindModelsWorkspaceLayout>
