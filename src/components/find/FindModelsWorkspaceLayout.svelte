<script lang="ts">
	import type { Snippet } from "svelte";
	import FindModelsShell from "./FindModelsShell.svelte";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		workspaceName?: string;
		onWorkspaceNameChange?: (name: string) => void;
		children: Snippet;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName, workspaceName, onWorkspaceNameChange, children }: Props =
		$props();
</script>

<FindModelsShell
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspaceName}
	{onWorkspaceNameChange}
	mode="workspace"
>
	{@render children()}
</FindModelsShell>
