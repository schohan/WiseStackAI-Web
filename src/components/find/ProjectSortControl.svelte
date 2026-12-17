<script lang="ts">
	import { writeProjectSortMode, type ProjectSortMode } from "../../lib/find/project-stats";

	interface Props {
		mode: ProjectSortMode;
		onchange: (mode: ProjectSortMode) => void;
	}

	let { mode, onchange }: Props = $props();
	const nameActive = $derived(mode === "name" || mode === "name-desc");
	const recentActive = $derived(!nameActive);
	const nameDescending = $derived(mode === "name-desc");
	const recentAscending = $derived(mode === "recent-asc");

	function choose(next: ProjectSortMode) {
		writeProjectSortMode(next);
		onchange(next);
	}

</script>

<div
	role="group"
	aria-label="Sort projects"
	class="segmented segmented--sm"
>
	<button
		type="button"
		class="segmented-item"
		aria-pressed={nameActive}
		title={nameActive ? `${nameDescending ? "Z to A" : "A to Z"}. Click to reverse.` : "Sort by name, A to Z"}
		onclick={() => choose(mode === "name" ? "name-desc" : "name")}
	>
		Name
		<span aria-hidden="true" class="{nameActive ? '' : 'invisible'}">{nameDescending ? "↓" : "↑"}</span>
	</button>
	<button
		type="button"
		class="segmented-item"
		aria-pressed={recentActive}
		title={recentActive ? `${recentAscending ? "Oldest first" : "Newest first"}. Click to reverse.` : "Sort by last update, newest first"}
		onclick={() => choose(mode === "recent" ? "recent-asc" : "recent")}
	>
		Recent
		<span aria-hidden="true" class="{recentActive ? '' : 'invisible'}">{recentAscending ? "↑" : "↓"}</span>
	</button>
</div>
