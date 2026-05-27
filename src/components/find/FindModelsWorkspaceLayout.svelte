<script lang="ts">
	import type { Snippet } from "svelte";
	import FindModelsShell from "./FindModelsShell.svelte";

	interface Props {
		orgId: string;
		workspaceId: string;
		workspaceName?: string;
		children: Snippet;
	}

	let { orgId, workspaceId, workspaceName, children }: Props = $props();
</script>

<FindModelsShell {orgId} {workspaceId} {workspaceName} mode="workspace">
	{@render children()}
</FindModelsShell>
