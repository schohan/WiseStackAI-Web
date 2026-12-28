<script lang="ts">
	import { untrack } from "svelte";
	import MockCreditPurchaseForm from "./MockCreditPurchaseForm.svelte";
	import MockPlanChangeForm from "./MockPlanChangeForm.svelte";
	import AutoTopOff from "./AutoTopOff.svelte";
	import CreditPackPicker from "./CreditPackPicker.svelte";
	import PlanPicker from "./PlanPicker.svelte";
	import PurchaseHistory from "./PurchaseHistory.svelte";
	import { formatTierLimit } from "../../lib/features/billing/workflows/accounts/plan-tiers";
	import { getPlanDisplayName } from "../../lib/features/billing/workflows/accounts/plan-config";
	import { formatBillingApiError } from "../../lib/features/billing/workflows/accounts/api-errors";
	import { billingRequest, confirmWithStripe, openPortal } from "../../lib/features/billing/workflows/accounts/billing-client";
	import type { PlanAccountView } from "../../lib/features/billing/workflows/accounts/plan-actions";
	import { refreshCreditBalance, watchCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { CREDIT_PACKS, creditPackLabel, getCreditPack } from "../../lib/features/billing/workflows/accounts/catalog";

	interface Props {
		orgId: string;
		canPurchaseCredits?: boolean;
		canManageBilling?: boolean;
		/** Simulated purchases, plan changes and auto top-off are allowed on this deployment. */
		mockPayments?: boolean;
		/** Stripe is set up, so customers can pay here. */
		stripePayments?: boolean;
		/** New purchases are switched off for now; plans still renew. */
		sellingPaused?: boolean;
	}

	let {
		orgId,
		canPurchaseCredits = false,
		canManageBilling = false,
		mockPayments = false,
		stripePayments = false,
		sellingPaused = false,
	}: Props = $props();

	interface BillingSnapshot extends PlanAccountView {
		hasStripeCustomer: boolean;
		creditBalance: number;
		autoTopOff: {
			enabled: boolean;
			threshold: number;
			packId: string;
		} | null;
	}

	let loading = $state(true);
	let error = $state<string | null>(null);
	let errorCode = $state<string | null>(null);
	let settingUp = $state(false);
	let setupError = $state<string | null>(null);
	let orgName = $state<string | null>(null);
	let billing = $state<BillingSnapshot | null>(null);
	let projectCount = $state(0);
	let projectLimit = $state<number | null>(null);

	let autoTopOffEnabled = $state(false);
	let autoTopOffThreshold = $state(500);
	let autoTopOffPackId = $state<string>(CREDIT_PACKS[0].id);
	let savingAutoTopOff = $state(false);
	let autoTopOffMessage = $state<string | null>(null);

	/** Counts loads, so the purchase history follows the balance. */
	let loads = $state(0);
	/** A payment Stripe took that the app hasn't recorded yet. */
	let payment = $state<"confirming" | "slow" | "done" | "failed" | null>(null);
	let creditsBought = $state(0);
	let openingPortal = $state(false);
	let portalError = $state<string | null>(null);

	const periodEnd = $derived(
		billing?.subscription?.currentPeriodEndsAt
			? new Date(billing.subscription.currentPeriodEndsAt).toLocaleDateString(undefined, { dateStyle: "long" })
			: "the end of the month you paid for",
	);

	const planName = $derived(
		billing ? getPlanDisplayName(billing.plan) : "Free",
	);
	const projectLabel = $derived(
		projectLimit === null
			? "—"
			: `${projectCount} / ${formatTierLimit(projectLimit)}`,
	);

	async function fetchBilling() {
		const res = await fetch(`/api/orgs/${orgId}/billing`);
		if (!res.ok) {
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				code?: string;
			};
			const failure = new Error(
				formatBillingApiError(data, "Failed to load billing"),
			) as Error & { code?: string };
			failure.code = data.code;
			throw failure;
		}
		const data = (await res.json()) as {
			orgName?: string | null;
			billing: BillingSnapshot;
			projectCount?: number;
			projectLimit?: number;
		};
		orgName = data.orgName ?? null;
		billing = data.billing;
		projectCount = data.projectCount ?? 0;
		projectLimit =
			typeof data.projectLimit === "number" ? data.projectLimit : null;

		void refreshCreditBalance();

		const topOff = data.billing.autoTopOff;
		autoTopOffEnabled = topOff?.enabled ?? false;
		autoTopOffThreshold = topOff?.threshold ?? 500;
		autoTopOffPackId = (getCreditPack(topOff?.packId ?? "") ?? CREDIT_PACKS[0]).id;
	}

	/** Waits for Stripe's message that the payment went through, which usually takes a few seconds. */
	async function confirmPayment(purchaseKey: string) {
		payment = "confirming";
		// The message is at the top; an upgrade starts further down.
		window.scrollTo({ top: 0 });
		for (let attempt = 0; attempt < 30; attempt++) {
			// Stripe hasn't told the app after 6 seconds: ask it, and again every 20.
			if (attempt % 10 === 3) await confirmWithStripe(orgId, purchaseKey);
			try {
				const purchase = await billingRequest<{ paymentStatus: string; creditsAdded: number; planTo: string | null }>(
					orgId,
					`/purchases?key=${encodeURIComponent(purchaseKey)}`,
					"Could not check the payment",
				);
				if (purchase.paymentStatus === "failed") {
					payment = "failed";
					return;
				}
				if (purchase.paymentStatus !== "pending") {
					await loadAll();
					// The plan is saved just after the payment.
					if (!purchase.planTo || billing?.plan === purchase.planTo) {
						creditsBought = purchase.creditsAdded;
						payment = "done";
						return;
					}
				}
			} catch {
				// Try again; the payment itself is safe with Stripe.
			}
			await new Promise((resolve) => setTimeout(resolve, 2000));
		}
		payment = "slow";
	}

	async function managePayment() {
		if (openingPortal) return;
		openingPortal = true;
		portalError = null;
		try {
			await openPortal(orgId);
		} catch (e) {
			portalError = e instanceof Error ? e.message : "Could not open the payment settings";
			openingPortal = false;
		}
	}

	/** Reads why the browser came back from Stripe, then cleans the address so a refresh doesn't repeat it. */
	async function start() {
		const url = new URL(window.location.href);
		const purchaseKey = url.searchParams.get("purchase");
		const fromPortal = url.searchParams.get("from") === "portal";
		if (purchaseKey || fromPortal) {
			url.searchParams.delete("purchase");
			url.searchParams.delete("from");
			window.history.replaceState(window.history.state, "", url);
		}
		await loadAll();
		if (purchaseKey) await confirmPayment(purchaseKey);
		// An earlier payment the app never heard about.
		if (stripePayments && canManageBilling && (await confirmWithStripe(orgId))) await loadAll();
		// A cancellation made on Stripe's page reaches the app a moment later.
		if (fromPortal) setTimeout(() => void loadAll(), 3000);
	}

	async function loadAll() {
		const initialLoad = billing === null;
		if (initialLoad) loading = true;
		error = null;
		errorCode = null;
		try {
			await fetchBilling();
			loads += 1;
		} catch (e) {
			error = e instanceof Error ? e.message : "Failed to load billing";
			errorCode =
				e instanceof Error && "code" in e && typeof e.code === "string"
					? e.code
					: null;
		} finally {
			loading = false;
		}
	}

	async function setupBilling() {
		if (!canManageBilling || settingUp) return;
		settingUp = true;
		setupError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/billing`, { method: "POST" });
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				code?: string;
			};
			if (!res.ok) {
				throw new Error(formatBillingApiError(data, "Could not set up billing"));
			}
			await loadAll();
		} catch (e) {
			setupError = e instanceof Error ? e.message : "Could not set up billing";
			errorCode = "BILLING_NOT_FOUND";
		} finally {
			settingUp = false;
		}
	}

	async function saveAutoTopOff() {
		if (!canManageBilling) return;
		savingAutoTopOff = true;
		autoTopOffMessage = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/billing/auto-top-off`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					enabled: autoTopOffEnabled,
					threshold: autoTopOffThreshold,
					packId: autoTopOffPackId,
				}),
			});
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				creditBalance?: number;
			};
			if (!res.ok) {
				throw new Error(data.error ?? "Could not save auto top-off settings");
			}
			if (billing && typeof data.creditBalance === "number") {
				billing = { ...billing, creditBalance: data.creditBalance };
				void refreshCreditBalance();
			}
			autoTopOffMessage = autoTopOffEnabled
				? "Auto top-off saved."
				: "Auto top-off disabled.";
		} catch (e) {
			autoTopOffMessage =
				e instanceof Error ? e.message : "Could not save auto top-off settings";
		} finally {
			savingAutoTopOff = false;
		}
	}

	// Someone else may spend or buy credits while this page is open.
	$effect(() =>
		watchCreditBalance(orgId, ({ balance }) => {
			if (!billing || billing.creditBalance === balance) return;
			billing = { ...billing, creditBalance: balance };
			loads += 1;
		}),
	);

	$effect(() => {
		if (!orgId) return;
		untrack(() => {
			void start();
		});
	});
</script>

<svelte:window onpageshow={(e) => e.persisted && (openingPortal = false)} />

<div class="max-w-2xl space-y-6">
	{#if loading}
		<div class="card">
			<div class="card-body">
				<p class="text-slate-500 dark:text-slate-400">Loading billing…</p>
			</div>
		</div>
	{:else if errorCode === "BILLING_NOT_FOUND" && canManageBilling}
		<div
			class="notice notice--warning p-4"
		>
			<h2 class="text-sm font-semibold text-amber-900 dark:text-amber-100">
				Billing account not set up
			</h2>
			<p class="mt-1 text-sm text-amber-800 dark:text-amber-200">
				This organization does not have a billing account yet, so its plan, credits, and
				limits cannot be configured. Set one up from the organization's current plan.
			</p>
			{#if setupError}
				<p class="mt-2 text-sm text-amber-800 dark:text-amber-200">{setupError}</p>
			{/if}
			<button aria-busy={settingUp}
				type="button"
				class="btn--secondary mt-3"
				disabled={settingUp}
				onclick={() => setupBilling()}
			>
				{settingUp ? "Setting up…" : "Set up billing"}
			</button>
		</div>
	{:else if error}
		<div
			class="notice notice--warning p-4"
		>
			<p class="text-sm text-amber-800 dark:text-amber-200">{error}</p>
			<button type="button" class="btn--secondary mt-3" onclick={() => loadAll()}>
				Retry
			</button>
		</div>
	{:else if billing}
		{#if payment === "confirming"}
			<p class="notice notice--info" role="status">Confirming your payment. This usually takes a few seconds…</p>
		{:else if payment === "done"}
			<p class="notice notice--success" role="status">
				Payment received. {creditsBought.toLocaleString()} credits were added to your balance.
			</p>
		{:else if payment === "slow"}
			<p class="notice notice--info" role="status">
				Your payment is still being processed. Your credits appear here as soon as it clears, which can take a few
				days for a bank payment. You don't need to pay again.
			</p>
		{:else if payment === "failed"}
			<p class="notice notice--danger" role="alert">The payment didn't go through, and nothing was added.</p>
		{/if}
		{#if stripePayments && billing.pastDue}
			<div class="notice notice--warning flex flex-wrap items-center justify-between gap-3" role="alert">
				<p>
					Your last plan payment didn't go through.
					{canManageBilling
						? "Update your card or pay the open invoice to keep your plan."
						: "Ask an organization admin to update the card."}
				</p>
				{#if canManageBilling}
					<button type="button" class="btn btn--secondary btn--sm" aria-busy={openingPortal} disabled={openingPortal} onclick={managePayment}>
						Update payment
					</button>
				{/if}
			</div>
		{/if}
		<section class="card">
			<div class="card-header flex items-start justify-between gap-4">
				<div>
					<h2 class="section-title">Overview</h2>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
						{#if orgName}
							{orgName} ·
						{/if}
						{planName} plan · {projectLabel} projects
					</p>
				</div>
			</div>
			<div class="card-body">
				<p class="text-sm text-slate-500 dark:text-slate-400">Credit balance</p>
				<p class="text-3xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
					{billing.creditBalance.toLocaleString()}
				</p>
				{#if billing.creditBalance < 0}
					<p class="mt-2 text-sm text-ink-muted">
						A refund or a disputed payment took back credits that were already used. New runs wait until the balance is above zero.
					</p>
				{/if}
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
					Usage depends on models and benchmark settings — there is no fixed credits-per-run
					rate.
				</p>
				{#if billing.subscription && !billing.pastDue && !billing.subscription.cancelAtPeriodEnd && !billing.subscription.scheduledPlan}
					<p class="mt-4 text-sm text-ink-muted">Your plan renews on {periodEnd}.</p>
				{/if}
				{#if stripePayments && canManageBilling && billing.hasStripeCustomer}
					<button type="button" class="btn btn--secondary btn--sm mt-4" aria-busy={openingPortal} disabled={openingPortal} onclick={managePayment}>
						Payment method and invoices
					</button>
					{#if portalError}<p class="text-error mt-2" role="alert">{portalError}</p>{/if}
				{/if}
			</div>
		</section>

		<section class="card">
			<div class="card-body flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 class="section-title">Credit spend</h2>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
						See who spent credits, and how much each benchmark, Quick Compare, and prompt cost.
					</p>
				</div>
				<a href="/app/spend" class="btn btn--secondary">Open spend</a>
			</div>
		</section>

		{#if canManageBilling && mockPayments}
			<section class="card">
				<div class="card-header">
					<h2 class="section-title">Auto top-off</h2>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
						Automatically buy a credit pack when your balance falls below a threshold.
					</p>
				</div>
				<div class="card-body space-y-4">
					<label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
						<input
							type="checkbox"
							class="rounded border-slate-300 dark:border-gray-600"
							bind:checked={autoTopOffEnabled}
						/>
						Enable auto top-off
					</label>

					<div class="grid gap-4 sm:grid-cols-2">
						<div class="form-group">
							<label class="form-label" for="auto-topoff-threshold">Threshold (credits)</label>
							<input
								id="auto-topoff-threshold"
								class="form-input"
								type="number"
								min="0"
								step="100"
								bind:value={autoTopOffThreshold}
								disabled={!autoTopOffEnabled}
							/>
						</div>
						<div class="form-group">
							<label class="form-label" for="auto-topoff-pack">Credit pack</label>
							<select
								id="auto-topoff-pack"
								class="form-input"
								bind:value={autoTopOffPackId}
								disabled={!autoTopOffEnabled}
							>
								{#each CREDIT_PACKS as pack (pack.id)}
									<option value={pack.id}>{creditPackLabel(pack)}</option>
								{/each}
							</select>
						</div>
					</div>

					{#if autoTopOffMessage}
						<p class="text-sm text-slate-600 dark:text-slate-400">{autoTopOffMessage}</p>
					{/if}

					<button aria-busy={savingAutoTopOff}
						type="button"
						class="btn--secondary"
						disabled={savingAutoTopOff}
						onclick={saveAutoTopOff}
					>
						{savingAutoTopOff ? "Saving…" : "Save auto top-off"}
					</button>
				</div>
			</section>
		{/if}

		{#if canPurchaseCredits && mockPayments}
			<MockCreditPurchaseForm {orgId} onPurchased={loadAll} />
			<MockPlanChangeForm {orgId} currentPlan={billing.plan} onPlanChanged={loadAll} />
		{:else if canPurchaseCredits && sellingPaused}
			<p class="notice notice--info" role="status">
				New purchases and auto top-off are paused for now.
				{#if billing.subscription}
					Your plan still renews. To cancel it, open Payment method and invoices above.
				{/if}
			</p>
		{:else if canPurchaseCredits && stripePayments}
			<CreditPackPicker {orgId} />
			<AutoTopOff {orgId} balance={billing.creditBalance} onchanged={loadAll} />
			<PlanPicker
				{orgId}
				account={billing}
				{periodEnd}
				onpaid={(purchaseKey) => void confirmPayment(purchaseKey)}
				onchanged={loadAll}
			/>
		{:else if canPurchaseCredits}
			<section class="card">
				<div class="card-body">
					<p class="text-sm text-slate-500 dark:text-slate-400">
						Buying credits and changing plans online isn't available yet. Contact support to change your plan or add credits.
					</p>
				</div>
			</section>
		{:else}
			<section class="card">
				<div class="card-body">
					<p class="text-sm text-slate-500 dark:text-slate-400">
						Only organization admins can change plans or purchase credits.
					</p>
				</div>
			</section>
		{/if}
		<PurchaseHistory {orgId} version={loads} />
	{/if}
</div>
