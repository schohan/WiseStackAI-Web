<script lang="ts">
	/** Buy a credit pack through Stripe. */
	import { openCheckout } from "../../lib/features/billing/workflows/accounts/billing-client";
	import { CREDIT_PACKS } from "../../lib/features/billing/workflows/accounts/catalog";

	let { orgId }: { orgId: string } = $props();

	let buying = $state<string | null>(null);
	let error = $state<string | null>(null);

	async function buy(packId: string) {
		if (buying) return;
		buying = packId;
		error = null;
		try {
			// Stays busy while the browser leaves for Stripe.
			await openCheckout(orgId, { mode: "one_time", packId });
		} catch (e) {
			error = e instanceof Error ? e.message : "Could not open the payment page";
			buying = null;
		}
	}
</script>

<svelte:window onpageshow={(e) => e.persisted && (buying = null)} />

<section class="card" id="buy-credits" aria-labelledby="buy-credits-title">
	<div class="card-header">
		<h2 id="buy-credits-title" class="section-title">Buy credits</h2>
		<p class="card-lede">
			Pay once, on any plan. 1 credit costs 1¢. Credits you haven't used can be refunded for 14 days.
		</p>
	</div>
	<div class="card-body space-y-4">
		{#if error}<p class="notice notice--danger" role="alert">{error}</p>{/if}
		<ul class="grid gap-3 sm:grid-cols-3">
			{#each CREDIT_PACKS as pack (pack.id)}
				<li class="flex items-center justify-between gap-3 rounded-lg border border-line p-4 sm:flex-col sm:items-start">
					<div>
						<h3 class="font-medium tabular-nums text-ink">{pack.credits.toLocaleString()} credits</h3>
						<p class="text-sm tabular-nums text-ink-muted">${pack.priceUsd.toLocaleString("en-US")}</p>
					</div>
					<button
						type="button"
						class="btn btn--secondary btn--sm"
						aria-label="Buy {pack.credits.toLocaleString()} credits"
						aria-busy={buying === pack.id}
						disabled={buying !== null}
						onclick={() => buy(pack.id)}
					>
						Buy
					</button>
				</li>
			{/each}
		</ul>
	</div>
</section>
