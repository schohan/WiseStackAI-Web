<script lang="ts">
	import {
		MOCK_CREDIT_PACKS,
		type MockCreditPack,
	} from "../../lib/modules/billing/mock-credit-packs";

	interface Props {
		orgId: string;
		/** Called after credits are added so parent can refresh balance. */
		onPurchased?: () => void | Promise<void>;
	}

	let { orgId, onPurchased }: Props = $props();

	let selectedPackId = $state(MOCK_CREDIT_PACKS[0]?.id ?? "100");
	let cardholderName = $state("");
	let cardNumber = $state("");
	let expiry = $state("");
	let cvc = $state("");
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let success = $state<{ added: number; balance: number } | null>(null);

	const selectedPack = $derived(
		MOCK_CREDIT_PACKS.find((p) => p.id === selectedPackId) ?? MOCK_CREDIT_PACKS[0],
	);

	function formatUsd(amount: number): string {
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: "USD",
			maximumFractionDigits: 0,
		}).format(amount);
	}

	function formatCardNumber(value: string): string {
		const digits = value.replace(/\D/g, "").slice(0, 16);
		return digits.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
	}

	function formatExpiry(value: string): string {
		const digits = value.replace(/\D/g, "").slice(0, 4);
		if (digits.length <= 2) return digits;
		return `${digits.slice(0, 2)}/${digits.slice(2)}`;
	}

	function validateForm(): string | null {
		if (!selectedPack) return "Select a credit pack.";
		if (cardholderName.trim().length < 2) {
			return "Enter the name on the card.";
		}
		const digits = cardNumber.replace(/\D/g, "");
		if (digits.length < 15) {
			return "Enter a valid card number.";
		}
		if (!/^\d{2}\/\d{2}$/.test(expiry.trim())) {
			return "Enter expiry as MM/YY.";
		}
		if (cvc.replace(/\D/g, "").length < 3) {
			return "Enter a valid security code.";
		}
		return null;
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		error = null;
		const validationError = validateForm();
		if (validationError) {
			error = validationError;
			return;
		}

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
				throw new Error(data.error ?? "Payment could not be completed");
			}
			success = {
				added: data.added ?? selectedPack?.credits ?? 0,
				balance: data.balance ?? 0,
			};
			cardNumber = "";
			expiry = "";
			cvc = "";
			await onPurchased?.();
		} catch (e) {
			error = e instanceof Error ? e.message : "Payment could not be completed";
		} finally {
			submitting = false;
		}
	}

	function selectPack(pack: MockCreditPack) {
		selectedPackId = pack.id;
		success = null;
	}
</script>

<section class="card" aria-labelledby="mock-purchase-heading">
	<div class="card-header">
		<h2
			id="mock-purchase-heading"
			class="text-lg font-semibold text-slate-900 dark:text-white"
		>
			Buy evaluation credits
		</h2>
	</div>
	<div class="card-body space-y-5">
		<div
			class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3"
			role="status"
		>
			<p class="text-sm text-amber-900 dark:text-amber-100">
				<strong class="font-medium">Demo checkout.</strong> This form simulates payment
				and adds credits immediately. No card is charged.
			</p>
		</div>

		{#if success}
			<div
				class="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3"
				role="status"
			>
				<p class="text-sm font-medium text-emerald-900 dark:text-emerald-100">
					Payment successful — {success.added.toLocaleString()} credits added.
				</p>
				<p class="text-sm text-emerald-800 dark:text-emerald-200 mt-1">
					New balance: {success.balance.toLocaleString()} credits.
				</p>
			</div>
		{/if}

		{#if error}
			<div
				class="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3"
				role="alert"
			>
				<p class="text-sm text-red-800 dark:text-red-200">{error}</p>
			</div>
		{/if}

		<form class="space-y-5" onsubmit={handleSubmit}>
			<fieldset class="space-y-3">
				<legend class="form-label">Credit pack</legend>
				<div class="grid gap-2 sm:grid-cols-3">
					{#each MOCK_CREDIT_PACKS as pack (pack.id)}
						<button
							type="button"
							class="rounded-lg border p-4 text-left transition-colors
								{selectedPackId === pack.id
								? 'border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-950/40'
								: 'border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600'}"
							aria-pressed={selectedPackId === pack.id}
							onclick={() => selectPack(pack)}
						>
							<p class="font-medium text-slate-900 dark:text-white">{pack.label}</p>
							<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
								{formatUsd(pack.priceUsd)}
							</p>
						</button>
					{/each}
				</div>
			</fieldset>

			<div class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-4">
				<p class="text-sm font-medium text-slate-900 dark:text-white">Payment details</p>

				<div class="form-group">
					<label class="form-label" for="mock-cardholder">Name on card</label>
					<input
						id="mock-cardholder"
						class="form-input"
						type="text"
						autocomplete="cc-name"
						placeholder="Jane Doe"
						bind:value={cardholderName}
						disabled={submitting}
					/>
				</div>

				<div class="form-group">
					<label class="form-label" for="mock-card-number">Card number</label>
					<input
						id="mock-card-number"
						class="form-input font-mono"
						type="text"
						inputmode="numeric"
						autocomplete="cc-number"
						placeholder="4242 4242 4242 4242"
						value={cardNumber}
						disabled={submitting}
						oninput={(e) => {
							cardNumber = formatCardNumber(e.currentTarget.value);
						}}
					/>
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div class="form-group">
						<label class="form-label" for="mock-expiry">Expiry</label>
						<input
							id="mock-expiry"
							class="form-input font-mono"
							type="text"
							inputmode="numeric"
							autocomplete="cc-exp"
							placeholder="MM/YY"
							value={expiry}
							disabled={submitting}
							oninput={(e) => {
								expiry = formatExpiry(e.currentTarget.value);
							}}
						/>
					</div>
					<div class="form-group">
						<label class="form-label" for="mock-cvc">Security code</label>
						<input
							id="mock-cvc"
							class="form-input font-mono"
							type="text"
							inputmode="numeric"
							autocomplete="cc-csc"
							placeholder="123"
							maxlength={4}
							bind:value={cvc}
							disabled={submitting}
						/>
					</div>
				</div>
			</div>

			<div
				class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-gray-700 pt-4"
			>
				<p class="text-sm text-slate-600 dark:text-slate-300">
					Total due today:
					<span class="font-semibold text-slate-900 dark:text-white">
						{selectedPack ? formatUsd(selectedPack.priceUsd) : "—"}
					</span>
				</p>
				<button type="submit" class="btn--primary" disabled={submitting}>
					{submitting ? "Processing…" : "Complete purchase"}
				</button>
			</div>
		</form>
	</div>
</section>
