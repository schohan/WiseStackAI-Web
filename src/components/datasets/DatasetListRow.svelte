<script lang="ts">
	import { datasetTaskTypeLabel, isDatasetTaskType } from "../../lib/dataset-task-types";
	import { formatProjectHomeDate } from "../../lib/find/project-home";
	import type { DatasetDisplay } from "./dataset-display";

	let { dataset, version = dataset.currentVersion, selected, group, disabled = false, href, onclick }: {
		dataset: DatasetDisplay;
		version?: number;
		/** Set when the row is a choice; absent when it opens the dataset. */
		selected?: boolean;
		/** The name the choices share, so arrow keys move between them. */
		group?: string;
		disabled?: boolean;
		/** Makes the row a link, so it can open in a new tab. */
		href?: string;
		onclick: () => void;
	} = $props();

	const details = $derived(dataset.versions.find((item) => item.version === version));
	/** Benchmarks call a dataset's records cases. */
	const noun = $derived(selected === undefined ? "record" : "case");
	const facts = $derived([
		isDatasetTaskType(dataset.taskType) ? datasetTaskTypeLabel(dataset.taskType) : null,
		details
			? `v${details.version} · ${details.sampleCount} ${details.sampleCount === 1 ? noun : `${noun}s`}${details.status && details.status !== "ready" ? ` · ${details.status}` : ""}`
			: "No ready version",
		dataset.hasImages ? "Images" : null,
		dataset.isSample ? "From template" : null,
		dataset.usedBy ? `Used by ${dataset.usedBy} ${dataset.usedBy === 1 ? "dataset test" : "dataset tests"}` : null,
		details?.createdAt ? `Updated ${formatProjectHomeDate(details.createdAt)}` : null,
	].filter((fact) => fact !== null));

	function open(event: MouseEvent) {
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		onclick();
	}
</script>

{#snippet content()}
	<span class="min-w-0 flex-1">
		<span class="block truncate text-sm font-medium text-ink">{dataset.name}</span>
		<span class="mt-0.5 block text-xs text-ink-subtle">{facts.join(" · ")}</span>
	</span>
	{#if details?.piiStatus === "findings"}<span class="badge badge--warning shrink-0">Personal data</span>{/if}
{/snippet}

{#if href}
	<a {href} class="flex w-full items-center gap-3 px-4 py-3 hover:bg-surface-muted" onclick={open}>{@render content()}</a>
{:else}
	<label class="flex items-center gap-3 px-4 py-3 {disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-surface-muted'}">
		<input type="radio" name={group} class="shrink-0" checked={selected} {disabled} onchange={onclick} />
		{@render content()}
	</label>
{/if}
