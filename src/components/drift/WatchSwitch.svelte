<script lang="ts">
	/** A named switch on a watch row with what it costs under the name; "On" or "Off" for people who can't change it. */
	import Switch from "../ui/Switch.svelte";

	interface Props {
		id: string;
		label: string;
		note?: string;
		/** Id of the row's heading, so the switch is announced with what it belongs to. */
		rowId: string;
		checked: boolean;
		canChange: boolean;
		disabled?: boolean;
		onToggle: () => void;
	}

	let { id, label, note, rowId, checked, canChange, disabled = false, onToggle }: Props = $props();
</script>

<div class="flex items-center gap-2">
	<div>
		<p {id} class="text-sm text-ink-muted">{label}</p>
		{#if note}<p id="{id}-note" class="text-xs whitespace-nowrap text-ink-subtle">{note}</p>{/if}
	</div>
	{#if canChange}
		<Switch {checked} labelledby="{id} {rowId}" describedby={note ? `${id}-note` : undefined} {disabled} {onToggle} />
	{:else}
		<span class="badge badge--neutral">{checked ? "On" : "Off"}</span>
	{/if}
</div>
