<script lang="ts">
	/**
	 * One section of a settings page: title and what it does on the left, the form on the right
	 * from lg, stacked below that. tone "danger" for the danger zone (last on the page).
	 */
	import type { Snippet } from "svelte";

	let {
		id,
		title,
		description,
		tone = "default",
		children,
	}: {
		id: string;
		title: string;
		description?: string | Snippet;
		tone?: "default" | "danger";
		children: Snippet;
	} = $props();
</script>

<section
	{id}
	class="panel scroll-mt-44 lg:scroll-mt-24 p-5 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8 {tone === 'danger' ? 'panel--danger' : ''}"
	aria-labelledby="{id}-title"
>
	<div class="mb-4 lg:mb-0">
		<h2 id="{id}-title" class="section-title">{title}</h2>
		{#if typeof description === "string"}
			<p class="mt-1 text-sm text-ink-muted">{description}</p>
		{:else if description}
			<div class="mt-1 space-y-1 text-sm text-ink-muted">{@render description()}</div>
		{/if}
	</div>
	<div class="min-w-0">{@render children()}</div>
</section>
