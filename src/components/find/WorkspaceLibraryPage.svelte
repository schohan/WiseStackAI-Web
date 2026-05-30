<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import EvaluationManager from "../evaluations/EvaluationManager.svelte";
	import DatasetManager from "../datasets/DatasetManager.svelte";
	import DecisionHistory from "../decisions/DecisionHistory.svelte";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { ScenarioWorkspace, WorkspaceDetailTab } from "../../lib/find";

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
	let loading = $state(true);

	async function load() {
		loading = true;
		try {
			const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
			workspace = ws;
		} catch {
			workspace = null;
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
	{#if !loading && workspace}
		<WorkspaceSubNav {workspaceId} activeTab={tab} />
		<WorkspaceContextHeader {workspace} compact />
	{/if}

	{#if tab === "evaluations"}
		<EvaluationManager
			{orgId}
			canRun={canRunEvaluations}
			{teams}
			{activeTeamId}
			{activeTeamName}
			workspaceFilterId={workspaceId}
			embedded
		/>
	{:else if tab === "datasets"}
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
	{:else if tab === "decisions"}
		<DecisionHistory
			{orgId}
			{teams}
			{activeTeamId}
			{activeTeamName}
			workspaceFilterId={workspaceId}
			embedded
		/>
	{/if}
</FindModelsWorkspaceLayout>
