<script lang="ts">
	import type { Snippet } from "svelte";

	let { chips, onReset, children }: {
		chips: { id: string; label: string; remove: () => void }[];
		onReset?: () => void;
		children: Snippet;
	} = $props();

	let open = $state(false);
	const panelId = $props.id();
</script>

<div class="space-y-3">
	<div class="flex flex-wrap items-center gap-2">
		<button
			type="button"
			class="btn btn--secondary btn--sm shrink-0 gap-1.5"
			aria-expanded={open}
			aria-controls={panelId}
			onclick={() => (open = !open)}
		>
			<svg class="size-4 shrink-0 transition-transform {open ? 'rotate-180' : ''}"
				viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 9 6 6 6-6" />
			</svg>
			More filters{chips.length ? ` (${chips.length})` : ""}
		</button>
		{#each chips as chip (chip.id)}
			<button
				type="button"
				class="badge badge--info cursor-pointer select-none"
				aria-label="Remove {chip.label} filter"
				onclick={chip.remove}
			>
				{chip.label}
				<span class="ml-1" aria-hidden="true">×</span>
			</button>
		{/each}
		{#if onReset}
			<button type="button" class="ml-auto shrink-0 text-xs font-medium text-primary hover:underline" onclick={onReset}>
				Reset filters
			</button>
		{/if}
	</div>
	<div id={panelId} hidden={!open}>
		{#if open}
			<div class="space-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
				{@render children()}
			</div>
		{/if}
	</div>
</div>
