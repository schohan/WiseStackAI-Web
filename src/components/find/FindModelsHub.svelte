<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";
	import type { WorkspaceListFilter } from "../../lib/find";

	interface Props {
		orgId: string;
		initialFilter?: WorkspaceListFilter;
	}

	let { orgId, initialFilter = "in_progress" }: Props = $props();
</script>

<FindModelsShell {orgId} mode="hub">
	<WorkspaceListPanel {orgId} {initialFilter} />
</FindModelsShell>
