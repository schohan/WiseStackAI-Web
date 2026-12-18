<script lang="ts">
	/** A model to add to or remove from a selection: catalog, search and collection lists. */
	let { name, creator, facts, selected, onToggle }: {
		name: string;
		creator: string;
		/** Price, context and other short facts, on their own line. */
		facts?: string;
		selected: boolean;
		onToggle: () => void;
	} = $props();
</script>

<button
	type="button"
	class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors {selected
		? 'bg-surface-accent'
		: 'hover:bg-surface-muted'}"
	aria-pressed={selected}
	onclick={onToggle}
>
	<span
		class="flex size-4 shrink-0 items-center justify-center rounded border {selected
			? 'border-primary bg-primary text-white'
			: 'border-ink-subtle/50'}"
		aria-hidden="true"
	>
		{#if selected}
			<svg class="size-3" viewBox="0 0 12 12" fill="currentColor">
				<path
					d="M10.28 2.28a.75.75 0 00-1.06-1.06L4.5 5.94 2.78 4.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.06 0l4.75-4.75z"
				/>
			</svg>
		{/if}
	</span>
	<span class="min-w-0 flex-1">
		<span class="flex flex-wrap items-baseline gap-x-2">
			<span class="text-sm font-medium wrap-anywhere text-ink">{name}</span>
			<span class="text-xs text-ink-subtle">{creator}</span>
		</span>
		{#if facts}
			<span class="mt-0.5 block text-xs text-ink-subtle">{facts}</span>
		{/if}
	</span>
</button>
