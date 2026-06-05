<script lang="ts">
	import type { Snippet } from "svelte";
	import FindModelsShell from "./FindModelsShell.svelte";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		workspaceName?: string;
		workspaceDescription?: string;
		onWorkspaceNameChange?: (name: string) => void;
		children: Snippet;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		workspaceName,
		workspaceDescription,
		onWorkspaceNameChange,
		children,
	}: Props = $props();
</script>

<FindModelsShell
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspaceName}
	{workspaceDescription}
	{onWorkspaceNameChange}
	mode="workspace"
>
	{@render children()}
</FindModelsShell>
