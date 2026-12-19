<script lang="ts">
	/** A dashed box to drop files on, with a button that opens the file picker. */
	interface Props {
		/** Names the box for screen readers, e.g. "Drop images here". */
		label: string;
		button: string;
		/** File types the picker offers. Dropped files aren't filtered: check them in `onfiles`. */
		accept: string;
		/** Line under the button. */
		hint: string;
		multiple?: boolean;
		primary?: boolean;
		disabled?: boolean;
		onfiles: (files: File[]) => void;
	}

	let { label, button, accept, hint, multiple = false, primary = false, disabled = false, onfiles }: Props = $props();

	let dragOver = $state(false);

	function take(list: FileList | null | undefined) {
		const files = Array.from(list ?? []).slice(0, multiple ? undefined : 1);
		if (files.length > 0 && !disabled) onfiles(files);
	}
</script>

<div
	class="rounded-lg border-2 border-dashed p-6 text-center {dragOver && !disabled ? 'border-line-accent bg-surface-accent' : 'border-line'}"
	role="region"
	aria-label={label}
	ondragover={(event) => {
		event.preventDefault();
		dragOver = true;
	}}
	ondragleave={() => (dragOver = false)}
	ondrop={(event) => {
		event.preventDefault();
		dragOver = false;
		take(event.dataTransfer?.files);
	}}
>
	<label class="btn {primary ? 'btn--primary' : 'btn--secondary'} cursor-pointer text-sm focus-within:ring-2 focus-within:ring-brand-500 focus-within:ring-offset-2" class:opacity-50={disabled}>
		{button}
		<input
			type="file"
			{accept}
			{multiple}
			{disabled}
			class="sr-only"
			onchange={(event) => {
				const input = event.currentTarget;
				take(input.files);
				// Cleared so the same file can be chosen again.
				input.value = "";
			}}
		/>
	</label>
	<p class="mt-2 text-sm text-ink-subtle" aria-live="polite">{hint}</p>
</div>
