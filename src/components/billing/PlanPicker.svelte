<script lang="ts">
	/** Subscribe, change plan or cancel, paid through Stripe. */
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import { billingRequest, openCheckout } from "../../lib/features/billing/workflows/accounts/billing-client";
	import {
		isManagedPlan,
		planAction,
		type PlanAccountView,
		type PlanAction,
	} from "../../lib/features/billing/workflows/accounts/plan-actions";
	import {
		CUSTOMER_PLANS,
		getMonthlyCreditAllowance,
		getPlanDisplayName,
		getPlanTierConfig,
	} from "../../lib/features/billing/workflows/accounts/plan-config";
	import { formatTierLimit } from "../../lib/features/billing/workflows/accounts/plan-tiers";
	import type { OrganizationPlan } from "../../lib/modules/organization/organization.schema";

	interface Props {
		orgId: string;
		account: PlanAccountView;
		/** The renewal date, ready to show. */
		periodEnd: string;
		/** An upgrade was charged; its credits and plan arrive when Stripe confirms the payment. */
		onpaid: (purchaseKey: string) => void;
		onchanged: () => void | Promise<void>;
	}

	let { orgId, account, periodEnd, onpaid, onchanged }: Props = $props();

	const LABEL: Record<PlanAction, (name: string) => string> = {
		subscribe: (name) => `Choose ${name}`,
		upgrade: (name) => `Upgrade to ${name}`,
		downgrade: (name) => `Switch to ${name}`,
		cancel: () => "Cancel plan",
	};

	let busy = $state(false);
	let error = $state<string | null>(null);
	let paymentUrl = $state<string | null>(null);
	let confirming = $state(false);
	let chosen = $state<{ plan: OrganizationPlan; action: PlanAction } | null>(null);

	const currentName = $derived(getPlanDisplayName(account.plan));
	const chosenTier = $derived(chosen && getPlanTierConfig(chosen.plan));
	const chosenCredits = $derived(chosen ? getMonthlyCreditAllowance(chosen.plan).toLocaleString() : "");

	function usd(amount: number): string {
		return `$${amount.toLocaleString("en-US")}`;
	}

	/** Runs a request and shows its error. The buttons stay busy while the browser leaves for Stripe. */
	async function run(work: () => Promise<"stay" | "leaving">) {
		if (busy) return;
		busy = true;
		error = null;
		paymentUrl = null;
		try {
			if ((await work()) === "leaving") return;
		} catch (e) {
			error = e instanceof Error ? e.message : "Could not change plan";
		}
		confirming = false;
		busy = false;
	}

	function choose(plan: OrganizationPlan, action: PlanAction) {
		if (busy) return;
		// Cancelling moves to Free when the paid month ends.
		chosen = { plan: action === "cancel" ? "free" : plan, action };
		if (action !== "subscribe") {
			confirming = true;
			return;
		}
		void run(async () => {
			await openCheckout(orgId, { mode: "subscription", plan });
			return "leaving";
		});
	}

	function confirmChange() {
		if (!chosen) return;
		const { plan, action } = chosen;
		void run(async () => {
			if (action === "cancel") {
				await billingRequest(orgId, "/subscription/cancel", "Could not cancel the plan", {});
				await onchanged();
				return "stay";
			}
			const result = await billingRequest<{
				status: string;
				purchaseKey?: string;
				paymentUrl?: string | null;
				message?: string;
			}>(orgId, "/subscription/change-plan", "Could not change plan", { plan });
			if (result.status === "payment_required") {
				error = result.message ?? "The payment didn't go through.";
				paymentUrl = result.paymentUrl ?? null;
			} else if (result.purchaseKey) {
				onpaid(result.purchaseKey);
			} else {
				await onchanged();
			}
			return "stay";
		});
	}

	function keepPlan() {
		void run(async () => {
			await billingRequest(orgId, "/subscription/reactivate", "Could not keep the plan", {});
			await onchanged();
			return "stay";
		});
	}
</script>

<!-- Coming back with the browser's Back button can restore the page as it was left: busy. -->
<svelte:window onpageshow={(e) => e.persisted && (busy = false)} />

<section class="card" id="plan-tiers" aria-labelledby="plan-title">
	<div class="card-header">
		<h2 id="plan-title" class="section-title">Plan</h2>
		<p class="card-lede">
			A plan sets how many projects you can have and adds credits each month. Unused credits stay in your balance.
		</p>
	</div>
	<div class="card-body space-y-4">
		{#if account.subscription?.cancelAtPeriodEnd || account.subscription?.scheduledPlan}
			<div class="notice notice--info flex flex-wrap items-center justify-between gap-3" role="status">
				<p>
					{#if account.subscription.cancelAtPeriodEnd}
						Your {currentName} plan ends on {periodEnd}. You won't be charged again.
					{:else if account.subscription.scheduledPlan}
						You move to {getPlanDisplayName(account.subscription.scheduledPlan)} on {periodEnd}. Until then you
						keep {currentName}.
					{/if}
				</p>
				<button type="button" class="btn btn--secondary btn--sm" aria-busy={busy} disabled={busy} onclick={keepPlan}>
					Keep {currentName}
				</button>
			</div>
		{/if}
		{#if isManagedPlan(account)}
			<p class="text-sm text-ink-muted">
				We manage your {currentName} plan for you. To change it, <a href="/contact" class="link">contact us</a>.
			</p>
		{/if}
		{#if error}
			<p class="notice notice--danger" role="alert">
				{error}
				{#if paymentUrl}
					<a href={paymentUrl} class="font-medium underline underline-offset-2">Pay the invoice</a>
				{/if}
			</p>
		{/if}

		<ul class="grid gap-3 sm:grid-cols-2">
			{#each CUSTOMER_PLANS as plan (plan)}
				{@const tier = getPlanTierConfig(plan)}
				{@const credits = getMonthlyCreditAllowance(plan)}
				{@const current = plan === account.plan}
				{@const action = planAction(account, plan)}
				<li class="flex flex-col rounded-lg border p-4 {current ? 'border-line-accent bg-surface-accent' : 'border-line'}">
					<div class="flex items-center justify-between gap-2">
						<h3 class="font-medium text-ink">{tier.name}</h3>
						{#if current}<span class="badge badge--info">Current plan</span>{/if}
					</div>
					<p class="mt-1 text-ink">
						{#if tier.priceUsdMonthly === null}
							<span class="text-lg font-semibold">Custom</span>
						{:else}
							<span class="text-lg font-semibold tabular-nums">{usd(tier.priceUsdMonthly)}</span>
							<span class="text-sm text-ink-muted">a month</span>
						{/if}
					</p>
					<ul class="mt-2 space-y-0.5 text-sm text-ink-muted">
						<li>{formatTierLimit(tier.maxProjects)} {tier.maxProjects === 1 ? "project" : "projects"}</li>
						<li>
							{#if credits > 0}
								{credits.toLocaleString()} credits each month
							{:else if tier.contactSales}
								Credits to suit your use
							{:else}
								Buy credits when you need them
							{/if}
						</li>
					</ul>
					{#if action}
						<div class="mt-auto pt-3">
							<button
								type="button"
								class="btn btn--sm {action === 'subscribe' || action === 'upgrade' ? 'btn--primary' : 'btn--secondary'}"
								aria-busy={busy && chosen?.action === action && (action === "cancel" || chosen.plan === plan)}
								disabled={busy}
								onclick={() => choose(plan, action)}
							>
								{LABEL[action](tier.name)}
							</button>
						</div>
					{:else if tier.contactSales && !current && !isManagedPlan(account)}
						<div class="mt-auto pt-3"><a href="/contact" class="btn btn--secondary btn--sm">Contact sales</a></div>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
</section>

{#if chosen && chosenTier}
	<ConfirmDialog
		bind:open={confirming}
		title={chosen.action === "cancel"
			? `Cancel your ${currentName} plan?`
			: `${LABEL[chosen.action](chosenTier.name)}?`}
		confirmLabel={chosen.action === "cancel"
			? "Cancel plan"
			: chosen.action === "upgrade"
				? `Pay ${usd(chosenTier.priceUsdMonthly ?? 0)}`
				: `Switch to ${chosenTier.name}`}
		dismissLabel={chosen.action === "cancel" ? `Keep ${currentName}` : undefined}
		{busy}
		onconfirm={confirmChange}
	>
		<ul class="list-disc space-y-1 pl-5">
			{#if chosen.action === "upgrade"}
				<li>Your saved card is charged {usd(chosenTier.priceUsdMonthly ?? 0)} now.</li>
				<li>You get {chosenCredits} credits, and keep the ones you have.</li>
				<li>Your monthly billing date becomes today. The rest of this month on {currentName} isn't refunded.</li>
			{:else}
				<li>You keep {currentName} until {periodEnd}. This month isn't refunded.</li>
				{#if chosen.action === "downgrade"}
					<li>Then you pay {usd(chosenTier.priceUsdMonthly ?? 0)} and get {chosenCredits} credits each month.</li>
				{:else}
					<li>Then you move to {chosenTier.name}, and aren't charged again.</li>
				{/if}
				<li>
					You keep all your credits and projects. {chosenTier.name} includes
					{chosenTier.maxProjects === 1 ? "1 project" : `${formatTierLimit(chosenTier.maxProjects)} projects`}, so you
					can't add one while you have that many or more.
				</li>
			{/if}
		</ul>
	</ConfirmDialog>
{/if}
