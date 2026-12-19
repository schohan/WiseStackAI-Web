<script lang="ts">
	import { datasetTaskTypeLabel, isDatasetTaskType } from "../../lib/dataset-task-types";
	import { formatProjectHomeDate } from "../../lib/find/project-home";
	import type { DatasetDisplay } from "./dataset-display";

	let { dataset, version = dataset.currentVersion, selected, disabled = false, href, onclick }: {
		dataset: DatasetDisplay;
		version?: number;
		/** Set when the row is a choice; absent when it opens the dataset. */
		selected?: boolean;
		disabled?: boolean;
		/** Makes the row a link, so it can open in a new tab. */
		href?: string;
		onclick: () => void;
	} = $props();

	const details = $derived(dataset.versions.find((item) => item.version === version));
	const facts = $derived([
		isDatasetTaskType(dataset.taskType) ? datasetTaskTypeLabel(dataset.taskType) : null,
		details
			? `v${details.version} · ${details.sampleCount} ${details.sampleCount === 1 ? "record" : "records"}${details.status && details.status !== "ready" ? ` · ${details.status}` : ""}`
			: "No ready version",
		dataset.hasImages ? "Images" : null,
		dataset.isSample ? "From template" : null,
		dataset.usedBy ? `Used by ${dataset.usedBy} ${dataset.usedBy === 1 ? "benchmark" : "benchmarks"}` : null,
		details?.createdAt ? `Updated ${formatProjectHomeDate(details.createdAt)}` : null,
	].filter((fact) => fact !== null));

	function open(event: MouseEvent) {
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		onclick();
	}
</script>

{#snippet content()}
	{#if selected !== undefined}
		<span class="grid size-4 shrink-0 place-items-center rounded-full border-2 {selected ? 'border-primary' : 'border-line'}" aria-hidden="true">
			{#if selected}<span class="size-2 rounded-full bg-primary"></span>{/if}
		</span>
	{/if}
	<span class="min-w-0 flex-1">
		<span class="block truncate text-sm font-medium text-ink">{dataset.name}</span>
		<span class="mt-0.5 block text-xs text-ink-subtle">{facts.join(" · ")}</span>
	</span>
	{#if details?.piiStatus === "findings"}<span class="badge badge--warning shrink-0">Personal data</span>{/if}
{/snippet}

{#if href}
	<a {href} class="flex w-full items-center gap-3 px-4 py-3 hover:bg-surface-muted" onclick={open}>{@render content()}</a>
{:else}
	<button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60 {selected ? 'bg-primary/5 ring-1 ring-inset ring-primary/30' : ''}"
		aria-pressed={selected} {disabled} {onclick}>{@render content()}</button>
{/if}
