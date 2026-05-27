<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";
	import type { WorkspaceListFilter } from "../../lib/find";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		initialFilter?: WorkspaceListFilter;
	}

	let { orgId, activeTeamId, activeTeamName, initialFilter = "in_progress" }: Props = $props();
</script>

<FindModelsShell {orgId} mode="hub" {activeTeamId} {activeTeamName}>
	<WorkspaceListPanel {orgId} {activeTeamId} {initialFilter} />
</FindModelsShell>
