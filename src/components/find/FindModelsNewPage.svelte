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
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white mb-1">
				New workspace
			</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mb-6">
				A workspace is a project container. You’ll add evaluations inside it to compare
				models for each use case.
			</p>
			<WorkspaceCreateForm {orgId} {activeTeamId} {activeTeamName} />
		</div>
	</WorkspaceFlowFrame>
</FindModelsShell>
