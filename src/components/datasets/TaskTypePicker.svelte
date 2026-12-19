<script lang="ts">
	import { DATASET_TASK_TYPES, type DatasetTaskType } from "../../lib/dataset-task-types";

	interface Props {
		value: DatasetTaskType | null;
		onchange: (value: DatasetTaskType) => void;
		disabled?: boolean;
		/** Shown under the heading, e.g. why the answer matters. */
		hint?: string;
		/** Whether cases send images or PDF pages. The checkbox shows only when this handler is given. */
		hasImages?: boolean;
		onimageschange?: (value: boolean) => void;
	}

	let { value, onchange, disabled = false, hint, hasImages = false, onimageschange }: Props = $props();
	const groupId = $props.id();
</script>

<fieldset class="space-y-2" {disabled}>
	<legend class="text-sm font-medium text-ink">
		What are you testing? <span class="text-danger">*</span>
	</legend>
	{#if hint}<p class="text-xs text-ink-muted">{hint}</p>{/if}
	<div class="grid gap-2 sm:grid-cols-2">
		{#each DATASET_TASK_TYPES as task (task.id)}
			<label
				class="flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors {value === task.id
					? 'border-brand-600 bg-surface-accent dark:border-brand-400'
					: 'border-line hover:border-line-accent'}"
			>
				<input
					type="radio"
					name="task-type-{groupId}"
					class="mt-0.5"
					value={task.id}
					checked={value === task.id}
					onchange={() => onchange(task.id)}
				/>
				<span>
					<span class="block font-medium text-ink">{task.label}</span>
					<span class="block text-xs text-ink-muted">{task.description}</span>
				</span>
			</label>
		{/each}
	</div>
	{#if onimageschange}
		<label class="flex cursor-pointer items-start gap-3 pt-1 text-sm">
			<input
				type="checkbox"
				class="mt-0.5"
				checked={hasImages}
				onchange={(event) => onimageschange(event.currentTarget.checked)}
			/>
			<span>
				<span class="block font-medium text-ink">Cases include images or PDF pages</span>
				<span class="block text-xs text-ink-muted">
					Works with any choice above. Benchmarks then compare only models that can read images.
				</span>
			</span>
		</label>
	{/if}
</fieldset>
