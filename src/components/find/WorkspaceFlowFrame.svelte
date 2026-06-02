<script lang="ts">
	import type { Snippet } from "svelte";
	import { FIND_ROUTES, type WorkspaceListFilter } from "../../lib/find";
	import WorkspaceListPanel from "./WorkspaceListPanel.svelte";

	interface Props {
		orgId: string;
		activeTeamId: string;
		selectedWorkspaceId?: string | null;
		initialFilter?: WorkspaceListFilter;
		children: Snippet;
	}

	let {
		orgId,
		activeTeamId,
		selectedWorkspaceId = null,
		initialFilter = "in_progress",
		children,
	}: Props = $props();

	function openWorkspace(workspaceId: string) {
		window.location.href = FIND_ROUTES.hubWorkspace(workspaceId);
	}
</script>

<div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
	<aside class="lg:sticky lg:top-20" aria-label="Workspace list">
		<WorkspaceListPanel
			{orgId}
			{activeTeamId}
			{initialFilter}
			selectable
			selectedId={selectedWorkspaceId}
			onselect={openWorkspace}
		/>
	</aside>

	<section class="min-w-0" aria-label="Workspace task">
		{@render children()}
	</section>
</div>
