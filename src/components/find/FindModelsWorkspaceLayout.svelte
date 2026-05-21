<script lang="ts">
	import type { Snippet } from "svelte";
	import FindModelsShell from "./FindModelsShell.svelte";

	interface Props {
		orgId: string;
		workspaceId: string;
		children: Snippet;
	}

	let { orgId, workspaceId, children }: Props = $props();
</script>

<FindModelsShell {orgId} {workspaceId}>
	{@render children()}
</FindModelsShell>
