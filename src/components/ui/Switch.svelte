<script lang="ts">
	/** An on/off setting that takes effect at once. Name it with `labelledby` or `label`. */
	let {
		checked,
		onToggle,
		labelledby,
		label,
		describedby,
		disabled = false,
		busy = false,
	}: {
		checked: boolean;
		onToggle: (next: boolean) => void;
		labelledby?: string;
		label?: string;
		describedby?: string;
		disabled?: boolean;
		busy?: boolean;
	} = $props();
</script>

<button
	type="button"
	role="switch"
	class="switch"
	aria-checked={checked}
	aria-labelledby={labelledby}
	aria-label={labelledby ? undefined : label}
	aria-describedby={describedby}
	aria-busy={busy || undefined}
	{disabled}
	onclick={() => onToggle(!checked)}
></button>
