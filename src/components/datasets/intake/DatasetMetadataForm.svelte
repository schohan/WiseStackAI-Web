<script lang="ts">
	import { REVIEW_DESCRIPTION_MAX, REVIEW_NAME_MAX } from "../../../lib/features/golden-synthesis/workflows/synthesis/review-edits";

	interface Props {
		name: string;
		description: string;
		/** Why this name can't be used. */
		nameError?: string;
		onNameChange: (v: string) => void;
		onDescriptionChange: (v: string) => void;
	}

	let { name, description, nameError, onNameChange, onDescriptionChange }: Props = $props();

	// svelte-ignore state_referenced_locally
	const described = description.trim() !== "";
</script>

<div class="space-y-3">
	<div>
		<label for="dataset-name" class="form-label">Name <span class="text-danger">*</span></label>
		<input
			id="dataset-name"
			type="text"
			class="form-input w-full"
			maxlength={REVIEW_NAME_MAX}
			aria-invalid={nameError ? true : undefined}
			aria-describedby={nameError ? "dataset-name-error" : undefined}
			value={name}
			oninput={(e) => onNameChange(e.currentTarget.value)}
			placeholder="e.g. Customer support questions"
		/>
		{#if nameError}<p id="dataset-name-error" class="text-error mt-1" role="alert">{nameError}</p>{/if}
	</div>
	<!-- A description that is already there shows; typing one never closes it. -->
	<details open={described}>
		<summary class="cursor-pointer text-sm text-ink-muted">{described ? "Description" : "Add a description"}</summary>
		<label for="dataset-desc" class="sr-only">Description</label>
		<textarea
			id="dataset-desc"
			class="form-input mt-2 w-full"
			rows="2"
			maxlength={REVIEW_DESCRIPTION_MAX}
			value={description}
			oninput={(e) => onDescriptionChange(e.currentTarget.value)}
			placeholder="What these records cover"
		></textarea>
	</details>
</div>
