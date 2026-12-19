<script lang="ts">
	import { dismissable } from "../../lib/dismissable";
	import { DATASET_ADD_OPTIONS, type DatasetAddIntent } from "./dataset-display";

	let { onadd }: { onadd: (intent: DatasetAddIntent) => void } = $props();
	let menu: HTMLDetailsElement;
</script>

<details bind:this={menu} use:dismissable class="relative">
	<summary class="btn btn--primary cursor-pointer list-none">Add dataset</summary>
	<div class="menu-panel absolute right-0 top-full mt-2 w-60">
		{#each DATASET_ADD_OPTIONS as option (option.intent)}
			<button type="button" class="menu-item" onclick={() => { menu.open = false; menu.querySelector("summary")?.focus(); onadd(option.intent); }}>{option.label}</button>
		{/each}
	</div>
</details>
