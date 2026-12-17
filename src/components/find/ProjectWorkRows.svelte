<script lang="ts">
	import type { Snippet } from "svelte";
	import { WORK_ROW_COLUMNS } from "./ProjectWorkRow.svelte";

	/** A card holding ProjectWorkRow items, with column names on wide screens. */
	let { label, outcomeHeading, children }: { label: string; outcomeHeading: string; children: Snippet } = $props();
</script>

<div class="card">
	<div class="hidden rounded-t-card border-b border-line bg-surface-muted px-5 py-2 {WORK_ROW_COLUMNS}" aria-hidden="true">
		<span class="eyebrow">{label}</span>
		<span class="eyebrow">{outcomeHeading}</span>
		<span class="eyebrow">Next step</span>
		<span class="eyebrow">Updated</span>
		<span></span>
	</div>
	<ul class="divide-y divide-line" aria-label={label}>
		{@render children()}
	</ul>
</div>
