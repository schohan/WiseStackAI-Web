<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import ProjectListPanel from "./ProjectListPanel.svelte";
	import type { ProjectHubFilter } from "../../lib/find/project-card";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialFilter?: ProjectHubFilter;
	}

	let { orgId, activeTeamId, activeTeamName, initialFilter = "active" }: Props = $props();
</script>

<FindModelsShell {orgId} mode="hub" {activeTeamId} {activeTeamName}>
	<ProjectListPanel {orgId} {activeTeamId} {initialFilter} />
</FindModelsShell>
