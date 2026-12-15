<script lang="ts">
	import { untrack } from "svelte";
	import BillingHelpPanel from "./BillingHelpPanel.svelte";
	import MockCreditPurchaseForm from "./MockCreditPurchaseForm.svelte";
	import MockPlanChangeForm from "./MockPlanChangeForm.svelte";
	import { formatTierLimit } from "../../lib/features/billing/workflows/accounts/plan-tiers";
	import { getPlanDisplayName } from "../../lib/features/billing/workflows/accounts/plan-config";
	import { formatBillingApiError } from "../../lib/features/billing/workflows/accounts/api-errors";
	import { publishCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { MOCK_CREDIT_PACKS } from "../../lib/features/billing/workflows/accounts/mock-credit-packs";

	interface Props {
		orgId: string;
		canPurchaseCredits?: boolean;
		canManageBilling?: boolean;
		/** Simulated purchases, plan changes and auto top-off are allowed on this deployment. */
		mockPayments?: boolean;
	}

	let {
		orgId,
		canPurchaseCredits = false,
		canManageBilling = false,
		mockPayments = false,
	}: Props = $props();

	interface BillingSnapshot {
		plan: string;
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
	let autoTopOffPackId = $state(MOCK_CREDIT_PACKS[0]?.id ?? "20k");
	let savingAutoTopOff = $state(false);
	let autoTopOffMessage = $state<string | null>(null);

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

		if (typeof data.billing.creditBalance === "number") {
			publishCreditBalance(data.billing.creditBalance);
		}

		const topOff = data.billing.autoTopOff;
		autoTopOffEnabled = topOff?.enabled ?? false;
		autoTopOffThreshold = topOff?.threshold ?? 500;
		autoTopOffPackId = topOff?.packId ?? MOCK_CREDIT_PACKS[0]?.id ?? "20k";
	}

	async function loadAll() {
		const initialLoad = billing === null;
		if (initialLoad) loading = true;
		error = null;
		errorCode = null;
		try {
			await fetchBilling();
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
				publishCreditBalance(data.creditBalance);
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

	$effect(() => {
		if (!orgId) return;
		untrack(() => {
			void loadAll();
		});
	});
</script>

<div class="max-w-2xl space-y-6">
	{#if loading}
		<div class="card">
			<div class="card-body">
				<p class="text-slate-500 dark:text-slate-400">Loading billing…</p>
			</div>
		</div>
	{:else if errorCode === "BILLING_NOT_FOUND" && canManageBilling}
		<div
			class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4"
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
			class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4"
		>
			<p class="text-sm text-amber-800 dark:text-amber-200">{error}</p>
			<button type="button" class="btn--secondary mt-3" onclick={() => loadAll()}>
				Retry
			</button>
		</div>
	{:else if billing}
		<section class="card">
			<div class="card-header flex items-start justify-between gap-4">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Overview</h2>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
						{#if orgName}
							{orgName} ·
						{/if}
						{planName} plan · {projectLabel} projects
					</p>
				</div>
				<BillingHelpPanel />
			</div>
			<div class="card-body">
				<p class="text-sm text-slate-500 dark:text-slate-400">Credit balance</p>
				<p class="text-3xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
					{billing.creditBalance.toLocaleString()}
				</p>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
					Usage depends on models and benchmark settings — there is no fixed credits-per-run
					rate.
				</p>
			</div>
		</section>

		<section class="card">
			<div class="card-body flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Credit spend</h2>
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
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Auto top-off</h2>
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
								{#each MOCK_CREDIT_PACKS as pack (pack.id)}
									<option value={pack.id}>{pack.label}</option>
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
	{/if}
</div>
