<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import ProjectListPanel from "./ProjectListPanel.svelte";
	import type { ProjectListFilter } from "../../lib/find";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialFilter?: ProjectListFilter;
	}

	let { orgId, activeTeamId, activeTeamName, initialFilter = "active" }: Props = $props();
</script>

<FindModelsShell {orgId} mode="hub" {activeTeamId} {activeTeamName}>
	<ProjectListPanel {orgId} {activeTeamId} {initialFilter} layout="cards" />
</FindModelsShell>
