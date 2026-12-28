<script lang="ts">
	/** What the organization bought: credits, plan payments and changes. */
	import { billingRequest } from "../../lib/features/billing/workflows/accounts/billing-client";
	import type {
		CommerceEventKind,
		CommercePaymentStatus,
		PaymentReversal,
	} from "../../lib/features/billing/workflows/accounts/commerce-event.schema";
	import { getPlanDisplayName } from "../../lib/features/billing/workflows/accounts/plan-config";

	interface Purchase {
		id: string;
		kind: CommerceEventKind;
		paymentStatus: CommercePaymentStatus;
		automatic: boolean;
		creditsAdded: number;
		amountCents: number | null;
		currency: string | null;
		refundedCents: number;
		creditsRemoved: number;
		dispute: PaymentReversal["dispute"];
		planFrom: string | null;
		planTo: string | null;
		createdAt: string;
	}

	interface Props {
		orgId: string;
		/** The list loads again when this changes. */
		version: unknown;
	}

	let { orgId, version }: Props = $props();

	const PAGE_SIZE = 10;

	/** Only what isn't plain from the amount. */
	const STATUS: Partial<Record<CommercePaymentStatus, { label: string; badge: string }>> = {
		paid: { label: "Paid", badge: "badge--success" },
		failed: { label: "Failed", badge: "badge--danger" },
		simulated: { label: "Simulated", badge: "badge--neutral" },
	};

	function statusOf({ paymentStatus, dispute, refundedCents, amountCents }: Purchase) {
		if (dispute === "open" || dispute === "lost") return { label: "Disputed", badge: "badge--warning" };
		if (refundedCents === 0) return STATUS[paymentStatus];
		return { label: refundedCents >= (amountCents ?? 0) ? "Refunded" : "Partly refunded", badge: "badge--neutral" };
	}

	let purchases = $state<Purchase[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state<string | null>(null);

	function describe({ kind, automatic, planFrom, planTo, creditsAdded }: Purchase): string {
		const plan = getPlanDisplayName(planTo ?? "free");
		switch (kind) {
			case "credit_purchase":
				return automatic ? "Credit pack, auto top-off" : "Credit pack";
			case "subscription_renewal":
				return `${plan} plan, monthly renewal`;
			case "admin_grant":
				return "Credits added by WiseStackAI";
			case "admin_adjustment":
				return "Credits removed by WiseStackAI";
			case "payment_failed":
				return "Plan payment";
			case "plan_change":
				if (creditsAdded > 0 && (!planFrom || planFrom === planTo)) return `${plan} plan`;
				return planFrom ? `${getPlanDisplayName(planFrom)} to ${plan}` : `${plan} plan`;
		}
	}

	function money(cents: number | null, currency: string | null): string {
		if (!cents) return "—";
		return new Intl.NumberFormat(undefined, { style: "currency", currency: currency ?? "usd" }).format(cents / 100);
	}

	let latest = 0;
	async function load(offset: number) {
		const request = ++latest;
		loading = true;
		error = null;
		try {
			const page = await billingRequest<{ purchases: Purchase[]; total: number }>(
				orgId,
				`/purchases?limit=${PAGE_SIZE}&offset=${offset}`,
				"Could not load the purchase history",
			);
			if (request !== latest) return;
			purchases = offset ? [...purchases, ...page.purchases] : page.purchases;
			total = page.total;
		} catch (e) {
			if (request === latest) error = e instanceof Error ? e.message : "Could not load the purchase history";
		} finally {
			if (request === latest) loading = false;
		}
	}

	$effect(() => {
		void version;
		void load(0);
	});
</script>

<section class="card" aria-labelledby="purchases-title">
	<div class="card-header">
		<h2 id="purchases-title" class="section-title">Purchase history</h2>
	</div>
	{#if purchases.length > 0}
		<ul class="divide-y divide-line">
			{#each purchases as purchase (purchase.id)}
				{@const status = statusOf(purchase)}
				<li class="flex items-start justify-between gap-4 px-4 py-3 text-sm sm:px-5">
					<div class="min-w-0">
						<p class="font-medium text-ink">{describe(purchase)}</p>
						<p class="text-ink-muted">
							{new Date(purchase.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
							{#if purchase.creditsAdded > 0 && purchase.paymentStatus !== "failed"}
								· +{purchase.creditsAdded.toLocaleString()} credits
							{:else if purchase.creditsAdded < 0}
								· −{Math.abs(purchase.creditsAdded).toLocaleString()} credits
							{/if}
						</p>
						{#if purchase.refundedCents > 0 || purchase.creditsRemoved > 0}
							<p class="text-ink-muted">
								{[
									purchase.refundedCents > 0 && `${money(purchase.refundedCents, purchase.currency)} refunded`,
									purchase.creditsRemoved > 0 && `${purchase.creditsRemoved.toLocaleString()} credits taken back`,
								]
									.filter(Boolean)
									.join(" · ")}
							</p>
						{/if}
					</div>
					<div class="flex shrink-0 items-center gap-3">
						{#if status}<span class="badge {status.badge}">{status.label}</span>{/if}
						<span class="tabular-nums text-ink">{money(purchase.amountCents, purchase.currency)}</span>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
	{#if error || loading || purchases.length === 0 || purchases.length < total}
		<div class="card-body">
			{#if error}
				<p class="text-error" role="alert">{error}</p>
				<button type="button" class="btn btn--secondary btn--sm mt-3" onclick={() => load(0)}>Retry</button>
			{:else if purchases.length < total}
				<button
					type="button"
					class="btn btn--secondary btn--sm"
					aria-busy={loading}
					disabled={loading}
					onclick={() => load(purchases.length)}
				>
					Show more
				</button>
			{:else if loading && purchases.length === 0}
				<p class="text-sm text-ink-muted">Loading purchases…</p>
			{:else if purchases.length === 0}
				<p class="text-sm text-ink-muted">Nothing yet. Purchases and plan payments are listed here.</p>
			{/if}
		</div>
	{/if}
</section>
