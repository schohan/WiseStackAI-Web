<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import JourneyStepper from "./JourneyStepper.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import WorkspaceStatusRail from "./WorkspaceStatusRail.svelte";
	import { getWorkspaceProgress, getWorkspaceResumeUrl } from "../../lib/find";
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

	const progress = $derived(workspace ? getWorkspaceProgress(workspace) : null);
	const resumeUrl = $derived(workspace ? getWorkspaceResumeUrl(workspace) : null);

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
			currentStep={progress?.stage === "saved" || progress?.stage === "monitoring"
				? "saved"
				: progress?.stage === "evaluated"
					? "results"
					: progress?.stage === "models_selected"
						? "evaluate"
						: "candidates"}
			{workspaceId}
			lastEvaluationId={workspace.lastEvaluationId}
		/>
		<WorkspaceContextHeader {workspace} />
		<WorkspaceStatusRail {orgId} {workspace} />
		{#if resumeUrl && progress && progress.stage !== "saved" && progress.stage !== "monitoring"}
			<div class="mt-6">
				<a href={resumeUrl} class="btn btn--primary text-sm">Resume: {progress.label}</a>
			</div>
		{/if}
	{/if}
</FindModelsWorkspaceLayout>
