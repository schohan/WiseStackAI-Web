<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";
	import CatalogTabPanel from "./CatalogTabPanel.svelte";
	import type { FindHubTab } from "../../lib/find";

	interface Props {
		orgId: string;
		initialTab?: FindHubTab;
		initialScenarioId?: string;
	}

	let { orgId, initialTab = "workspaces", initialScenarioId }: Props = $props();
</script>

<FindModelsShell {orgId} hubTab={initialTab} showHubTabs={true}>
	{#if initialTab === "catalog"}
		<CatalogTabPanel {orgId} {initialScenarioId} />
	{:else}
		<WorkspaceListPanel {orgId} />
	{/if}
</FindModelsShell>
