<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";
	import CatalogTabPanel from "./CatalogTabPanel.svelte";
	import type { FindHubTab, WorkspaceListFilter } from "../../lib/find";

	interface Props {
		orgId: string;
		initialTab?: FindHubTab;
		initialFilter?: WorkspaceListFilter;
		initialScenarioId?: string;
	}

	let { orgId, initialTab = "workspaces", initialFilter = "in_progress", initialScenarioId }: Props = $props();
</script>

<FindModelsShell {orgId} hubTab={initialTab} showHubTabs={true}>
	{#if initialTab === "catalog"}
		<CatalogTabPanel {orgId} {initialScenarioId} />
	{:else}
		<WorkspaceListPanel {orgId} {initialFilter} />
	{/if}
</FindModelsShell>
