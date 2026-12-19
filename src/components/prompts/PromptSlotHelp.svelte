<script lang="ts">
	/** Under a prompt's text: the slots found in it, how they are filled, and braces that won't be. */
	import { brokenSlots, templateSlots } from "../../lib/prompt-template-render";

	let { body }: { body: string } = $props();

	const slots = $derived(templateSlots(body));
	const broken = $derived(brokenSlots(body));
</script>

<div class="space-y-1 text-xs text-ink-subtle" aria-live="polite">
	{#if slots.length > 0}
		<p>
			{slots.length === 1 ? "Slot" : "Slots"}:
			{#each slots as slot, index (slot)}{index > 0 ? ", " : ""}<code class="text-ink">{`{{${slot}}}`}</code>{/each}.
			You type {slots.length === 1 ? "its value" : "their values"} in a comparison; in a benchmark, each case fills {slots.length === 1 ? "it" : "them"} in.
		</p>
	{:else if body.trim()}
		<p>
			No slots, so it is sent as written; a benchmark sends each case after it. For text that changes, add a slot such as <code>{"{{question}}"}</code>.
		</p>
	{:else}
		<p>For text that changes each time, add a slot such as <code>{"{{question}}"}</code>.</p>
	{/if}
	{#if broken.length > 0}
		<p class="text-amber-700 dark:text-amber-300">
			<code>{broken.join("  ")}</code> won't be filled in. A slot is two braces on each side around one word: <code>{"{{customer_name}}"}</code>.
		</p>
	{/if}
</div>
