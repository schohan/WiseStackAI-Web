<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import EvaluationDefinitionList from "./EvaluationDefinitionList.svelte";
	import DatasetManager from "../datasets/DatasetManager.svelte";
	import DecisionHistory from "../decisions/DecisionHistory.svelte";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { ScenarioWorkspace, WorkspaceDetailTab, WorkspaceEvaluation } from "../../lib/find";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		tab: WorkspaceDetailTab;
		canRunEvaluations: boolean;
		canCreateDataset: boolean;
		canEditDataset: boolean;
		canDeleteDataset: boolean;
		teams: Team[];
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		tab,
		canRunEvaluations,
		canCreateDataset,
		canEditDataset,
		canDeleteDataset,
		teams,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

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
	{#if !loading && workspace}
		<WorkspaceSubNav {orgId} {workspaceId} activeTab={tab} />
	{/if}

	{#if loading}
		<p class="text-sm text-slate-500">Loading…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
	{:else if tab === "evaluations"}
		<WorkspaceTabPanel>
			<EvaluationDefinitionList
				{orgId}
				{workspaceId}
				{evaluations}
				canRun={canRunEvaluations}
			/>
		</WorkspaceTabPanel>
	{:else if tab === "datasets"}
		<WorkspaceTabPanel>
			<DatasetManager
				{orgId}
				canCreate={canCreateDataset}
				canEdit={canEditDataset}
				canDelete={canDeleteDataset}
				{teams}
				{activeTeamId}
				{activeTeamName}
				workspaceFilterId={workspaceId}
				embedded
			/>
		</WorkspaceTabPanel>
	{:else if tab === "decisions"}
		<WorkspaceTabPanel>
			<DecisionHistory
				{orgId}
				{teams}
				{activeTeamId}
				{activeTeamName}
				workspaceFilterId={workspaceId}
				embedded
			/>
		</WorkspaceTabPanel>
	{/if}
</FindModelsWorkspaceLayout>
