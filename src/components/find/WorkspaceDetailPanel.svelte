<script lang="ts">
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
	import {
		FIND_ROUTES,
		countDriftMonitoredEvaluations,
		isArchivedWorkspace,
		summarizeWorkspaceEvaluations,
		sortWorkspaceEvaluationViewModels,
		toWorkspaceEvaluationViewModel,
		type ScenarioWorkspace,
		type WorkspaceEvaluation,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
	}

	let { orgId, workspaceId }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const evaluationStats = $derived(summarizeWorkspaceEvaluations(evaluations));
	const driftMonitoredCount = $derived(countDriftMonitoredEvaluations(evaluations));
	const recentEvaluations = $derived(
		sortWorkspaceEvaluationViewModels(
			evaluations.map((evaluation) =>
				toWorkspaceEvaluationViewModel(workspaceId, evaluation),
			),
		).slice(0, 3),
	);

	const statCards = $derived([
		{
			label: "Evaluations",
			value: evaluationStats.total,
			help: "Scenarios in this workspace",
		},
		{
			label: "In progress",
			value: evaluationStats.drafts + evaluationStats.running,
			help: "Draft, queued, or running",
		},
		{
			label: "Champions",
			value: evaluationStats.champions,
			help: "Saved model choices",
		},
		{
			label: "Drift monitored",
			value: driftMonitoredCount,
			help: "Evaluations with drift watch enabled",
		},
	]);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceEvaluations(orgId, workspaceId),
			]);
			workspace = ws;
			evaluations = evals;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
			evaluations = [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void workspaceId;
		void load();
	});

	function timeAgo(iso: string): string {
		const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
		if (seconds < 60) return "just now";
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		const days = Math.floor(hours / 24);
		return `${days}d ago`;
	}

	function formatCreatedDate(iso: string): string {
		return new Date(iso).toLocaleDateString(undefined, {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}
</script>

<div class="card overflow-hidden">
	{#if loading}
		<div class="space-y-3 p-5">
			<div class="h-6 w-1/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-4 w-2/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-4">
				{#each Array(4) as _}
					<div class="h-20 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
				{/each}
			</div>
		</div>
	{:else if error}
		<div class="p-5">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
		</div>
	{:else if workspace}
		<div class="p-5 sm:p-6">
			<div class="flex flex-wrap items-start justify-between gap-4">
				<div class="min-w-0 flex-1">
					<div class="flex flex-wrap items-center gap-2">
						{#if isArchivedWorkspace(workspace)}
							<span class="badge text-xs bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300">
								Archived
							</span>
						{:else}
							<span class="badge badge--success text-xs">Active</span>
						{/if}
						<span class="text-xs text-slate-500 dark:text-slate-400">
							Created {formatCreatedDate(workspace.createdAt)}
							<span aria-hidden="true"> · </span>
							Updated {timeAgo(workspace.updatedAt)}
						</span>
					</div>
					<h2 class="mt-2 text-xl font-semibold text-slate-900 dark:text-white">
						{workspace.name}
					</h2>
					{#if workspace.description}
						<p class="mt-2 text-sm text-slate-600 dark:text-slate-400 line-clamp-3">
							{workspace.description}
						</p>
					{:else}
						<p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
							Organize evaluations, datasets, and production model decisions for one use case.
						</p>
					{/if}
				</div>
				<a
					href={FIND_ROUTES.workspace(workspaceId)}
					class="btn btn--primary btn--sm shrink-0"
				>
					Open workspace
				</a>
			</div>

			{#if isArchivedWorkspace(workspace)}
				<div class="mt-4 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 px-4 py-3">
					<p class="text-sm text-slate-700 dark:text-slate-300">
						This workspace is archived. Historical evaluations and reports remain available for reference.
					</p>
				</div>
			{/if}

			<section class="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Workspace summary">
				{#each statCards as stat (stat.label)}
					<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4">
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
						<p class="mt-2 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
							{stat.value}
						</p>
						<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{stat.help}</p>
					</div>
				{/each}
			</section>

			<section
				class="mt-4 rounded-xl border px-4 py-3
					{driftMonitoredCount > 0
					? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/20'
					: 'border-slate-200 bg-slate-50/70 dark:border-gray-700 dark:bg-gray-900/40'}"
				aria-label="Drift monitoring"
			>
				<div class="flex items-start gap-3">
					<span
						class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg
							{driftMonitoredCount > 0
							? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
							: 'bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-slate-400'}"
						aria-hidden="true"
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 0118 0z"
							/>
						</svg>
					</span>
					<div class="min-w-0">
						<p class="text-sm font-medium text-slate-900 dark:text-white">
							{#if driftMonitoredCount > 0}
								Drift monitoring active
							{:else}
								Drift monitoring not enabled
							{/if}
						</p>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
							{#if driftMonitoredCount > 0}
								{driftMonitoredCount} evaluation{driftMonitoredCount === 1 ? "" : "s"} watch for model drift against saved champions.
							{:else}
								Enable drift watch on an evaluation after saving a champion model to track performance over time.
							{/if}
						</p>
					</div>
				</div>
			</section>

			{#if recentEvaluations.length > 0}
				<section class="mt-6">
					<div class="flex items-center justify-between gap-3 mb-3">
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Recent evaluations</h3>
						<a
							href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
							class="text-xs font-medium text-primary hover:underline shrink-0"
						>
							View all
						</a>
					</div>
					<ul class="divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
						{#each recentEvaluations as view (view.evaluation._id)}
							<li>
								<a
									href={view.primaryActionHref}
									class="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50 transition-colors"
								>
									<div class="min-w-0">
										<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
											{view.evaluation.name}
										</p>
										<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
											{view.driftLabel}
											<span aria-hidden="true"> · </span>
											Updated {timeAgo(view.updatedAt)}
										</p>
									</div>
									<span class="badge {view.statusClass} text-xs shrink-0">{view.statusLabel}</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<div class="mt-6 flex flex-wrap gap-2">
				<a href={FIND_ROUTES.workspaceEvaluations(workspaceId)} class="btn btn--secondary btn--sm">
					Evaluations
				</a>
				<a href={FIND_ROUTES.workspaceDatasets(workspaceId)} class="btn btn--secondary btn--sm">
					Datasets
				</a>
				<a href={FIND_ROUTES.workspaceSettings(workspaceId)} class="btn btn--secondary btn--sm">
					Settings
				</a>
			</div>
		</div>
	{/if}
</div>
