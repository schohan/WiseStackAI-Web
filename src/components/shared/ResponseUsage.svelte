<script lang="ts">
	import { responseMetricRows, type ProviderUsage } from "../../lib/provider-usage";

	interface Props {
		latencyMs?: number;
		usage?: ProviderUsage;
		tokenCount?: number;
		estimatedCostUsd?: number;
	}

	let { latencyMs, usage, tokenCount, estimatedCostUsd }: Props = $props();

	const rows = $derived(responseMetricRows({ latencyMs, usage, tokenCount, estimatedCostUsd }));
</script>

{#if rows.length > 0}
	<dl class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
		{#each rows as row (row.label)}
			<div class="min-w-0">
				<dt class="text-slate-600 dark:text-slate-300">{row.label}</dt>
				<dd class="font-medium text-slate-800 dark:text-slate-100 break-all">{row.value}</dd>
			</div>
		{/each}
	</dl>
{/if}
