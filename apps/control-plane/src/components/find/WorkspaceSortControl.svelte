<script lang="ts">
	import { writeWorkspaceSortMode, type WorkspaceSortMode } from "../../lib/find/workspace-stats";

	interface Props {
		mode: WorkspaceSortMode;
		onchange: (mode: WorkspaceSortMode) => void;
	}

	let { mode, onchange }: Props = $props();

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
		class={buttonClass(mode === "name")}
		aria-pressed={mode === "name"}
		onclick={() => choose("name")}
	>
		Name
	</button>
	<button
		type="button"
		class={buttonClass(mode === "recent")}
		aria-pressed={mode === "recent"}
		onclick={() => choose("recent")}
	>
		Recent
	</button>
</div>
