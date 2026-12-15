<script lang="ts">
	import type { DiscoveryCategory } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";
	import type { DiscoveryCounts } from "../../lib/features/model-registry/workflows/catalog/discovery-facets";

	let { categories, categoryId, taskId, counts, availableCounts, refinements = [], loading = false, compact = false, onChange }: {
		categories: DiscoveryCategory[];
		categoryId: string;
		taskId: string;
		counts?: DiscoveryCounts;
		availableCounts?: DiscoveryCounts;
		refinements?: string[];
		loading?: boolean;
		compact?: boolean;
		onChange: (categoryId: string, taskId: string, clearRefinements?: boolean) => void;
	} = $props();

	const controlId = $props.id();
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
		{#if compact}
			<div class="grid gap-2 sm:grid-cols-2 sm:gap-3">
				<div class="min-w-0">
					<label for="{controlId}-category" class="form-label text-xs">Category</label>
					<select id="{controlId}-category" class="form-select text-sm" value={categoryId} disabled={loading}
						onchange={(event) => {
							const next = categories.find((category) => category.id === event.currentTarget.value);
							event.currentTarget.value = categoryId;
							change(next?.id ?? "", "", next?.label ?? "All categories",
								next ? counts?.categories[next.id] : counts?.all,
								next ? availableCounts?.categories[next.id] : availableCounts?.all);
						}}>
						<option value="">All categories</option>
						{#each categories as category (category.id)}
							<option value={category.id} title={category.description}>
								{category.label}{counts ? ` (${counts.categories[category.id] ?? 0})` : ""}
							</option>
						{/each}
					</select>
				</div>
				<div class="min-w-0">
					<label for="{controlId}-task" class="form-label text-xs">Task</label>
					<select id="{controlId}-task" class="form-select text-sm" value={taskId} disabled={loading || !selected}
						onchange={(event) => {
							const next = selected?.tasks.find((task) => task.id === event.currentTarget.value);
							event.currentTarget.value = taskId;
							change(categoryId, next?.id ?? "", next?.label ?? "All tasks",
								next ? counts?.tasks[categoryId]?.[next.id] : counts?.categories[categoryId],
								next ? availableCounts?.tasks[categoryId]?.[next.id] : availableCounts?.categories[categoryId]);
						}}>
						<option value="">{selected ? "All tasks" : "Choose a category first"}</option>
						{#each selected?.tasks ?? [] as task (task.id)}
							{@const count = counts?.tasks[categoryId]?.[task.id]}
							{@const available = availableCounts?.tasks[categoryId]?.[task.id] ?? count}
							<option value={task.id} disabled={task.id !== taskId && count === 0 && !available}>
								{task.label}{count != null ? ` (${count})` : ""}
							</option>
						{/each}
					</select>
				</div>
			</div>
		{:else}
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
