<script lang="ts">
	import { writeWorkspaceSortMode, type WorkspaceSortMode } from "../../lib/find/workspace-stats";

	interface Props {
		mode: WorkspaceSortMode;
		onchange: (mode: WorkspaceSortMode) => void;
	}

	let { mode, onchange }: Props = $props();
	const nameActive = $derived(mode === "name" || mode === "name-desc");
	const recentActive = $derived(!nameActive);
	const nameDescending = $derived(mode === "name-desc");
	const recentAscending = $derived(mode === "recent-asc");

	function choose(next: WorkspaceSortMode) {
		writeWorkspaceSortMode(next);
		onchange(next);
	}

	function buttonClass(active: boolean): string {
		return `rounded-md px-2.5 py-1 text-xs font-medium ${
			active
				? "bg-white text-slate-900 shadow-sm dark:bg-gray-700 dark:text-white"
				: "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
		}`;
	}
</script>

<div
	role="group"
	aria-label="Sort workspaces"
	class="inline-flex gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-gray-800"
>
	<button
		type="button"
		class={buttonClass(nameActive)}
		aria-pressed={nameActive}
		title={nameActive ? `${nameDescending ? "Z to A" : "A to Z"}. Click to reverse.` : "Sort by name, A to Z"}
		onclick={() => choose(mode === "name" ? "name-desc" : "name")}
	>
		Name
		<span aria-hidden="true" class="{nameActive ? '' : 'invisible'}">{nameDescending ? "↓" : "↑"}</span>
	</button>
	<button
		type="button"
		class={buttonClass(recentActive)}
		aria-pressed={recentActive}
		title={recentActive ? `${recentAscending ? "Oldest first" : "Newest first"}. Click to reverse.` : "Sort by last update, newest first"}
		onclick={() => choose(mode === "recent" ? "recent-asc" : "recent")}
	>
		Recent
		<span aria-hidden="true" class="{recentActive ? '' : 'invisible'}">{recentAscending ? "↑" : "↓"}</span>
	</button>
</div>
