<script lang="ts" generics="T extends string">
	/** Two to four mutually exclusive views or filters, shown side by side. */
	type Option = { id: T; label: string; title?: string; disabled?: boolean };

	let {
		options,
		value,
		label,
		onChange,
		size = "md",
		class: className = "",
	}: {
		options: readonly Option[];
		value: T;
		/** Accessible name of the group. */
		label: string;
		onChange: (id: T) => void;
		size?: "sm" | "md";
		class?: string;
	} = $props();
</script>

<div class="segmented {size === 'sm' ? 'segmented--sm' : ''} {className}" role="group" aria-label={label}>
	{#each options as option (option.id)}
		<button
			type="button"
			class="segmented-item"
			aria-pressed={value === option.id}
			title={option.title}
			disabled={option.disabled}
			onclick={() => onChange(option.id)}
		>
			{option.label}
		</button>
	{/each}
</div>
