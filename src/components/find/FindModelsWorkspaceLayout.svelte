<script lang="ts">
	import type { Snippet } from "svelte";
	import FindModelsShell from "./FindModelsShell.svelte";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		workspaceName?: string;
		children: Snippet;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName, workspaceName, children }: Props = $props();
</script>

<FindModelsShell
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspaceName}
	mode="workspace"
>
	{@render children()}
</FindModelsShell>
