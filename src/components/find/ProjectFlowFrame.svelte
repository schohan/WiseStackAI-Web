<script lang="ts">
	import type { Snippet } from "svelte";
	import { FIND_ROUTES, type ProjectListFilter } from "../../lib/find";
	import ProjectListPanel from "./ProjectListPanel.svelte";

	interface Props {
		orgId: string;
		activeTeamId: string;
		selectedProjectId?: string | null;
		initialFilter?: ProjectListFilter;
		children: Snippet;
	}

	let {
		orgId,
		activeTeamId,
		selectedProjectId = null,
		initialFilter = "active",
		children,
	}: Props = $props();

	function openProject(projectId: string) {
		window.location.href = FIND_ROUTES.hubProject(projectId);
	}
</script>

<div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
	<aside class="lg:sticky lg:top-20" aria-label="Project list">
		<ProjectListPanel
			{orgId}
			{activeTeamId}
			{initialFilter}
			selectable
			selectedId={selectedProjectId}
			onselect={openProject}
		/>
	</aside>

	<section class="min-w-0" aria-label="Project task">
		{@render children()}
	</section>
</div>
