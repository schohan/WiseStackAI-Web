<script lang="ts">
	interface Props {
		name: string;
		description: string;
		onNameChange: (v: string) => void;
		onDescriptionChange: (v: string) => void;
	}

	let { name, description, onNameChange, onDescriptionChange }: Props = $props();
</script>

<div class="space-y-3">
	<div>
		<label for="dataset-name" class="form-label">Name <span class="text-danger">*</span></label>
		<input
			id="dataset-name"
			type="text"
			class="form-input w-full"
			value={name}
			oninput={(e) => onNameChange(e.currentTarget.value)}
			placeholder="e.g. Customer support questions"
		/>
	</div>
	<details>
		<summary class="cursor-pointer text-sm text-ink-muted">Add a description</summary>
		<label for="dataset-desc" class="sr-only">Description</label>
		<textarea
			id="dataset-desc"
			class="form-input mt-2 w-full"
			rows="2"
			value={description}
			oninput={(e) => onDescriptionChange(e.currentTarget.value)}
			placeholder="What these records cover"
		></textarea>
	</details>
</div>
