<script lang="ts">
	import { publishCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { MOCK_CREDIT_PACKS } from "../../lib/features/billing/workflows/accounts/mock-credit-packs";

	interface Props {
		orgId: string;
		onPurchased?: () => void | Promise<void>;
	}

	let { orgId, onPurchased }: Props = $props();

	let selectedPackId = $state(MOCK_CREDIT_PACKS[0]?.id ?? "20k");
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);

	const selectedPack = $derived(
		MOCK_CREDIT_PACKS.find((p) => p.id === selectedPackId) ?? MOCK_CREDIT_PACKS[0],
	);

	async function purchase() {
		error = null;
		success = null;
		submitting = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/billing/mock-purchase`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ packId: selectedPackId }),
			});
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				added?: number;
				balance?: number;
			};
			if (!res.ok) {
				throw new Error(data.error ?? "Purchase failed");
			}
			success = `Added ${(data.added ?? 0).toLocaleString()} credits. Balance: ${(data.balance ?? 0).toLocaleString()}.`;
			if (typeof data.balance === "number") publishCreditBalance(data.balance);
			await onPurchased?.();
		} catch (e) {
			error = e instanceof Error ? e.message : "Purchase failed";
		} finally {
			submitting = false;
		}
	}
</script>

<section class="card" id="buy-credits">
	<div class="card-header">
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Buy credits</h2>
		<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
			Credit usage varies by model and benchmark settings. Choose a pack to add to your balance.
		</p>
	</div>
	<div class="card-body space-y-4">
		<div
			class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-100"
			role="status"
		>
			<strong class="font-medium">Demo checkout.</strong> No payment is processed.
		</div>

		{#if success}
			<p class="text-sm text-emerald-700 dark:text-emerald-300" role="status">{success}</p>
		{/if}
		{#if error}
			<p class="text-sm text-red-700 dark:text-red-300" role="alert">{error}</p>
		{/if}

		<div class="grid gap-2 sm:grid-cols-3">
			{#each MOCK_CREDIT_PACKS as pack (pack.id)}
				<button
					type="button"
					class="rounded-lg border p-4 text-left transition-colors
						{selectedPackId === pack.id
						? 'border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-950/40'
						: 'border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600'}"
					aria-pressed={selectedPackId === pack.id}
					onclick={() => {
						selectedPackId = pack.id;
						success = null;
					}}
				>
					<p class="font-medium text-slate-900 dark:text-white">{pack.label}</p>
				</button>
			{/each}
		</div>

		<button aria-busy={submitting} type="button" class="btn--primary" disabled={submitting} onclick={purchase}>
			{submitting ? "Processing…" : `Purchase ${selectedPack?.label ?? "pack"}`}
		</button>
	</div>
</section>
