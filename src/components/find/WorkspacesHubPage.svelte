<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceHubTabs from "./WorkspaceHubTabs.svelte";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";
	import EvaluationManager from "../evaluations/EvaluationManager.svelte";
	import DatasetManager from "../datasets/DatasetManager.svelte";
	import DecisionHistory from "../decisions/DecisionHistory.svelte";
	import { parseWorkspaceHubTab, type WorkspaceHubLibraryTab, type WorkspaceListFilter } from "../../lib/find";
	import { sanitizeReturnTo } from "../../lib/navigation/return-to";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialFilter?: WorkspaceListFilter;
		initialTab?: WorkspaceHubLibraryTab;
		canRunEvaluations: boolean;
		canCreateDataset: boolean;
		canEditDataset: boolean;
		canDeleteDataset: boolean;
		teams: Team[];
		returnTo?: string | null;
		initialDatasetView?: "upload" | "samples" | null;
	}

	let {
		orgId,
		activeTeamId,
		activeTeamName,
		initialFilter = "in_progress",
		initialTab = "workspaces",
		canRunEvaluations,
		canCreateDataset,
		canEditDataset,
		canDeleteDataset,
		teams,
		returnTo = null,
		initialDatasetView = null,
	}: Props = $props();

	let activeTab = $state<WorkspaceHubLibraryTab>(initialTab);

	function syncTabFromUrl() {
		if (typeof window === "undefined") return;
		activeTab = parseWorkspaceHubTab(window.location.search);
	}

	$effect(() => {
		syncTabFromUrl();
		if (typeof window === "undefined") return;
		const onPop = () => syncTabFromUrl();
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	});
</script>

<FindModelsShell {orgId} mode="hub" {activeTeamId} {activeTeamName} hubSection={activeTab}>
	<WorkspaceHubTabs {activeTab} />

	{#if activeTab === "workspaces"}
		<WorkspaceListPanel {orgId} {activeTeamId} initialFilter={initialFilter} />
	{:else if activeTab === "evaluations"}
		<EvaluationManager
			{orgId}
			canRun={canRunEvaluations}
			{teams}
			{activeTeamId}
			{activeTeamName}
			embedded
		/>
	{:else if activeTab === "datasets"}
		<DatasetManager
			{orgId}
			canCreate={canCreateDataset}
			canEdit={canEditDataset}
			canDelete={canDeleteDataset}
			{teams}
			{activeTeamId}
			{activeTeamName}
			returnTo={returnTo}
			initialView={initialDatasetView}
			embedded
		/>
	{:else if activeTab === "decisions"}
		<DecisionHistory {orgId} {teams} {activeTeamId} {activeTeamName} embedded />
	{/if}
</FindModelsShell>
