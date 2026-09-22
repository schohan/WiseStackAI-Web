<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import EvaluationDefinitionList from "./EvaluationDefinitionList.svelte";
	import {
		FIND_ROUTES,
		sortWorkspaceEvaluationViewModels,
		startEvaluationHref,
		summarizeWorkspaceEvaluations,
		toWorkspaceEvaluationViewModel,
	} from "../../lib/find";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { ScenarioWorkspace, WorkspaceEvaluation } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const evaluationViews = $derived(
		sortWorkspaceEvaluationViewModels(
			evaluations.map((evaluation) =>
				toWorkspaceEvaluationViewModel(workspaceId, evaluation),
			),
		),
	);
	const evaluationStats = $derived(summarizeWorkspaceEvaluations(evaluations));
	const attentionViews = $derived(
		evaluationViews.filter((view) => view.needsAttention).slice(0, 3),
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
			label: "Results",
			value: evaluationStats.completed,
			help: "Completed runs",
		},
		{
			label: "Champions",
			value: evaluationStats.champions,
			help: "Saved model choices",
		},
		{
			label: "Drift",
			value: evaluationStats.monitored,
			help: "Monitored evaluations",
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
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	{#if loading}
		<p class="text-sm text-slate-500">Loading workspace…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
	{:else if workspace}
		<WorkspaceSubNav {orgId} {workspaceId} activeTab="overview" />

		<WorkspaceTabPanel>
		<section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Workspace status">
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

		{#if attentionViews.length > 0}
			<section class="mt-6 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-5">
				<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
					<div>
						<h2 class="text-sm font-semibold text-amber-950 dark:text-amber-100">
							Needs attention
						</h2>
						<p class="mt-1 text-sm text-amber-800 dark:text-amber-200">
							Start with these evaluations to move the workspace forward.
						</p>
					</div>
					<span class="text-xs font-medium text-amber-700 dark:text-amber-300">
						{evaluationStats.needsAttention} item{evaluationStats.needsAttention === 1 ? "" : "s"}
					</span>
				</div>
				<div class="mt-4 grid gap-3 lg:grid-cols-3">
					{#each attentionViews as view (view.evaluation._id)}
						<a
							href={FIND_ROUTES.workspaceEvaluationDetail(workspaceId, view.evaluation._id)}
							class="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-white/80 dark:bg-gray-900/70 p-3 hover:border-amber-300 dark:hover:border-amber-700"
						>
							<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
								{view.evaluation.name}
							</p>
							<p class="mt-1 text-xs text-slate-600 dark:text-slate-300">
								{view.attentionLabel}
							</p>
							<p class="mt-2 text-xs font-medium text-primary">{view.primaryActionLabel}</p>
						</a>
					{/each}
				</div>
			</section>
		{/if}

		<section class="mt-6">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-4">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Evaluations</h2>
					<p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
						{#if evaluationViews.length === 0}
							Create your first evaluation to compare models on a golden dataset.
						{:else}
							Track runs, view results, and re-run on the same dataset to check for model drift.
						{/if}
					</p>
				</div>
				{#if evaluationViews.length > 0}
					<a
						href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
						class="text-sm font-medium text-primary hover:underline shrink-0"
					>
						Manage all
					</a>
				{:else}
					<a
						href={startEvaluationHref(workspaceId)}
						class="btn btn--primary text-sm shrink-0"
					>
						New evaluation
					</a>
				{/if}
			</div>

			<EvaluationDefinitionList
				{orgId}
				{workspaceId}
				{evaluations}
				showHeader={false}
			/>
		</section>
		</WorkspaceTabPanel>
	{/if}
</FindModelsWorkspaceLayout>
