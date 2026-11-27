<script lang="ts">
	import type { PlanUsageLimitItem } from "../../lib/features/billing/workflows/accounts/plan-usage";
	import type { PlanUsageSummary } from "../../lib/features/billing/workflows/accounts/billing.service";
	import { formatCreditOutcomes } from "../../lib/features/billing/workflows/accounts/credit-outcomes";
	import { getPlanDisplayName } from "../../lib/features/billing/workflows/accounts/plan-config";

	interface Props {
		planUsage: PlanUsageSummary | null;
		loading?: boolean;
		/** Show upgrade CTA when any org limit is reached */
		showUpgradeActions?: boolean;
		/** When set (e.g. on billing page), run instead of navigating via hash only */
		onUpgradeClick?: () => void;
		compact?: boolean;
	}

	let {
		planUsage,
		loading = false,
		showUpgradeActions = true,
		onUpgradeClick,
		compact = false,
	}: Props = $props();

	const billingHref = "/app/settings/billing#plan-tiers";

	const planLabel = $derived(
		planUsage ? getPlanDisplayName(planUsage.plan) : "",
	);

	const creditOutcomes = $derived(
		planUsage ? formatCreditOutcomes(planUsage.creditBalance) : null,
	);

	const cappedLimits = $derived(
		(planUsage?.limits ?? []).filter(
			(item) => typeof item.limit === "number" && item.limit !== -1,
		),
	);

	const workspaceLimit = $derived(
		planUsage?.limits.find((item) => item.key === "maxWorkspaces") ?? null,
	);

	function formatLimit(item: PlanUsageLimitItem): string {
		if (typeof item.limit !== "number") return "—";
		if (item.limit === -1) return "Unlimited";
		return String(item.limit);
	}

	function usageLabel(item: PlanUsageLimitItem): string {
		return `${item.current} / ${formatLimit(item)}`;
	}
</script>

{#if loading}
	<div class="card">
		<div class="card-body">
			<div class="animate-pulse space-y-3">
				<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-40"></div>
				<div class="h-3 bg-slate-200 dark:bg-gray-700 rounded w-full"></div>
				<div class="h-3 bg-slate-200 dark:bg-gray-700 rounded w-3/4"></div>
			</div>
		</div>
	</div>
{:else if planUsage}
	<section class="card">
		<div class="card-header">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
				Plan usage
			</h2>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
				{planLabel} plan · {planUsage.creditBalance.toLocaleString()} credits
				{#if creditOutcomes}
					· {creditOutcomes.evalRunsLabel}
				{/if}
			</p>
		</div>
		<div class="card-body space-y-4">
			{#if planUsage.hasLimitReached}
				<div
					class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4"
					role="status"
				>
					<p class="text-sm font-medium text-amber-900 dark:text-amber-100">
						{#if workspaceLimit?.atLimit}
							Workspace limit reached ({workspaceLimit.current} of {workspaceLimit.limit}).
						{:else}
							One or more plan limits are at capacity.
						{/if}
					</p>
					<p class="text-sm text-amber-800/90 dark:text-amber-200/90 mt-1">
						Evaluation credits are separate from workspace and seat limits. Upgrade your
						plan to raise org caps (e.g. unlimited workspaces on Team).
					</p>
					{#if showUpgradeActions}
						{#if onUpgradeClick}
							<button
								type="button"
								class="btn--primary text-sm mt-3 inline-flex"
								onclick={onUpgradeClick}
							>
								Upgrade plan
							</button>
						{:else}
							<a href={billingHref} class="btn--primary text-sm mt-3 inline-flex">
								Upgrade plan
							</a>
						{/if}
					{/if}
				</div>
			{/if}

			{#if !compact}
				<ul class="space-y-3" aria-label="Plan limits">
					{#each cappedLimits as item (item.key)}
						<li>
							<div class="flex items-center justify-between gap-2 text-sm">
								<span class="text-slate-700 dark:text-slate-300">{item.label}</span>
								<span
									class="font-medium tabular-nums {item.atLimit
										? 'text-amber-700 dark:text-amber-300'
										: 'text-slate-900 dark:text-white'}"
								>
									{usageLabel(item)}
								</span>
							</div>
							<div
								class="mt-1.5 h-1.5 bg-slate-100 dark:bg-gray-700 rounded-full overflow-hidden"
								aria-hidden="true"
							>
								<div
									class="h-full rounded-full transition-all {item.atLimit
										? 'bg-amber-500'
										: item.nearLimit
											? 'bg-amber-400'
											: 'bg-brand-600'}"
									style="width: {Math.min(100, item.percentUsed)}%"
								></div>
							</div>
						</li>
					{/each}
				</ul>
			{:else if workspaceLimit && workspaceLimit.limit !== -1}
				<p class="text-sm text-slate-600 dark:text-slate-300">
					Workspaces: {usageLabel(workspaceLimit)}
				</p>
			{/if}

			{#if showUpgradeActions && !planUsage.hasLimitReached && planUsage.plan === "free"}
				<p class="text-sm text-slate-500 dark:text-slate-400">
					Need more workspaces, datasets, or seats?
					<a href={billingHref} class="text-brand-600 hover:text-brand-500 font-medium">
						View plans & upgrade
					</a>
				</p>
			{/if}
		</div>
	</section>
{/if}
