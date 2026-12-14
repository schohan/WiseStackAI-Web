<script lang="ts">
	import { onMount } from "svelte";
	import { formatCreditOutcomes } from "../../lib/features/billing/workflows/accounts/credit-outcomes";
	import {
		CREDIT_BALANCE_EVENT,
		readCreditBalanceEvent,
	} from "../../lib/features/billing/workflows/accounts/credit-balance-events";

	let { orgId }: { orgId: string } = $props();

	let balance = $state<number | null>(null);
	let fetchGeneration = 0;

	const outcomes = $derived(balance !== null ? formatCreditOutcomes(balance) : null);

	onMount(() => {
		const onBalance = (event: Event) => {
			const next = readCreditBalanceEvent(event);
			if (next === null) return;
			fetchGeneration += 1;
			balance = next;
		};
		window.addEventListener(CREDIT_BALANCE_EVENT, onBalance);
		return () => window.removeEventListener(CREDIT_BALANCE_EVENT, onBalance);
	});

	$effect(() => {
		const generation = ++fetchGeneration;
		balance = null;
		fetch(`/api/orgs/${orgId}/billing/credits`)
			.then((res) => res.ok ? res.json() as Promise<{ balance: number }> : null)
			.then((data) => {
				if (generation === fetchGeneration && data) balance = data.balance;
			})
			.catch(() => {
				// Keep the billing shortcut available if the balance cannot be loaded.
			});
	});
</script>

<a
	href="/app/settings/billing"
	class="block px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-gray-800"
>
	Billing &amp; credits
	{#if balance !== null}
		<span class="mt-0.5 block text-xs text-slate-600 dark:text-slate-400" title={outcomes?.shortSummary}>
			{balance.toLocaleString()} credits remaining
		</span>
	{/if}
</a>
