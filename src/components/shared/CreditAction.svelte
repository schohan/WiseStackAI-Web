<script lang="ts">
	/**
	 * What someone can do when credits stop a run: add credits or change the limit for an organization
	 * admin, ask one for everyone else. Goes after the sentence that says what is missing.
	 */
	import RequestCreditsDialog from "./RequestCreditsDialog.svelte";
	import { BILLING_PAGE } from "../../lib/features/billing/workflows/accounts/billing-client";
	import { watchCreditBalance, type LiveCredits } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { creditBlocker, creditsLeft, tightestScope } from "../../lib/features/billing/workflows/accounts/credit-limit-view";

	interface Props {
		orgId: string;
		projectId?: string | null;
		/** Credits the run needs. Left out for a run that already failed. */
		needed?: number;
		/** Opens in a new tab, on a page with unsaved work. */
		newTab?: boolean;
		class?: string;
		/** Opens the request form at once. */
		opened?: boolean;
	}

	let { orgId, projectId = null, needed, newTab = false, class: className = "link", opened = false }: Props = $props();

	let credits = $state<LiveCredits | null>(null);
	// svelte-ignore state_referenced_locally
	let asking = $state(opened);
	$effect(() => watchCreditBalance(orgId, (next) => (credits = next), projectId));

	const scope = $derived(credits ? ((needed && creditBlocker(credits, needed)) || tightestScope(credits)) : "balance");
	const missing = $derived(credits && needed ? needed - creditsLeft(credits, scope) : 0);
</script>

{#if credits?.canManage}
	<a
		href={scope === "project" ? "/app/settings/credit-limits#project-limits" : BILLING_PAGE}
		class={className}
		target={newTab ? "_blank" : undefined}
	>
		{scope === "project" ? "Change the limit" : "Add credits"}
	</a>
{:else if credits?.requested.includes(scope)}
	<span>You asked for more. An organization admin will answer.</span>
{:else if credits?.canRequest}
	<button type="button" class={className} onclick={() => (asking = true)}>Request credits</button>
	{#if asking}
		<RequestCreditsDialog
			{orgId}
			{scope}
			{projectId}
			projectName={credits.project?.projectName}
			suggested={missing > 0 ? missing : undefined}
			onclose={() => (asking = false)}
		/>
	{/if}
{/if}
