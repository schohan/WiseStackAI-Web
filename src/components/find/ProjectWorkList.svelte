<script lang="ts">
	import type { Snippet } from "svelte";
	type View = "active" | "archived";

	let {
		title, view = "active", onViewChange, loading = false, error,
		onRetry, filters, empty = false, emptyTitle, emptyDescription, emptyAction, children,
	}: {
		title: string;
		view?: View;
		filters?: Snippet;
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
	<h2 class="text-lg font-semibold">{title}</h2>
	{#if filters}
		{@render filters()}
	{:else if onViewChange}
		<div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm dark:border-gray-700 dark:bg-gray-900" role="group" aria-label={`${title} list`}>
			{#each views as option (option.id)}
				<button
					type="button"
					class="rounded-md px-3 py-1 {view === option.id
						? 'bg-slate-100 font-medium text-slate-900 dark:bg-gray-800 dark:text-white'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}"
					aria-pressed={view === option.id}
					onclick={() => onViewChange?.(option.id)}
				>{option.label}</button>
			{/each}
		</div>
	{/if}
</div>

{#if loading}
	<p role="status" class="text-sm text-slate-600 dark:text-slate-300">Loading…</p>
{:else if error}
	<div class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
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
