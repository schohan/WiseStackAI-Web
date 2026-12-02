<script lang="ts">
	import { datasetScopeLabel, type DatasetDisplay } from "./dataset-display";

	let { dataset, teams, version = dataset.currentVersion, selected, disabled = false, onclick }: {
		dataset: DatasetDisplay;
		teams: Array<{ _id: string; name: string }>;
		version?: number;
		selected?: boolean;
		disabled?: boolean;
		onclick: () => void;
	} = $props();
	const details = $derived(dataset.versions.find((item) => item.version === version));
</script>

<button type="button" class="disabled:cursor-not-allowed disabled:opacity-60 flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-gray-800/50 {selected ? 'bg-primary/5 ring-1 ring-inset ring-primary/30' : ''}"
	aria-pressed={selected} {disabled} {onclick}>
	{#if selected !== undefined}
		<span class="grid size-4 shrink-0 place-items-center rounded-full border-2 {selected ? 'border-primary' : 'border-slate-300 dark:border-gray-600'}" aria-hidden="true">
			{#if selected}<span class="size-2 rounded-full bg-primary"></span>{/if}
		</span>
	{/if}
	<span class="min-w-0">
		<span class="block truncate text-sm font-medium text-slate-900 dark:text-white">{dataset.name}</span>
		<span class="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
			{#if details}v{details.version} · {details.sampleCount} records · {#if details.status && details.status !== "ready"}{details.status} · {/if}{:else}No ready version · {/if}{datasetScopeLabel(dataset, teams)}
			{#if dataset.isSample} · From template{/if}
			{#if details?.piiStatus === "findings"} · <span class="text-amber-700 dark:text-amber-300">Personal data found</span>{/if}
		</span>
	</span>
</button>
