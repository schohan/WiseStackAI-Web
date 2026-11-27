<script lang="ts">
	import type { Snippet } from "svelte";

	let {
		label = "Filters",
		landmarkLabel = "Model filters",
		expandedWidth = "lg:w-72",
		open = $bindable(false),
		activeCount = 0,
		onClear,
		children,
	}: {
		label?: string;
		landmarkLabel?: string;
		expandedWidth?: string;
		open?: boolean;
		activeCount?: number;
		onClear?: () => void;
		children: Snippet;
	} = $props();

	const panelId = $props.id();
</script>

<aside aria-label={landmarkLabel} class="relative w-11 shrink-0 {open ? expandedWidth : ''}">
	<div
		class="rounded-lg border border-slate-200 bg-white dark:border-gray-700 dark:bg-gray-900
			{open ? 'absolute left-0 top-0 z-20 w-72 max-w-[calc(100vw-2rem)] shadow-lg lg:static lg:w-full lg:max-w-none lg:shadow-none' : ''}"
	>
		<div class="flex {open ? 'items-center justify-between gap-1 px-3 py-2' : 'flex-col p-0.5'}">
			<button
				type="button"
				class="flex min-w-0 flex-1 items-center gap-2 rounded text-sm font-semibold text-slate-900 hover:bg-slate-50 dark:text-white dark:hover:bg-gray-800
					{open ? 'px-1 py-1.5 text-left' : 'min-h-10 flex-col justify-center gap-0.5 py-1.5'}"
				aria-expanded={open}
				aria-controls={panelId}
				title={`${open ? "Collapse" : "Expand"} ${label.toLowerCase()}`}
				onclick={() => (open = !open)}
			>
				<svg class="size-5 shrink-0 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
					{#if open}
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m14 6-6 6 6 6" />
					{:else if label === "Filters"}
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M7 12h10m-7 6h4" />
					{:else}
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5h18v14H3zM9 5v14" />
					{/if}
				</svg>
				<span class:sr-only={!open}>{label}</span>
				{#if activeCount > 0}
					<span class="badge badge--info" aria-label={`${activeCount} active filters`}>{activeCount}</span>
				{/if}
			</button>
			{#if activeCount > 0 && onClear}
				<button type="button" class="shrink-0 rounded px-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400 {open ? '' : 'py-1.5'}" aria-label="Clear all filters" onclick={onClear}>
					Clear
				</button>
			{/if}
		</div>
		<div id={panelId} hidden={!open} class="max-h-[65dvh] space-y-5 overflow-y-auto border-t border-slate-200 p-4 dark:border-gray-700 lg:max-h-none">
			{@render children()}
		</div>
	</div>
</aside>
