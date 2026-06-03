<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import JourneyStepper from "./JourneyStepper.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import WorkspaceStatusRail from "./WorkspaceStatusRail.svelte";
	import { getWorkspaceJourneyStepId } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const journeyStep = $derived(workspace ? getWorkspaceJourneyStepId(workspace) : null);

	async function load() {
		loading = true;
		error = null;
		try {
			const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
			workspace = ws;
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
		<JourneyStepper
			currentStep={journeyStep ?? "candidates"}
			{workspaceId}
			lastEvaluationId={workspace.lastEvaluationId}
		/>
		<WorkspaceContextHeader {workspace} showStageBadge={false} />
		<WorkspaceStatusRail {orgId} {workspace} />
	{/if}
</FindModelsWorkspaceLayout>
