<script lang="ts">
	/**
	 * How often something repeats. Offers only what the limit allows, says who set that limit, and
	 * shows what the choice costs. A saved choice that is now too fast stays listed, but can't be picked.
	 */
	import {
		allowedFrequencies,
		frequencyLabel,
		limitNote,
		scheduleCostLabel,
		strictest,
		type RunFrequency,
		type RunLimit,
	} from "../../lib/run-frequency";

	interface Props {
		id: string;
		label: string;
		/** Empty is the `emptyLabel` choice. */
		value: RunFrequency | "";
		limit: RunLimit;
		emptyLabel: string;
		/** What the empty choice amounts to; leave out when it means "never". */
		emptyFrequency?: RunFrequency;
		creditsPerRun?: number | null;
		/** What one repeat is called: "run", "check". */
		run?: string;
	}

	let { id, label, value = $bindable(), limit, emptyLabel, emptyFrequency, creditsPerRun = null, run = "run" }: Props = $props();

	const allowed = $derived(allowedFrequencies(limit.fastest));
	const chosen = $derived(value || emptyFrequency);
</script>

<div>
	<label class="form-label block text-xs" for={id}>{label}</label>
	<select {id} class="form-select mt-1 max-w-xs" bind:value aria-describedby="{id}-note">
		<option value="">{emptyLabel}</option>
		{#if value && !allowed.includes(value)}
			<option {value} disabled>{frequencyLabel(value)} (over the limit)</option>
		{/if}
		{#each allowed as frequency (frequency)}
			<option value={frequency}>{frequencyLabel(frequency)}</option>
		{/each}
	</select>
	<p id="{id}-note" class="mt-1 text-xs text-ink-subtle">
		{limitNote(limit)}{#if creditsPerRun !== null && chosen}{` ${scheduleCostLabel(creditsPerRun, strictest(chosen, limit.fastest), run)}.`}{/if}
	</p>
</div>
