<script lang="ts">
	import type { DatasetAddIntent } from "./dataset-display";

	let { onadd }: { onadd: (intent: DatasetAddIntent) => void } = $props();
	let menu: HTMLDetailsElement;

	const options = [
		{ intent: "upload", label: "Upload file" },
		{ intent: "generate", label: "Generate dataset" },
		{ intent: "templates", label: "Start from a template" },
	] as const;
</script>

<details bind:this={menu} class="relative z-20">
	<summary class="btn btn--primary cursor-pointer list-none">Add dataset</summary>
	<div class="absolute right-0 top-full mt-2 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
		{#each options as option (option.intent)}
			<button type="button" class="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-gray-800"
				onclick={() => { menu.open = false; onadd(option.intent); }}>
				{option.label}
			</button>
		{/each}
	</div>
</details>
