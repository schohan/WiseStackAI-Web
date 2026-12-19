<script lang="ts">
	/** One of a few exclusive choices, with a line on what each means. Put them in a `<fieldset>` with a `<legend>`. */
	interface Props {
		/** Shared by the choices of one group, so arrow keys move between them. */
		name: string;
		title: string;
		detail?: string;
		/** A short fact on the right, e.g. what the choice costs. */
		fact?: string;
		checked: boolean;
		disabled?: boolean;
		value?: string;
		onchange: () => void;
	}

	let { name, title, detail, fact, checked, disabled = false, value, onchange }: Props = $props();
</script>

<label
	class="flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors {checked
		? 'border-brand-600 bg-surface-accent dark:border-brand-400'
		: 'border-line hover:border-line-accent'} {disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}"
>
	<input type="radio" {name} {value} {checked} {disabled} class="mt-0.5 shrink-0" {onchange} />
	<span class="min-w-0 flex-1">
		<span class="flex flex-wrap items-baseline justify-between gap-x-3">
			<span class="font-medium text-ink wrap-anywhere">{title}</span>
			{#if fact}<span class="text-xs text-ink-muted">{fact}</span>{/if}
		</span>
		{#if detail}<span class="block text-xs text-ink-muted">{detail}</span>{/if}
	</span>
</label>
