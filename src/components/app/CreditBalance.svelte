<script lang="ts">
	/** The organization's credits, in the account menu. */
	import { formatCreditOutcomes } from "../../lib/features/billing/workflows/accounts/credit-outcomes";
	import {
		refreshCreditBalance,
		watchCreditBalance,
		type LiveCredits,
	} from "../../lib/features/billing/workflows/accounts/credit-balance-events";

	interface Props {
		orgId: string;
		canViewBilling: boolean;
		canManageBilling: boolean;
	}

	let { orgId, canViewBilling, canManageBilling }: Props = $props();

	let credits = $state<LiveCredits | null>(null);
	let row = $state<HTMLElement>();

	const outcomes = $derived(credits ? formatCreditOutcomes(credits.balance) : null);
	const askAdmin = $derived(credits !== null && credits.level !== "ok" && !canManageBilling);

	$effect(() => watchCreditBalance(orgId, (next) => (credits = next)));

	// The account menu is a <details> around this row.
	$effect(() => {
		const menu = row?.closest("details");
		if (!menu) return;
		const onToggle = () => {
			if (menu.open) void refreshCreditBalance();
		};
		menu.addEventListener("toggle", onToggle);
		return () => menu.removeEventListener("toggle", onToggle);
	});
</script>

{#snippet balanceLine()}
	{#if credits}
		<span class="mt-0.5 block text-xs text-slate-600 dark:text-slate-400" title={outcomes?.shortSummary}>
			{credits.balance.toLocaleString()} credits remaining
		</span>
		{#if credits.person}
			<span class="mt-0.5 block text-xs {credits.person.left === 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}">
				{credits.person.left.toLocaleString()} of your {credits.person.limit.toLocaleString()} left this month
			</span>
		{/if}
		{#if askAdmin}
			<span class="mt-0.5 block text-xs text-amber-700 dark:text-amber-300">
				{credits.level === "out" ? "Used up" : "Running low"}. Ask an organization admin to add more.
			</span>
		{/if}
	{/if}
{/snippet}

<div bind:this={row}>
	{#if canViewBilling}
		<a
			href="/app/settings/billing"
			class="block px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-gray-800"
		>
			Billing &amp; credits
			{@render balanceLine()}
		</a>
	{:else if credits}
		<p class="px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200">
			Organization credits
			{@render balanceLine()}
		</p>
	{/if}
</div>
