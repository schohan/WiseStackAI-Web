<script lang="ts">
	import CreditSpendReport from "./CreditSpendReport.svelte";
	import SpendExecutions from "./SpendExecutions.svelte";

	interface Props {
		orgId: string;
		canViewOrg: boolean;
	}

	let { orgId, canViewOrg }: Props = $props();
</script>

<div class="space-y-6">
	<div>
		<h1 class="text-xl font-semibold text-slate-900 dark:text-white">Spend</h1>
		<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
			{#if canViewOrg}
				Credits this organization spent, and the executions behind them.
			{:else}
				Credits you spent on evaluations, model matches, prompts, and synthesis.
			{/if}
		</p>
	</div>
	{#if canViewOrg}
		<CreditSpendReport {orgId} />
	{/if}
	<SpendExecutions {orgId} {canViewOrg} />
</div>
