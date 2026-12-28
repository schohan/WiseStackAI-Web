<script lang="ts">
	/** Buy a credit pack by itself when the balance runs low, with the card saved in Stripe. */
	import { onMount } from "svelte";
	import {
		autoTopOffConsent,
		autoTopOffProblem,
		type AutoTopOffPause,
		type AutoTopOffView,
	} from "../../lib/features/billing/workflows/accounts/auto-top-off-settings";
	import { BILLING_PAGE, billingRequest, confirmWithStripe } from "../../lib/features/billing/workflows/accounts/billing-client";
	import { CREDIT_PACKS, creditPackLabel, getCreditPack } from "../../lib/features/billing/workflows/accounts/catalog";

	interface Props {
		orgId: string;
		balance: number;
		/** Credits may have been bought: read the balance again. */
		onchanged: () => void | Promise<void>;
	}

	let { orgId, balance, onchanged }: Props = $props();

	const PAUSED: Record<AutoTopOffPause, string> = {
		declined: "your card was declined",
		needs_approval: "your bank wants you to approve the payment",
		no_card: "there is no saved card",
		disputed: "a payment was disputed with your bank",
		refunded: "a purchase was refunded",
		unsupported_card: "cards issued in India can't be charged automatically. Use a card from another country, or buy credits yourself",
		refused: "the payment service refused the charge. Try another card, or contact support",
	};

	let view = $state<AutoTopOffView | null>(null);
	let editing = $state(false);
	let loadError = $state<string | null>(null);
	let error = $state<string | null>(null);
	let busy = $state<"save" | "card" | "off" | null>(null);
	/** Back from Stripe with a new card, before Stripe has told the app. */
	let savingCard = $state(false);

	let packId = $state<string>(CREDIT_PACKS[0].id);
	let threshold = $state<number | null>(500);
	let monthlyLimitUsd = $state<number | null>(100);
	let agreed = $state(false);

	const pack = $derived(getCreditPack(packId) ?? CREDIT_PACKS[0]);
	const choice = $derived({ packId, threshold: threshold ?? NaN, monthlyLimitUsd: monthlyLimitUsd ?? NaN });
	const problem = $derived(autoTopOffProblem(choice));
	const saved = $derived(view?.settings ?? null);
	const savedPack = $derived(saved && getCreditPack(saved.packId));
	const isOn = $derived(Boolean(saved?.enabled));
	const limitReached = $derived(
		Boolean(view && saved && savedPack && view.spentThisMonthUsd + savedPack.priceUsd > saved.monthlyLimitUsd),
	);
	const cardName = $derived(view?.card ? `${brandName(view.card.brand)} ending ${view.card.last4}` : null);

	function brandName(brand: string): string {
		return brand === "amex" ? "American Express" : brand.charAt(0).toUpperCase() + brand.slice(1);
	}

	function usd(amount: number): string {
		return `$${amount.toLocaleString("en-US")}`;
	}

	// The agreement names the amounts, so changing one needs a new tick.
	$effect(() => {
		void [packId, threshold, monthlyLimitUsd];
		agreed = false;
	});

	async function load() {
		loadError = null;
		try {
			view = await billingRequest<AutoTopOffView>(orgId, "/auto-top-off", "Could not load auto top-off");
			if (view.settings && !editing) {
				({ packId, threshold, monthlyLimitUsd } = view.settings);
			}
		} catch (e) {
			loadError = e instanceof Error ? e.message : "Could not load auto top-off";
		}
	}

	async function send(kind: "save" | "card" | "off", body: Record<string, unknown>) {
		if (busy) return;
		busy = kind;
		error = null;
		try {
			const result = await billingRequest<{ status: string; url?: string }>(
				orgId,
				"/auto-top-off",
				"Could not save auto top-off",
				body,
				"PUT",
			);
			if (result.url) {
				// Stays busy while the browser leaves for Stripe.
				window.location.assign(result.url);
				return;
			}
			editing = false;
			await load();
			// A balance that is already low is topped up at once, by a worker.
			if (result.status === "on" && threshold !== null && balance <= threshold) {
				setTimeout(() => void onchanged(), 6000);
			}
		} catch (e) {
			error = e instanceof Error ? e.message : "Could not save auto top-off";
		}
		busy = null;
	}

	function turnOn(newCard: boolean) {
		void send(newCard ? "card" : "save", {
			enabled: true,
			...choice,
			agreed,
			newCard,
			returnUrl: `${window.location.origin}${BILLING_PAGE}`,
		});
	}

	onMount(async () => {
		const url = new URL(window.location.href);
		const cardSaved = url.searchParams.get("card") === "saved";
		if (cardSaved) {
			url.searchParams.delete("card");
			window.history.replaceState(window.history.state, "", url);
		}
		await load();
		savingCard = cardSaved && Boolean(view?.awaitingCard);
		for (let attempt = 0; attempt < 15 && savingCard; attempt++) {
			await new Promise((resolve) => setTimeout(resolve, 2000));
			// Stripe hasn't told the app after 6 seconds, so ask it.
			if (attempt === 2) await confirmWithStripe(orgId);
			await load();
			if (!view?.awaitingCard) {
				savingCard = false;
				if (saved && balance <= saved.threshold) setTimeout(() => void onchanged(), 6000);
			}
		}
		savingCard = false;
	});
</script>

<svelte:window onpageshow={(e) => e.persisted && (busy = null)} />

<section class="card" id="auto-top-off" aria-labelledby="auto-top-off-title">
	<div class="card-header flex items-start justify-between gap-3">
		<div>
			<h2 id="auto-top-off-title" class="section-title">Auto top-off</h2>
			<p class="card-lede">Buy a credit pack automatically when your balance runs low, so work doesn't stop.</p>
		</div>
		{#if view}
			<span class="badge shrink-0 {isOn ? (view.paused ? 'badge--warning' : 'badge--success') : 'badge--neutral'}">
				{isOn ? (view.paused ? "Paused" : "On") : "Off"}
			</span>
		{/if}
	</div>
	<div class="card-body space-y-4">
		{#if loadError}
			<p class="text-error" role="alert">{loadError}</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={load}>Retry</button>
		{:else if !view}
			<p class="text-sm text-ink-muted">Loading…</p>
		{:else}
			{#if savingCard}
				<p class="notice notice--info" role="status">Saving your card. This usually takes a few seconds…</p>
			{:else if isOn && view.paused}
				<p class="notice notice--warning" role="alert">
					Auto top-off is paused because {PAUSED[view.paused]}. Nothing is charged until you turn it on again
					{view.card ? "with this card or another one" : "with a card"}.
				</p>
			{:else if isOn && limitReached}
				<p class="notice notice--warning" role="status">
					Another pack would go over this month's limit, so auto top-off waits until next month. Raise the limit to
					start again now.
				</p>
			{:else if view.awaitingCard}
				<p class="notice notice--info" role="status">Auto top-off is off until you add a card.</p>
			{/if}

			{#if isOn && saved && savedPack && !view.paused && !editing}
				<dl class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
					<div>
						<dt class="text-ink-muted">Buys</dt>
						<dd class="text-ink">{creditPackLabel(savedPack)}</dd>
					</div>
					<div>
						<dt class="text-ink-muted">When the balance is</dt>
						<dd class="text-ink">{saved.threshold.toLocaleString()} credits or less</dd>
					</div>
					<div>
						<dt class="text-ink-muted">Charged this month</dt>
						<dd class="text-ink">{usd(view.spentThisMonthUsd)} of {usd(saved.monthlyLimitUsd)}</dd>
					</div>
					<div>
						<dt class="text-ink-muted">Card</dt>
						<dd class="text-ink">{cardName ?? "None saved"}</dd>
					</div>
				</dl>
				{#if error}<p class="text-error" role="alert">{error}</p>{/if}
				<div class="flex flex-wrap gap-2">
					<button type="button" class="btn btn--secondary btn--sm" disabled={busy !== null} onclick={() => (editing = true)}>
						Change
					</button>
					<button
						type="button"
						class="btn btn--secondary btn--sm"
						aria-busy={busy === "off"}
						disabled={busy !== null}
						onclick={() => send("off", { enabled: false })}
					>
						Turn off
					</button>
				</div>
			{:else if !savingCard}
				<form
					class="space-y-4"
					onsubmit={(e) => {
						e.preventDefault();
						turnOn(false);
					}}
				>
					<div class="grid gap-4 sm:grid-cols-3">
						<div class="form-group">
							<label class="form-label" for="top-off-pack">Buy</label>
							<select id="top-off-pack" class="form-select" bind:value={packId}>
								{#each CREDIT_PACKS as option (option.id)}
									<option value={option.id}>{creditPackLabel(option)}</option>
								{/each}
							</select>
						</div>
						<div class="form-group">
							<label class="form-label" for="top-off-threshold">When credits reach</label>
							<input id="top-off-threshold" class="form-input" type="number" min="0" step="1" required bind:value={threshold} />
						</div>
						<div class="form-group">
							<label class="form-label" for="top-off-limit">Monthly limit ($)</label>
							<input id="top-off-limit" class="form-input" type="number" min="1" step="1" required bind:value={monthlyLimitUsd} />
						</div>
					</div>
					{#if problem}
						<p class="text-error" role="status">{problem}</p>
					{:else}
						<label class="flex items-start gap-2 text-sm text-ink">
							<input type="checkbox" class="mt-0.5 shrink-0" bind:checked={agreed} />
							<span>{autoTopOffConsent(choice, pack)}</span>
						</label>
					{/if}
					{#if error}<p class="text-error" role="alert">{error}</p>{/if}
					<div class="flex flex-wrap gap-2">
						<button
							type="submit"
							class="btn btn--primary btn--sm"
							aria-busy={busy === "save"}
							disabled={busy !== null || !agreed || problem !== null}
						>
							{cardName ? (isOn && !view.paused ? "Save" : `Turn on with ${cardName}`) : "Add a card and turn on"}
						</button>
						{#if cardName}
							<button
								type="button"
								class="btn btn--secondary btn--sm"
								aria-busy={busy === "card"}
								disabled={busy !== null || !agreed || problem !== null}
								onclick={() => turnOn(true)}
							>
								Use another card
							</button>
						{/if}
						{#if editing}
							<button type="button" class="btn btn--ghost btn--sm" disabled={busy !== null} onclick={() => { editing = false; void load(); }}>
								Cancel
							</button>
						{:else if isOn}
							<button type="button" class="btn btn--ghost btn--sm" aria-busy={busy === "off"} disabled={busy !== null} onclick={() => send("off", { enabled: false })}>
								Turn off
							</button>
						{/if}
					</div>
				</form>
			{/if}
		{/if}
	</div>
</section>
