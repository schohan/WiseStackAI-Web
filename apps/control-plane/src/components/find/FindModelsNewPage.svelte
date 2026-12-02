<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceCreateForm from "./WorkspaceCreateForm.svelte";
	import WorkspaceFlowFrame from "./WorkspaceFlowFrame.svelte";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
		/** From a collection's Benchmark button: open a new benchmark with it after creating. */
		collectionId?: string;
	}

	let { orgId, activeTeamId, activeTeamName, collectionId }: Props = $props();
</script>

<FindModelsShell {orgId} mode="new" {activeTeamId}>
	<WorkspaceFlowFrame {orgId} {activeTeamId}>
		<div class="min-w-0 max-w-4xl">
<WorkspaceCreateForm {orgId} {activeTeamId} {activeTeamName} {collectionId} />
		</div>
	</WorkspaceFlowFrame>
</FindModelsShell>
