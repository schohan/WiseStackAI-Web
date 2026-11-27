<script lang="ts">
	interface Props {
		capabilities: string[];
		/** Max badges before showing +N overflow. */
		maxVisible?: number;
	}

	let { capabilities = [], maxVisible = 4 }: Props = $props();

	const visible = $derived(capabilities.slice(0, maxVisible));
	const overflow = $derived(Math.max(0, capabilities.length - maxVisible));
</script>

{#if capabilities.length === 0}
	<span class="text-xs text-slate-400 dark:text-slate-500">—</span>
{:else}
	<div class="flex flex-wrap gap-1 max-w-xs">
		{#each visible as cap (cap)}
			<span
				class="inline-flex rounded-full bg-slate-100 dark:bg-gray-800 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-300"
				title={cap}
			>
				{cap}
			</span>
		{/each}
		{#if overflow > 0}
			<span
				class="inline-flex rounded-full bg-slate-50 dark:bg-gray-900 px-2 py-0.5 text-[11px] text-slate-500 dark:text-slate-400"
				title={capabilities.slice(maxVisible).join(", ")}
			>
				+{overflow}
			</span>
		{/if}
	</div>
{/if}
