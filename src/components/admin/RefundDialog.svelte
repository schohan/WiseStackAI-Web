<script lang="ts">
	/** Refund a purchase through Stripe. It suggests only the part whose credits haven't been used. */
	import { onMount } from "svelte";
	import type { RefundQuote } from "../../lib/features/billing/workflows/accounts/stripe-reversals";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";

	interface Props {
		orgId: string;
		purchaseId: string;
		onclose: () => void;
		onrefunded: () => void;
	}

	let { orgId, purchaseId, onclose, onrefunded }: Props = $props();

	const DAY_MS = 24 * 60 * 60 * 1000;
	/** Unused pack credits are refundable for this long. */
	const POLICY_DAYS = 14;

	let open = $state(true);
	let quote = $state<RefundQuote | null>(null);
	let amount = $state<number | null>(null);
	let endPlan = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);

	const amountCents = $derived(Math.round((amount ?? 0) * 100));
	const valid = $derived(Boolean(quote && amountCents > 0 && amountCents <= quote.refundableCents));
	const creditsRemoved = $derived(quote && valid ? Math.round((quote.credits * amountCents) / quote.refundableCents) : 0);
	const balanceAfter = $derived(quote ? quote.balance - creditsRemoved : 0);
	const ageDays = $derived(quote ? Math.floor((Date.now() - new Date(quote.purchasedAt).getTime()) / DAY_MS) : 0);

	function money(cents: number): string {
		return new Intl.NumberFormat(undefined, { style: "currency", currency: quote?.currency ?? "usd" }).format(cents / 100);
	}

	async function call<T>(query: string, init?: RequestInit): Promise<T> {
		const res = await fetch(`/api/admin/billing/${orgId}/refunds${query}`, { credentials: "include", ...init });
		const data = (await res.json().catch(() => ({}))) as T & { error?: string };
		if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
		return data;
	}

	onMount(async () => {
		try {
			quote = await call<RefundQuote>(`?purchase=${purchaseId}`);
			amount = quote.suggestedCents / 100;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load this purchase";
		}
	});

	async function refund() {
		if (busy || !quote) return;
		if (!valid) {
			error = `Enter an amount from ${money(1)} to ${money(quote.refundableCents)}.`;
			return;
		}
		busy = true;
		error = null;
		try {
			await call("", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ purchaseId, amountCents, revision: quote.revision, requestId: quote.requestId, endPlan }),
			});
			onrefunded();
		} catch (err) {
			error = err instanceof Error ? err.message : "The refund didn't go through";
		} finally {
			busy = false;
		}
	}

	$effect(() => {
		if (!open) onclose();
	});
</script>

<ConfirmDialog
	bind:open
	title="Refund this purchase?"
	confirmLabel={valid ? `Refund ${money(amountCents)}` : "Refund"}
	tone="danger"
	{busy}
	onconfirm={refund}
>
	{#if quote}
		<div class="space-y-3">
			<div class="form-group">
				<label class="form-label" for="refund-amount">Amount ({quote.currency.toUpperCase()})</label>
				<input
					id="refund-amount"
					class="form-input"
					type="number"
					min="0.01"
					max={quote.refundableCents / 100}
					step="0.01"
					bind:value={amount}
				/>
				<p class="mt-1 text-xs">
					Unused part: {money(quote.suggestedCents)}. Most you can refund: {money(quote.refundableCents)}.
				</p>
			</div>
			<p>
				Takes back {creditsRemoved.toLocaleString()} credits. Their balance goes from {quote.balance.toLocaleString()} to
				{balanceAfter.toLocaleString()}.
				{#if balanceAfter < 0}New runs wait until they buy more.{/if}
			</p>
			{#if quote.pausesAutoTopOff}
				<p>Pauses their auto top-off, so this doesn't charge their card again. They can turn it back on in Billing.</p>
			{/if}
			{#if ageDays > POLICY_DAYS}
				<p>Bought {ageDays} days ago. The policy covers unused pack credits for {POLICY_DAYS} days.</p>
			{/if}
			{#if quote.canEndPlan}
				<label class="flex items-start gap-2 text-ink">
					<input type="checkbox" class="mt-0.5 shrink-0" bind:checked={endPlan} />
					<span>Also end the plan now. Otherwise it runs on and renews.</span>
				</label>
			{/if}
			<p>The money goes back to the customer's card in 5 to 10 days. Stripe keeps its fee.</p>
		</div>
	{:else if !error}
		<p>Loading…</p>
	{/if}
	{#if error}<p class="text-error mt-3" role="alert">{error}</p>{/if}
</ConfirmDialog>
