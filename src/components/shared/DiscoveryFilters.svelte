<script lang="ts">
	import type { DiscoveryCategory } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";

	let { categories, categoryId, taskId, onChange }: {
		categories: DiscoveryCategory[];
		categoryId: string;
		taskId: string;
		onChange: (categoryId: string, taskId: string) => void;
	} = $props();

	const selected = $derived(categories.find((category) => category.id === categoryId));
</script>

{#if categories.length}
	<section class="space-y-2" aria-label="Browse models by task">
		<div class="flex flex-wrap gap-2" role="group" aria-label="Model categories">
			<button type="button" class="btn btn--{!selected ? 'primary' : 'secondary'} text-sm"
				aria-pressed={!selected} onclick={() => onChange("", "")}>All models</button>
			{#each categories as category (category.id)}
				<button type="button" class="btn btn--{category.id === categoryId ? 'primary' : 'secondary'} text-sm"
					aria-pressed={category.id === categoryId} onclick={() => onChange(category.id, "")}>
					{category.label}
				</button>
			{/each}
		</div>
		{#if selected}
			{#if selected.description}<p class="text-sm text-slate-600 dark:text-slate-400">{selected.description}</p>{/if}
			<div class="flex flex-wrap gap-2" role="group" aria-label="Tasks in {selected.label}">
				<button type="button" class="btn btn--{taskId ? 'secondary' : 'primary'} text-xs"
					aria-pressed={!taskId} onclick={() => onChange(categoryId, "")}>All tasks</button>
				{#each selected.tasks as task (task.id)}
					<button type="button" class="btn btn--{task.id === taskId ? 'primary' : 'secondary'} text-xs"
						aria-pressed={task.id === taskId} onclick={() => onChange(categoryId, task.id)}>
						{task.label}
					</button>
				{/each}
			</div>
		{/if}
	</section>
{/if}
