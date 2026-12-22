<script lang="ts">
	import type { Snippet } from "svelte";
	type View = "active" | "archived";

	let {
		title, view = "active", onViewChange, loading = false, error,
		onRetry, filters, action, empty = false, emptyTitle, emptyDescription, emptyAction, children,
	}: {
		title: string;
		view?: View;
		filters?: Snippet;
		/** The page's main button, at the end of the title row. */
		action?: Snippet;
		onViewChange?: (next: View) => void;
		loading?: boolean;
		error?: string | null;
		onRetry?: () => void;
		empty?: boolean;
		emptyTitle: string;
		emptyDescription?: string;
		emptyAction?: Snippet;
		children: Snippet;
	} = $props();

	const views: { id: View; label: string }[] = [
		{ id: "active", label: "Active" },
		{ id: "archived", label: "Archived" },
	];
</script>

<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
	<h2 class="section-title">{title}</h2>
	<div class="flex flex-wrap items-center gap-3">
	{#if filters}
		{@render filters()}
	{:else if onViewChange}
		<div class="segmented" role="group" aria-label={`${title} list`}>
			{#each views as option (option.id)}
				<button
					type="button"
					class="segmented-item"
					aria-pressed={view === option.id}
					onclick={() => onViewChange?.(option.id)}
				>{option.label}</button>
			{/each}
		</div>
	{/if}
	{#if action}{@render action()}{/if}
	</div>
</div>

{#if loading}
	<p role="status" class="text-sm text-slate-600 dark:text-slate-300">Loading…</p>
{:else if error}
	<div class="notice notice--danger p-4 text-sm">
		<p role="alert">{error}</p>
		{#if onRetry}<button type="button" class="btn btn--secondary mt-3 text-sm" onclick={onRetry}>Retry</button>{/if}
	</div>
{:else if empty}
	<div class="rounded-xl border-2 border-dashed border-slate-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-900">
		<h3 class="text-sm font-semibold">{emptyTitle}</h3>
		{#if emptyDescription}<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{emptyDescription}</p>{/if}
		{#if emptyAction}<div class="mt-4">{@render emptyAction()}</div>{/if}
	</div>
{:else}
	{@render children()}
{/if}
