<script lang="ts">
	import MockCreditPurchaseForm from "./MockCreditPurchaseForm.svelte";

	interface Props {
		orgId: string;
		/** Org admins (and superadmin) may use mock credit checkout. */
		canPurchaseCredits?: boolean;
	}

	let { orgId, canPurchaseCredits = false }: Props = $props();

	interface BillingStatus {
		billing: {
			plan: string;
			creditBalance: number;
			currentPeriodEndsAt: string | null;
			cancelAtPeriodEnd?: boolean;
			stripeSubscriptionId: string | null;
			driftTrackingEnabled?: boolean;
			driftAddOnCancelAtPeriodEnd?: boolean;
			status: string;
		};
	}

	interface PlanOption {
		plan: string;
		name: string;
		current: boolean;
		priceId?: string;
		contactSales: boolean;
	}

	interface CreditPack {
		id: string;
		credits: number;
		priceId: string;
		label: string;
	}

	let loading = $state(true);
	let error = $state<string | null>(null);
	let billing = $state<BillingStatus["billing"] | null>(null);
	let plans = $state<PlanOption[]>([]);
	let creditPacks = $state<CreditPack[]>([]);
	let creditPurchaseAllowed = $state(false);
	let stripeConfigured = $state(false);
	let showCancelConfirm = $state(false);
	let actionLoading = $state<string | null>(null);
	let actionError = $state<string | null>(null);

	const baseUrl = $derived(
		typeof window !== "undefined" ? window.location.origin : "",
	);
	const returnUrl = $derived(`${baseUrl}/app/settings/billing`);
	const successUrl = $derived(`${baseUrl}/app/settings/billing?success=1`);
	const cancelUrl = $derived(`${baseUrl}/app/settings/billing`);

	const nextBillingDate = $derived(
		billing?.currentPeriodEndsAt
			? new Date(billing.currentPeriodEndsAt).toLocaleDateString(undefined, {
					year: "numeric",
					month: "long",
					day: "numeric",
				})
			: null,
	);
	const planName = $derived(
		(billing?.plan ?? "free").charAt(0).toUpperCase() +
			(billing?.plan ?? "free").slice(1),
	);
	const isPaid = $derived(
		billing?.plan === "team" || billing?.plan === "platform",
	);
	const canUpgrade = $derived(
		stripeConfigured &&
			plans.some((p) => !p.current && p.priceId && !p.contactSales),
	);
	const canChangePlan = $derived(
		isPaid &&
			stripeConfigured &&
			plans.some((p) => !p.current && p.plan === "platform" && p.priceId),
	);

	async function fetchBilling() {
		const res = await fetch(`/api/orgs/${orgId}/billing`);
		if (!res.ok) {
			const data = (await res.json().catch(() => ({}))) as { error?: string };
			throw new Error(data.error ?? "Failed to load billing");
		}
		const data = (await res.json()) as BillingStatus;
		billing = data.billing;
	}

	async function fetchPlans() {
		const res = await fetch(`/api/orgs/${orgId}/billing/plans`);
		if (!res.ok) return;
		const data = (await res.json()) as { plans: PlanOption[] };
		plans = data.plans ?? [];
	}

	async function fetchCreditPacks() {
		const res = await fetch(`/api/orgs/${orgId}/billing/credit-packs`);
		if (!res.ok) return;
		const data = (await res.json()) as {
			creditPacks: CreditPack[];
			allowed: boolean;
		};
		creditPacks = data.creditPacks ?? [];
		creditPurchaseAllowed = data.allowed ?? false;
	}

	async function loadAll() {
		loading = true;
		error = null;
		try {
			await Promise.all([fetchBilling(), fetchPlans(), fetchCreditPacks()]);
			stripeConfigured = plans.some((p) => Boolean(p.priceId));
		} catch (e) {
			error = e instanceof Error ? e.message : "Failed to load billing";
		} finally {
			loading = false;
		}
	}

	async function openPortal() {
		actionLoading = "portal";
		actionError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/billing/portal`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ returnUrl }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? "Failed to open billing portal");
			}
			const data = (await res.json()) as { url: string };
			if (data.url) window.location.href = data.url;
		} catch (e) {
			actionError = e instanceof Error ? e.message : "Failed to open portal";
		} finally {
			actionLoading = null;
		}
	}

	async function startCheckout(
		mode: "subscription" | "one_time",
		payload: {
			plan?: string;
			packId?: string;
		},
	) {
		actionLoading = mode === "subscription" ? "checkout_plan" : "checkout_credits";
		actionError = null;
		try {
			const body: Record<string, string> = {
				mode: mode === "subscription" ? "subscription" : "one_time",
				successUrl,
				cancelUrl,
			};
			if (mode === "subscription" && payload.plan) {
				body.plan = payload.plan;
			}
			if (mode === "one_time" && payload.packId) {
				body.packId = payload.packId;
			}
			const res = await fetch(`/api/orgs/${orgId}/billing/checkout`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? "Failed to start checkout");
			}
			const data = (await res.json()) as { url: string };
			if (data.url) window.location.href = data.url;
		} catch (e) {
			actionError =
				e instanceof Error ? e.message : "Failed to start checkout";
		} finally {
			actionLoading = null;
		}
	}

	async function changePlan(plan: string) {
		actionLoading = "change_plan";
		actionError = null;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/billing/subscription/change-plan`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ plan }),
				},
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? "Failed to change plan");
			}
			await loadAll();
		} catch (e) {
			actionError =
				e instanceof Error ? e.message : "Failed to change plan";
		} finally {
			actionLoading = null;
		}
	}

	async function cancelSubscription() {
		actionLoading = "cancel";
		actionError = null;
		showCancelConfirm = false;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/billing/subscription/cancel`,
				{ method: "POST" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? "Failed to cancel subscription");
			}
			await loadAll();
		} catch (e) {
			actionError =
				e instanceof Error ? e.message : "Failed to cancel subscription";
		} finally {
			actionLoading = null;
		}
	}

	async function reactivateSubscription() {
		actionLoading = "reactivate";
		actionError = null;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/billing/subscription/reactivate`,
				{ method: "POST" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? "Failed to reactivate");
			}
			await loadAll();
		} catch (e) {
			actionError =
				e instanceof Error ? e.message : "Failed to reactivate";
		} finally {
			actionLoading = null;
		}
	}

	async function enableDrift() {
		actionLoading = "drift_enable";
		actionError = null;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/billing/add-ons/drift/enable`,
				{ method: "POST" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? "Failed to enable add-on");
			}
			await loadAll();
		} catch (e) {
			actionError =
				e instanceof Error ? e.message : "Failed to enable add-on";
		} finally {
			actionLoading = null;
		}
	}

	async function cancelDrift() {
		actionLoading = "drift_cancel";
		actionError = null;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/billing/add-ons/drift/cancel`,
				{ method: "POST" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(data.error ?? "Failed to cancel add-on");
			}
			await loadAll();
		} catch (e) {
			actionError =
				e instanceof Error ? e.message : "Failed to cancel add-on";
		} finally {
			actionLoading = null;
		}
	}

	$effect(() => {
		if (orgId) loadAll();
	});
</script>

<div class="max-w-3xl space-y-6">
	{#if loading}
		<div class="card">
			<div class="card-body">
				<p class="text-slate-500 dark:text-slate-400">Loading billing…</p>
			</div>
		</div>
	{:else if error}
		<div class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4">
			<p class="text-sm text-amber-800 dark:text-amber-200">{error}</p>
			<button
				type="button"
				class="btn--secondary mt-3"
				onclick={() => loadAll()}
			>
				Retry
			</button>
		</div>
	{:else if billing}
		{#if actionError}
			<div
				class="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-4 mb-4"
				role="alert"
			>
				<p class="text-sm text-red-800 dark:text-red-200">{actionError}</p>
			</div>
		{/if}

		<!-- Current plan & credits -->
		<section class="card">
			<div class="card-header">
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
					Plan & credits
				</h2>
			</div>
			<div class="card-body space-y-4">
				<div class="flex flex-wrap items-center gap-4">
					<div>
						<p class="text-sm text-slate-500 dark:text-slate-400">
							Current plan
						</p>
						<p class="font-medium text-slate-900 dark:text-white">
							{planName}
						</p>
					</div>
					{#if nextBillingDate}
						<div>
							<p class="text-sm text-slate-500 dark:text-slate-400">
								{billing.cancelAtPeriodEnd ? "Access until" : "Next billing date"}
							</p>
							<p class="font-medium text-slate-900 dark:text-white">
								{nextBillingDate}
							</p>
						</div>
					{/if}
					<div>
						<p class="text-sm text-slate-500 dark:text-slate-400">
							Evaluation credits
						</p>
						<p class="font-medium text-slate-900 dark:text-white">
							{billing.creditBalance} remaining
						</p>
					</div>
				</div>
				<div class="flex flex-wrap gap-2">
					{#if canUpgrade && !isPaid}
						<button
							type="button"
							class="btn--primary"
							disabled={actionLoading !== null}
							onclick={() => startCheckout("subscription", { plan: "team" })}
						>
							{actionLoading === "checkout_plan" ? "Redirecting…" : "Upgrade"}
						</button>
					{/if}
					{#if canChangePlan && billing.plan === "team"}
						<button
							type="button"
							class="btn--secondary"
							disabled={actionLoading !== null}
							onclick={() => changePlan("platform")}
						>
							{actionLoading === "change_plan"
								? "Updating…"
								: "Change to Platform"}
						</button>
					{/if}
					{#if !stripeConfigured && isPaid}
						<span class="text-sm text-slate-500 dark:text-slate-400"
							>Billing is managed by your administrator.</span
						>
					{/if}
				</div>
			</div>
		</section>

		<!-- Payment method & invoices -->
		{#if stripeConfigured}
			<section class="card">
				<div class="card-header">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
						Payment & invoices
					</h2>
				</div>
				<div class="card-body space-y-4">
					<p class="text-sm text-slate-600 dark:text-slate-300">
						Update your payment method or view and download past invoices in the
						billing portal.
					</p>
					<button
						type="button"
						class="btn--secondary"
						disabled={actionLoading !== null}
						onclick={() => openPortal()}
					>
						{actionLoading === "portal"
							? "Opening…"
							: "Manage payment method & invoices"}
					</button>
				</div>
			</section>
		{/if}

		<!-- Cancel or re-subscribe -->
		{#if isPaid && billing.stripeSubscriptionId}
			<section class="card">
				<div class="card-header">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
						Subscription
					</h2>
				</div>
				<div class="card-body space-y-4">
					{#if billing.cancelAtPeriodEnd}
						<div
							class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4"
						>
							<p class="text-sm font-medium text-amber-800 dark:text-amber-200">
								Your subscription will not renew. You have access until {nextBillingDate}.
							</p>
							<button
								type="button"
								class="btn--primary mt-3"
								disabled={actionLoading !== null}
								onclick={() => reactivateSubscription()}
							>
								{actionLoading === "reactivate"
									? "Updating…"
									: "Re-subscribe"}
							</button>
						</div>
					{:else}
						<p class="text-sm text-slate-600 dark:text-slate-300">
							Cancel your subscription at the end of the current billing period.
							You will keep access until then.
						</p>
						<button
							type="button"
							class="btn--ghost text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400"
							disabled={actionLoading !== null}
							onclick={() => (showCancelConfirm = true)}
						>
							Cancel subscription
						</button>
					{/if}
				</div>
			</section>
		{/if}

		<!-- Add-ons: Drift -->
		{#if stripeConfigured && isPaid}
			<section class="card">
				<div class="card-header">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
						Add-ons
					</h2>
				</div>
				<div class="card-body space-y-4">
					<div
						class="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 dark:border-gray-700 p-4"
					>
						<div>
							<p class="font-medium text-slate-900 dark:text-white">
								Drift tracking
							</p>
							<p class="text-sm text-slate-500 dark:text-slate-400">
								Proactive drift monitoring and alerts.
							</p>
							{#if billing.driftTrackingEnabled}
								{#if billing.driftAddOnCancelAtPeriodEnd}
									<span class="badge--warning mt-2"
										>Cancelling at period end</span
									>
								{:else}
									<span class="badge--success mt-2">Active</span>
								{/if}
							{/if}
						</div>
						<div class="flex gap-2">
							{#if billing.driftTrackingEnabled && !billing.driftAddOnCancelAtPeriodEnd}
								<button
									type="button"
									class="btn--ghost text-sm"
									disabled={actionLoading !== null}
									onclick={() => cancelDrift()}
								>
									{actionLoading === "drift_cancel" ? "Updating…" : "Cancel add-on"}
								</button>
							{:else if !billing.driftTrackingEnabled || billing.driftAddOnCancelAtPeriodEnd}
								<button
									type="button"
									class="btn--secondary"
									disabled={actionLoading !== null}
									onclick={() => enableDrift()}
								>
									{actionLoading === "drift_enable"
										? "Enabling…"
										: "Enable"}
								</button>
							{/if}
						</div>
					</div>
				</div>
			</section>
		{/if}

		<!-- Credits: mock checkout (org admins) -->
		{#if canPurchaseCredits}
			<MockCreditPurchaseForm orgId={orgId} onPurchased={loadAll} />
		{:else}
			<section class="card">
				<div class="card-header">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
						Purchase credits
					</h2>
				</div>
				<div class="card-body">
					<p class="text-sm text-slate-500 dark:text-slate-400">
						Only organization admins can purchase evaluation credits. Contact your
						org admin if you need more credits.
					</p>
				</div>
			</section>
		{/if}

		<!-- Credits: Stripe checkout (when configured) -->
		{#if canPurchaseCredits && stripeConfigured}
			<section class="card">
				<div class="card-header">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
						Purchase credits (Stripe)
					</h2>
				</div>
				<div class="card-body space-y-4">
					{#if creditPurchaseAllowed && creditPacks.length > 0}
						<p class="text-sm text-slate-600 dark:text-slate-300">
							Buy evaluation credits via Stripe checkout.
						</p>
						<div class="flex flex-wrap gap-2">
							{#each creditPacks as pack}
								<button
									type="button"
									class="btn--secondary"
									disabled={actionLoading !== null}
									onclick={() =>
										startCheckout("one_time", { packId: pack.id })}
								>
									{actionLoading === "checkout_credits"
										? "Redirecting…"
										: `${pack.label} — Buy`}
								</button>
							{/each}
						</div>
					{:else}
						<p class="text-sm text-slate-500 dark:text-slate-400">
							{creditPurchaseAllowed
								? "No credit packs available."
								: "Upgrade to a paid plan to purchase evaluation credits via Stripe."}
						</p>
					{/if}
				</div>
			</section>
		{/if}
	{/if}
</div>

<!-- Cancel subscription confirm modal -->
{#if showCancelConfirm}
	<div
		class="modal"
		role="dialog"
		aria-modal="true"
		aria-labelledby="cancel-modal-title"
		onclick={() => (showCancelConfirm = false)}
	>
		<div
			class="modal-panel mx-4"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
		>
			<div class="modal-header">
				<h2 id="cancel-modal-title" class="text-lg font-semibold text-slate-900 dark:text-white">
					Cancel subscription
				</h2>
				<button
					type="button"
					class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded p-1"
					aria-label="Close"
					onclick={() => (showCancelConfirm = false)}
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
			<div class="modal-body">
				<p class="text-slate-600 dark:text-slate-300">
					Your subscription will not renew. You will keep access until the end of
					your current billing period ({nextBillingDate ?? "—"}). After that,
					your plan will revert to Free.
				</p>
			</div>
			<div class="modal-footer">
				<button
					type="button"
					class="btn--secondary"
					onclick={() => (showCancelConfirm = false)}
				>
					Keep subscription
				</button>
				<button
					type="button"
					class="btn--danger"
					disabled={actionLoading !== null}
					onclick={() => cancelSubscription()}
				>
					{actionLoading === "cancel" ? "Cancelling…" : "Cancel subscription"}
				</button>
			</div>
		</div>
	</div>
{/if}
