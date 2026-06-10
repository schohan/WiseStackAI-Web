<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import WorkspaceCreateForm from "./WorkspaceCreateForm.svelte";
	import WorkspaceFlowFrame from "./WorkspaceFlowFrame.svelte";

	interface Props {
		orgId: string;
		activeTeamId: string;
		activeTeamName?: string;
	}

	let { orgId, activeTeamId, activeTeamName }: Props = $props();
</script>

<FindModelsShell {orgId} mode="new" {activeTeamId}>
	<WorkspaceFlowFrame {orgId} {activeTeamId}>
		<div class="min-w-0 max-w-lg">
			<WorkspaceCreateForm {orgId} {activeTeamId} {activeTeamName} />
		</div>
	</WorkspaceFlowFrame>
</FindModelsShell>
