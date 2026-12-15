<script lang="ts">
	interface Props {
		name: string;
		description: string;
		onNameChange: (v: string) => void;
		onDescriptionChange: (v: string) => void;
	}

	let { name, description, onNameChange, onDescriptionChange }: Props = $props();
</script>

<div class="card p-5 space-y-4">
	<div>
		<label for="dataset-name" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
			Dataset Name <span class="text-danger">*</span>
		</label>
		<input
			id="dataset-name"
			type="text"
			class="form-input w-full"
			value={name}
			oninput={(e) => onNameChange((e.currentTarget as HTMLInputElement).value)}
			placeholder="e.g., Customer Support QA Pairs"
		/>
		<p class="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
			Everyone who can open this project can use it.
		</p>
	</div>

	<div>
		<label for="dataset-desc" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
			Description
		</label>
		<textarea
			id="dataset-desc"
			class="form-input w-full"
			rows="2"
			value={description}
			oninput={(e) => onDescriptionChange((e.currentTarget as HTMLTextAreaElement).value)}
			placeholder="Optional description of this dataset"
		></textarea>
	</div>
</div>
