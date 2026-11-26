<script lang="ts">
	/**
	 * Credit display in header/dashboard with outcome-based equivalents.
	 */
	import { onMount } from "svelte";
	import { formatCreditOutcomes } from "../../lib/features/billing/workflows/accounts/credit-outcomes";
	import {
		CREDIT_BALANCE_EVENT,
		readCreditBalanceEvent,
	} from "../../lib/features/billing/workflows/accounts/credit-balance-events";

	interface Props {
		orgId: string | undefined;
		compact?: boolean;
		showLink?: boolean;
	}

	let { orgId, compact = true, showLink = true }: Props = $props();

	let balance = $state<number | null>(null);
	let loading = $state(true);
	let error = $state(false);
	let fetchGeneration = 0;

	const outcomes = $derived(
		balance !== null ? formatCreditOutcomes(balance) : null,
	);

	onMount(() => {
		const onBalance = (event: Event) => {
			const next = readCreditBalanceEvent(event);
			if (next === null) return;
			fetchGeneration += 1;
			balance = next;
			error = false;
			loading = false;
		};
		window.addEventListener(CREDIT_BALANCE_EVENT, onBalance);
		return () => window.removeEventListener(CREDIT_BALANCE_EVENT, onBalance);
	});

	$effect(() => {
		if (!orgId) {
			loading = false;
			balance = null;
			error = false;
			return;
		}
		const generation = ++fetchGeneration;
		loading = true;
		balance = null;
		error = false;
		fetch(`/api/orgs/${orgId}/billing/credits`)
			.then((res) => {
				if (generation !== fetchGeneration) return null;
				if (!res.ok) {
					error = true;
					return null;
				}
				return res.json() as Promise<{ balance: number }>;
			})
			.then((data) => {
				if (generation !== fetchGeneration || data == null) return;
				balance = data.balance;
			})
			.catch(() => {
				if (generation !== fetchGeneration) return;
				error = true;
			})
			.finally(() => {
				if (generation !== fetchGeneration) return;
				loading = false;
			});
	});
</script>

{#if !orgId}
	<!-- No org context -->
{:else if error || (balance === null && !loading)}
	<!-- Unauthorized or error -->
{:else if loading && compact}
	<span
		class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-gray-800"
		aria-hidden="true"
	>
		<span class="inline-block w-10 h-4 rounded animate-pulse bg-slate-200 dark:bg-gray-700"></span>
	</span>
{:else if loading && !compact}
	<div class="text-sm text-slate-500 dark:text-slate-400">Loading credits…</div>
{:else if balance !== null}
	{#if compact}
		<a
			href="/app/settings/billing"
			aria-label={`${balance.toLocaleString()} credits`}
			class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-gray-800 hover:bg-slate-200 dark:hover:bg-gray-700 transition-colors max-w-[220px]"
			title={outcomes?.shortSummary ?? "View billing and credits"}
		>
			<svg class="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
				<path stroke-linecap="round" stroke-linejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75m15.75 0h.75a.75.75 0 01.75.75v.75m0 0h-3.75" />
			</svg>
			<span class="hidden truncate sm:inline">{balance.toLocaleString()} credits</span>
		</a>
	{:else}
		<div class="flex flex-col gap-0.5">
			<div class="flex items-center gap-2">
				<span class="text-sm font-medium text-slate-700 dark:text-slate-200">
					{balance.toLocaleString()} credits remaining
				</span>
				{#if showLink}
					<a href="/app/settings/billing" class="text-sm text-brand-600 hover:text-brand-500 font-medium">
						Billing →
					</a>
				{/if}
			</div>
			{#if outcomes}
				<p class="text-xs text-slate-500 dark:text-slate-400">{outcomes.shortSummary}</p>
			{/if}
		</div>
	{/if}
{/if}
