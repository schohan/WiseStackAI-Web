<script lang="ts">
	/**
	 * What someone can do when credits stop a run: add credits or raise the limit for a billing admin,
	 * ask an admin for everyone else. Goes after the sentence that says what is missing.
	 */
	import { BILLING_PAGE } from "../../lib/features/billing/workflows/accounts/billing-client";
	import { watchCreditBalance, type LiveCredits } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { creditBlocker } from "../../lib/features/billing/workflows/accounts/credit-limit-view";

	interface Props {
		orgId: string;
		projectId?: string | null;
		/** Credits the run needs. Left out for a run that already failed. */
		needed?: number;
		/** Opens in a new tab, on a page with unsaved work. */
		newTab?: boolean;
		class?: string;
	}

	let { orgId, projectId = null, needed = 1, newTab = false, class: className = "link" }: Props = $props();

	let credits = $state<LiveCredits | null>(null);
	$effect(() => watchCreditBalance(orgId, (next) => (credits = next), projectId));

	const byProject = $derived(credits !== null && creditBlocker(credits, needed) === "project");
</script>

{#if credits?.canManage}
	<a href={byProject ? "/app/settings/credit-limits" : BILLING_PAGE} class={className} target={newTab ? "_blank" : undefined}>
		{byProject ? "Change the limit" : "Add credits"}
	</a>
{:else if credits}
	<span>Ask an organization admin for more.</span>
{/if}
