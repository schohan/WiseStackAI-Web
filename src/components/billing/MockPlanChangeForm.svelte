<script lang="ts">
	import {
		getMockPlanTierOptions,
		isMockSelfServePlan,
		formatTierLimit,
		type MockPlanTierOption,
	} from "../../lib/modules/billing/plan-tiers";

	interface Props {
		orgId: string;
		currentPlan: string;
		onPlanChanged?: () => void | Promise<void>;
	}

	let { orgId, currentPlan, onPlanChanged }: Props = $props();

	const tierOptions = getMockPlanTierOptions();
	const selfServeTiers = tierOptions.filter((t) => !t.contactSales);

	function defaultSelectedPlan(): string {
		return (
			selfServeTiers.find((t) => t.plan !== currentPlan)?.plan ??
			selfServeTiers[0]?.plan ??
			"team"
		);
	}

	let selectedPlan = $state(defaultSelectedPlan());
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);

	const selectedTier = $derived(
		tierOptions.find((t) => t.plan === selectedPlan) ?? null,
	);

	const isCurrentSelection = $derived(selectedPlan === currentPlan);

	const upgradeTargets = $derived(
		selfServeTiers.filter((t) => t.plan !== currentPlan),
	);

	$effect(() => {
		currentPlan;
		selectedPlan = defaultSelectedPlan();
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

	function tierPriceLabel(tier: MockPlanTierOption): string {
		return formatUsd(tier.priceUsdMonthly);
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!isMockSelfServePlan(selectedPlan)) {
			error = "Enterprise plans require contacting sales.";
			return;
		}
		await applyPlan(selectedPlan);
	}

	function selectTier(tier: MockPlanTierOption) {
		if (tier.contactSales) return;
		selectedPlan = tier.plan;
		success = null;
		error = null;
	}

	async function applyPlan(plan: string) {
		selectedPlan = plan;
		error = null;
		success = null;
		if (plan === currentPlan) {
			error = "Select a different plan tier.";
			return;
		}
		submitting = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/billing/mock-change-plan`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ plan }),
			});
			const data = (await res.json().catch(() => ({}))) as {
				error?: string;
				plan?: string;
				maxWorkspaces?: number;
				creditBalance?: number;
			};
			if (!res.ok) {
				throw new Error(data.error ?? "Could not change plan");
			}
			const wsLabel = formatTierLimit(data.maxWorkspaces ?? -1);
			success = `Plan updated to ${data.plan ?? plan}. Workspace limit: ${wsLabel}.`;
			if (typeof data.creditBalance === "number") {
				success += ` Credit balance: ${data.creditBalance.toLocaleString()}.`;
			}
			await onPlanChanged?.();
		} catch (e) {
			error = e instanceof Error ? e.message : "Could not change plan";
		} finally {
			submitting = false;
		}
	}
</script>

<section class="card" id="plan-tiers" aria-labelledby="mock-plan-heading">
	<div class="card-header">
		<h2
			id="mock-plan-heading"
			class="text-lg font-semibold text-slate-900 dark:text-white"
		>
			Change plan tier
		</h2>
		<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
			Each tier stores a maximum workspace count on your billing account.
		</p>
	</div>
	<div class="card-body space-y-5">
		<div
			class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3"
			role="status"
		>
			<p class="text-sm text-amber-900 dark:text-amber-100">
				<strong class="font-medium">Demo billing.</strong> Plan changes apply
				immediately and update stored limits (including max workspaces). No payment
				is processed.
			</p>
		</div>

		{#if success}
			<div
				class="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3"
				role="status"
			>
				<p class="text-sm text-emerald-900 dark:text-emerald-100">{success}</p>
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

		<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
			<table class="min-w-full text-sm">
				<thead class="bg-slate-50 dark:bg-gray-800/80">
					<tr>
						<th class="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-300"
							>Plan</th
						>
						<th class="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-300"
							>Workspaces</th
						>
						<th class="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-300"
							>Seats</th
						>
						<th class="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-300"
							>Eval credits / mo</th
						>
						<th class="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-300"
							>Price</th
						>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
					{#each tierOptions as tier (tier.plan)}
						<tr
							class="{tier.plan === currentPlan
								? 'bg-brand-50/50 dark:bg-brand-950/20'
								: ''}"
						>
							<td class="px-4 py-2 font-medium text-slate-900 dark:text-white">
								{tier.name}
								{#if tier.plan === currentPlan}
									<span class="ml-2 text-xs font-normal text-brand-600 dark:text-brand-400"
										>Current</span
									>
								{/if}
							</td>
							<td class="px-4 py-2 text-slate-700 dark:text-slate-300"
								>{formatTierLimit(tier.maxWorkspaces)}</td
							>
							<td class="px-4 py-2 text-slate-700 dark:text-slate-300"
								>{formatTierLimit(tier.maxSeats)}</td
							>
							<td class="px-4 py-2 text-slate-700 dark:text-slate-300"
								>{formatTierLimit(tier.maxEvaluationsPerMonth)}</td
							>
							<td class="px-4 py-2 text-slate-700 dark:text-slate-300"
								>{tierPriceLabel(tier)}</td
							>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if upgradeTargets.length > 0}
			<div class="flex flex-wrap gap-2">
				{#each upgradeTargets as tier (tier.plan)}
					<button
						type="button"
						class="btn--primary"
						disabled={submitting}
						onclick={() => applyPlan(tier.plan)}
					>
						{submitting && selectedPlan === tier.plan
							? "Updating plan…"
							: tier.plan === "free"
								? `Downgrade to ${tier.name}`
								: `Upgrade to ${tier.name}`}
					</button>
				{/each}
			</div>
		{/if}

		<form class="space-y-4" onsubmit={handleSubmit}>
			<fieldset class="space-y-3">
				<legend class="form-label">Or select plan</legend>
				<div class="grid gap-2 sm:grid-cols-3">
					{#each selfServeTiers as tier (tier.plan)}
						<button
							type="button"
							class="rounded-lg border p-4 text-left transition-colors
								{selectedPlan === tier.plan
								? 'border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-950/40'
								: 'border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600'}
								{tier.plan === currentPlan ? 'opacity-60' : ''}"
							aria-pressed={selectedPlan === tier.plan}
							disabled={tier.plan === currentPlan}
							onclick={() => selectTier(tier)}
						>
							<p class="font-medium text-slate-900 dark:text-white">{tier.name}</p>
							<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
								{formatTierLimit(tier.maxWorkspaces)} workspaces · {tierPriceLabel(tier)}
							</p>
						</button>
					{/each}
				</div>
			</fieldset>

			{#if selectedTier && !isCurrentSelection}
				<p class="text-sm text-slate-600 dark:text-slate-300">
					Switching to <strong>{selectedTier.name}</strong> sets max workspaces to
					<strong>{formatTierLimit(selectedTier.maxWorkspaces)}</strong>
					on your organization billing record.
				</p>
			{/if}

			<button
				type="submit"
				class="btn--primary"
				disabled={submitting || isCurrentSelection}
			>
				{submitting
					? "Updating plan…"
					: isCurrentSelection
						? "Select a different plan"
						: `Change to ${selectedTier?.name ?? "plan"}`}
			</button>
		</form>
	</div>
</section>
