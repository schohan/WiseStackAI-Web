<script lang="ts">
	import { DATASET_TASK_TYPES, type DatasetTaskType } from "../../lib/dataset-task-types";

	interface Props {
		value: DatasetTaskType | null;
		onchange: (value: DatasetTaskType) => void;
		disabled?: boolean;
		/** Shown under the heading, e.g. why the answer matters. */
		hint?: string;
	}

	let { value, onchange, disabled = false, hint }: Props = $props();
	const groupId = $props.id();
</script>

<fieldset class="space-y-2" {disabled}>
	<legend class="text-sm font-medium text-slate-700 dark:text-slate-300">
		What are you testing? <span class="text-danger">*</span>
	</legend>
	{#if hint}<p class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>{/if}
	<div class="grid gap-2 sm:grid-cols-2">
		{#each DATASET_TASK_TYPES as task (task.id)}
			<label
				class="flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors {value === task.id
					? 'border-brand-600 bg-brand-50 dark:border-brand-400 dark:bg-brand-950/40'
					: 'border-slate-200 hover:border-slate-300 dark:border-gray-700 dark:hover:border-gray-600'}"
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
					<span class="block font-medium text-slate-900 dark:text-white">{task.label}</span>
					<span class="block text-xs text-slate-600 dark:text-slate-300">{task.description}</span>
				</span>
			</label>
		{/each}
	</div>
</fieldset>
