<script lang="ts">
	/** Header badge, shown only when the organization's credits are low or used up. */
	import {
		watchCreditBalance,
		type LiveCredits,
	} from "../../lib/features/billing/workflows/accounts/credit-balance-events";

	interface Props {
		orgId: string;
		canViewBilling: boolean;
	}

	let { orgId, canViewBilling }: Props = $props();

	let credits = $state<LiveCredits | null>(null);
	$effect(() => watchCreditBalance(orgId, (next) => (credits = next)));

	const out = $derived(credits?.level === "out");
	const badge = $derived(`badge whitespace-nowrap ${out ? "badge--danger" : "badge--warning"}`);
	const label = $derived(out ? "Out of credits" : "Credits low");
	const detail = $derived(
		`${credits?.balance.toLocaleString()} credits left.${canViewBilling ? "" : " You can ask for more in the account menu."}`,
	);
</script>

<!-- On a phone it sits at the right end of the header's second row. -->
<span role="status" class="ml-auto flex shrink-0 sm:ml-0">
	{#if credits && credits.level !== "ok"}
		{#if canViewBilling}
			<a href="/app/settings/billing" class={badge} title={detail}>{label}</a>
		{:else}
			<span class={badge} title={detail}>{label}<span class="sr-only">. {detail}</span></span>
		{/if}
	{/if}
</span>
