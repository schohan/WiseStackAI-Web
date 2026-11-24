<script lang="ts">
	import type { DiscoveryCategory } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";
	import type { DiscoveryCounts } from "../../lib/features/model-registry/workflows/catalog/discovery-facets";

	let { categories, categoryId, taskId, counts, availableCounts, refinements = [], loading = false, onChange }: {
		categories: DiscoveryCategory[];
		categoryId: string;
		taskId: string;
		counts?: DiscoveryCounts;
		availableCounts?: DiscoveryCounts;
		refinements?: string[];
		loading?: boolean;
		onChange: (categoryId: string, taskId: string, clearRefinements?: boolean) => void;
	} = $props();

	const selected = $derived(categories.find((category) => category.id === categoryId));
	let pending = $state<{ category: string; task: string; label: string } | null>(null);

	function change(category: string, task: string, label: string, count?: number, available?: number) {
		if ((category !== categoryId || task !== taskId) && count === 0 && available && refinements.length) {
			pending = { category, task, label };
		} else {
			pending = null;
			onChange(category, task);
		}
	}
</script>

{#snippet chip(label: string, category: string, task: string, active: boolean, count?: number, available?: number)}
	<button type="button"
		class="badge cursor-pointer select-none transition-colors disabled:cursor-default disabled:opacity-50 {active ? 'badge--info' : 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}"
		aria-pressed={active}
		disabled={!active && (loading || (Boolean(task) && count === 0 && !available))}
		onclick={() => change(category, task, label, count, available)}>
		{label}{#if count != null}<span class="ml-1 tabular-nums opacity-80">({count})</span>{/if}
	</button>
{/snippet}

{#if categories.length}
	<section class="space-y-2" aria-label="Browse models by task">
		<p class="text-xs font-medium text-slate-600 dark:text-slate-400">Category</p>
		<div class="flex flex-wrap gap-1.5" role="group" aria-label="Model categories">
			{@render chip("All models", "", "", !selected, counts?.all, availableCounts?.all)}
			{#each categories as category (category.id)}
				{@render chip(category.label, category.id, "", category.id === categoryId, counts?.categories[category.id], availableCounts?.categories[category.id])}
			{/each}
		</div>
		{#if selected}
			<p class="text-xs font-medium text-slate-600 dark:text-slate-400">Task</p>
			{#if selected.description}<p class="text-sm text-slate-600 dark:text-slate-400">{selected.description}</p>{/if}
			<div class="flex flex-wrap gap-1.5" role="group" aria-label="Tasks in {selected.label}">
				{@render chip("All tasks", categoryId, "", !taskId, counts?.categories[categoryId], availableCounts?.categories[categoryId])}
				{#each selected.tasks as task (task.id)}
					{@render chip(task.label, categoryId, task.id, task.id === taskId, counts?.tasks[categoryId]?.[task.id], availableCounts?.tasks[categoryId]?.[task.id] ?? counts?.tasks[categoryId]?.[task.id])}
				{/each}
			</div>
		{/if}
		{#if pending && refinements.length}
			<div class="flex flex-wrap items-center gap-2 text-xs" role="status">
				<span>Switch to {pending.label} and clear {refinements.join(", ")}?</span>
				<button type="button" class="badge badge--info cursor-pointer" onclick={() => {
					if (!pending) return;
					onChange(pending.category, pending.task, true);
					pending = null;
				}}>Switch and clear refinements</button>
				<button type="button" class="badge cursor-pointer" onclick={() => (pending = null)}>Cancel</button>
			</div>
		{/if}
	</section>
{/if}
