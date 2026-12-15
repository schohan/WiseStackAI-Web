<script lang="ts">
	import { publishCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import {
		getMockPlanTierOptions,
		isMockSelfServePlan,
		formatTierLimit,
	} from "../../lib/features/billing/workflows/accounts/plan-tiers";

	interface Props {
		orgId: string;
		currentPlan: string;
		onPlanChanged?: () => void | Promise<void>;
	}

	let { orgId, currentPlan, onPlanChanged }: Props = $props();

	const tierOptions = getMockPlanTierOptions();
	const selfServeTiers = tierOptions.filter((t) => !t.contactSales);

	let selectedPlan = $state(selfServeTiers[0]?.plan ?? "free");
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);

	$effect(() => {
		currentPlan;
		const next =
			selfServeTiers.find((t) => t.plan !== currentPlan)?.plan ??
			selfServeTiers[0]?.plan ??
			"free";
		selectedPlan = next;
	});

	function formatUsd(amount: number | null): string {
		if (amount === null) return "Contact sales";
		if (amount === 0) return "Free";
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: "USD",
			maximumFractionDigits: 0,
		}).format(amount);
	}

	async function applyPlan(plan: string) {
		error = null;
		success = null;
		if (plan === currentPlan) {
			error = "That is already your current plan.";
			return;
		}
		if (!isMockSelfServePlan(plan)) {
			error = "Enterprise plans require contacting sales.";
			return;
		}

		submitting = true;
		selectedPlan = plan;
		try {
			const res = await fetch(`/api/orgs/${orgId}/billing/mock-change-plan`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ plan }),
			});
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				plan?: string;
				maxProjects?: number;
				creditBalance?: number;
			};
			if (!res.ok) {
				throw new Error(data.error ?? "Could not change plan");
			}
			const wsLabel = formatTierLimit(data.maxProjects ?? -1);
			success = `Plan updated to ${data.plan ?? plan} (${wsLabel} projects).`;
			if (typeof data.creditBalance === "number") {
				publishCreditBalance(data.creditBalance);
			}
			await onPlanChanged?.();
		} catch (e) {
			error = e instanceof Error ? e.message : "Could not change plan";
		} finally {
			submitting = false;
		}
	}
</script>

<section class="card" id="plan-tiers">
	<div class="card-header">
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Plan</h2>
		<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
			Each plan sets your organization’s project limit. Benchmark usage is paid with credits.
		</p>
	</div>
	<div class="card-body space-y-4">
		<div
			class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-100"
			role="status"
		>
			<strong class="font-medium">Demo billing.</strong> Plan changes apply immediately with no
			payment.
		</div>

		{#if success}
			<p class="text-sm text-emerald-700 dark:text-emerald-300" role="status">{success}</p>
		{/if}
		{#if error}
			<p class="text-sm text-red-700 dark:text-red-300" role="alert">{error}</p>
		{/if}

		<div class="grid gap-3 sm:grid-cols-2">
			{#each tierOptions as tier (tier.plan)}
				<div
					class="rounded-lg border p-4 {tier.plan === currentPlan
						? 'border-brand-600 bg-brand-50/50 dark:border-brand-500 dark:bg-brand-950/30'
						: 'border-slate-200 dark:border-gray-700'}"
				>
					<div class="flex items-start justify-between gap-2">
						<div>
							<p class="font-medium text-slate-900 dark:text-white">
								{tier.name}
								{#if tier.plan === currentPlan}
									<span class="ml-1 text-xs font-normal text-brand-600 dark:text-brand-400"
										>Current</span
									>
								{/if}
							</p>
							<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
								{formatTierLimit(tier.maxProjects)} projects · {formatUsd(
									tier.priceUsdMonthly,
								)}/mo
							</p>
						</div>
					</div>
					{#if tier.contactSales}
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-3">Contact sales to upgrade.</p>
					{:else if tier.plan !== currentPlan}
						<button aria-busy={submitting && selectedPlan === tier.plan}
							type="button"
							class="btn--secondary text-sm mt-3"
							disabled={submitting}
							onclick={() => applyPlan(tier.plan)}
						>
							{submitting && selectedPlan === tier.plan ? "Updating…" : `Switch to ${tier.name}`}
						</button>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</section>
