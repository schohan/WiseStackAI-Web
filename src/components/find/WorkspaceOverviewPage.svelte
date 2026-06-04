<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import {
		FIND_ROUTES,
		getWorkspaceProgress,
		resumeEvaluationCandidatesHref,
		startEvaluationHref,
	} from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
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

	const progress = $derived(
		workspace ? getWorkspaceProgress(workspace, evaluations) : null,
	);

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
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	{#if loading}
		<p class="text-sm text-slate-500">Loading workspace…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
	{:else if workspace}
		<WorkspaceSubNav {workspaceId} activeTab="overview" />
		<WorkspaceContextHeader {workspace} {evaluations} showStageBadge={false} />

		<section class="mt-6 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-5">
			<div class="flex items-center justify-between gap-4 mb-4">
				<div>
					<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Evaluations</h2>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
						{progress?.label ?? "In progress"} — compare models per use case (chat, embeddings, etc.)
					</p>
				</div>
				<div class="flex items-center gap-3 shrink-0">
					<a
						href={startEvaluationHref(workspaceId)}
						class="btn btn--primary btn--sm text-xs"
					>
						New evaluation
					</a>
					<a
						href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
						class="text-sm font-medium text-primary hover:underline"
					>
						View all
					</a>
				</div>
			</div>

			{#if evaluations.length === 0}
				<p class="text-sm text-slate-500 dark:text-slate-400">
					No evaluations yet.
					<a href={startEvaluationHref(workspaceId)} class="text-primary hover:underline">
						Start one
					</a>
					with a catalog scenario.
				</p>
			{:else}
				<ul class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each evaluations as ev (ev._id)}
						<li class="py-3 flex items-center justify-between gap-3">
							<div class="min-w-0">
								<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
									{ev.name}
								</p>
								<p class="text-xs text-slate-500 dark:text-slate-400">
									{ev.scenarioId ?? "No scenario"} · {ev.status}
									{#if ev.championSelection}
										· champion {ev.championSelection.tier}
									{/if}
								</p>
							</div>
							<a
								href={ev.status === "draft"
									? resumeEvaluationCandidatesHref(workspaceId, ev._id)
									: FIND_ROUTES.workspaceEvaluationResults(workspaceId, ev._id)}
								class="text-xs font-medium text-primary shrink-0"
							>
								{ev.status === "draft" ? "Select models" : "Open"}
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</FindModelsWorkspaceLayout>
