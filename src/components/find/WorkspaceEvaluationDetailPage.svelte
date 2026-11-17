<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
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
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { WorkspaceEvaluation, WorkspaceEvaluationRun } from "../../lib/find";
	import {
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
		runs.filter((r) => r.status === "queued" || r.status === "running"),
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

	const newestRunFailure = $derived(
		runViews[0]?.run.status === "failed" ? runViews[0] : null,
	);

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
								? (r.summary ?? undefined)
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
		if (!definition?.defaultConfig?.metrics.length || rerunBlocked) return;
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

	function goBack() {
		window.location.href = evaluationsHref(workspaceId);
	}

	function editSetup() {
		window.location.href = FIND_ROUTES.workspaceEvaluationNew(workspaceId, {
			evaluationId: definitionId,
		});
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
		<button type="button" class="text-sm text-primary hover:underline" onclick={goBack}>
			← All evaluations
		</button>
	</div>

	{#if loading}
		<p class="text-sm text-slate-500">Loading evaluation…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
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
			<div class="flex flex-wrap gap-2 shrink-0">
				{#if canRun && definition.status !== "archived" && definition.defaultConfig?.metrics.length}
					<button
						type="button"
						class="btn btn--primary text-sm disabled:cursor-not-allowed disabled:opacity-50"
						disabled={actionLoading || rerunBlocked}
						title={rerunBlocked ? "Wait for the current job to finish" : undefined}
						onclick={handleRerun}
					>
						{actionLoading ? "Starting…" : "Re-run"}
					</button>
				{/if}
				{#if definition.status === "draft" && canRun}
					<button type="button" class="btn btn--secondary text-sm" onclick={editSetup}>
						Continue setup
					</button>
				{/if}
				{#if canRun}
					<button
						type="button"
						class="btn btn--secondary text-sm"
						disabled={actionLoading}
						onclick={handleArchive}
					>
						{definition.status === "archived" ? "Restore" : "Archive"}
					</button>
					<button
						type="button"
						class="btn btn--danger text-sm"
						disabled={actionLoading}
						onclick={handleDelete}
					>
						{definition.status === "draft" ? "Discard" : "Delete"}
					</button>
				{/if}
			</div>
		</div>

		{#if definition.status === "archived"}
			<div class="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-slate-300">
				This evaluation is archived and hidden from the active list. Restore it to run it again.
			</div>
		{/if}

		{#if actionError}
			<div class="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 mb-4 text-sm text-danger">
				{actionError}
				{#if actionError.toLowerCase().includes("credit")}
					<a href="/app/settings/billing" class="ml-1 font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
			</div>
		{/if}

		{#if newestRunFailure?.failureMessage}
			<div class="mb-4 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger" role="alert">
				<p class="font-medium text-slate-900 dark:text-white">Run failed</p>
				<p class="mt-1">{newestRunFailure.failureMessage}</p>
				{#if newestRunFailure.failureNeedsCredits}
					<a href="/app/settings/billing" class="mt-2 inline-block font-medium text-primary hover:underline">
						Add credits
					</a>
				{/if}
			</div>
		{/if}

		{#if activeRuns.length > 0}
			<section class="mb-6 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 p-5">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">Active jobs</h2>
				<div class="space-y-3">
					{#each activeRuns as run (run._id)}
						{@const pct = progressPercent(run.progress)}
						<div class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/60 p-4">
							<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
								<div>
									<p class="text-sm font-medium text-slate-900 dark:text-white capitalize">
										{run.status}
									</p>
									<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
										Submitted {new Date(run.createdAt).toLocaleString()}
										{#if run.progress && run.progress.total > 0}
											· {run.progress.completed}/{run.progress.total} samples
										{/if}
										· Updated {new Date(run.updatedAt).toLocaleString()}
									</p>
									{#if run.errorMessage}
										<p class="mt-2 text-xs text-amber-800 dark:text-amber-200">
											{run.errorMessage}
										</p>
									{/if}
								</div>
								{#if canRun}
									<button
										type="button"
										class="btn btn--secondary btn--sm text-xs"
										disabled={actionLoading}
										onclick={() => handleCancelRun(run._id)}
									>
										Cancel
									</button>
								{/if}
							</div>
							{#if pct != null}
								<div class="mt-3 h-2 rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden">
									<div class="h-full bg-primary transition-all" style="width: {pct}%"></div>
								</div>
								<p class="text-xs text-slate-500 mt-1">{pct}% complete</p>
							{/if}
						</div>
					{/each}
				</div>
			</section>
		{/if}

		<section class="mb-6">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">Run history</h2>
			{#if runViews.length === 0}
				<div class="rounded-xl border border-dashed border-slate-200 dark:border-gray-700 p-6 text-sm text-slate-500 dark:text-slate-400">
					No runs yet. Submit an evaluation from setup or use Re-run when configured.
				</div>
			{:else}
				<div class="overflow-hidden rounded-xl border border-slate-200 dark:border-gray-700">
					<table class="min-w-full text-sm">
						<thead class="bg-slate-50 dark:bg-gray-900/60 text-left text-xs uppercase tracking-wide text-slate-500">
							<tr>
								<th class="px-4 py-3 font-medium">Run</th>
								<th class="px-4 py-3 font-medium">Type</th>
								<th class="px-4 py-3 font-medium">Status</th>
								<th class="px-4 py-3 font-medium">Date</th>
								<th class="px-4 py-3 font-medium">Results</th>
								<th class="px-4 py-3 font-medium text-right">Actions</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-100 dark:divide-gray-800">
							{#each runViews as runView (runView.run._id)}
								<tr class="bg-white dark:bg-gray-900/40">
									<td class="px-4 py-3 font-medium text-slate-900 dark:text-white">
										#{runView.runNumber}
									</td>
									<td class="px-4 py-3 text-slate-600 dark:text-slate-300">
										{runView.triggerLabel}
									</td>
									<td class="px-4 py-3">
										<span class="badge {runView.statusClass} text-xs">{runView.statusLabel}</span>
										{#if runView.failureMessage}
											<p class="mt-1 max-w-xs text-xs text-danger">{runView.failureMessage}</p>
										{/if}
									</td>
									<td class="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
										{runView.dateLabel}
									</td>
									<td class="px-4 py-3 text-slate-600 dark:text-slate-300">
										{runView.resultsLabel}
									</td>
									<td class="px-4 py-3 text-right">
										<a href={runView.primaryActionHref} class="text-xs font-medium text-primary hover:underline">
											{runView.primaryActionLabel}
										</a>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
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
