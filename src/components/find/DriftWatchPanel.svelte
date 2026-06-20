<script lang="ts">
	import { updateEvaluationDriftWatch } from "../../lib/find/evaluation-api";
	import type { WorkspaceDriftWatch } from "../../lib/find/types";

	interface DriftAccess {
		featureEnabled: boolean;
		billingEnabled: boolean;
		canConfigureWatch: boolean;
		plan: string;
		canViewBilling: boolean;
		canManageBilling: boolean;
	}

	interface Props {
		orgId: string;
		/** Evaluation that owns drift monitoring (required). */
		evaluationId: string;
		workspaceId?: string;
		hasSavedModel: boolean;
		driftWatch?: WorkspaceDriftWatch;
		compact?: boolean;
		onupdated?: (watch: WorkspaceDriftWatch | undefined) => void;
	}

	let {
		orgId,
		evaluationId,
		hasSavedModel,
		driftWatch,
		compact = false,
		onupdated,
	}: Props = $props();

	const watchTypes = [
		{ id: "economic", label: "Economic (cheaper alternatives)" },
		{ id: "pricing", label: "Pricing changes" },
		{ id: "capability", label: "Capability / benchmarks" },
		{ id: "deprecation", label: "Deprecation" },
		{ id: "new_model", label: "New model releases" },
		{ id: "workload", label: "Workload score decline" },
	] as const;

	let access = $state<DriftAccess | null>(null);
	let accessLoading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let enabled = $state(false);
	let selectedTypes = $state<Set<string>>(new Set());

	const canShowToggle = $derived(hasSavedModel && access?.canConfigureWatch);
	const needsPlatformPlan = $derived(
		hasSavedModel && access && !access.featureEnabled && !accessLoading,
	);
	const needsDriftAddOn = $derived(
		hasSavedModel &&
			access &&
			access.featureEnabled &&
			!access.billingEnabled &&
			!accessLoading,
	);
	const showUpgrade = $derived(needsPlatformPlan || needsDriftAddOn);
	const billingHref = $derived(
		needsDriftAddOn
			? "/app/settings/billing?intent=drift-addon#drift-addon"
			: "/app/settings/billing#plan-tiers",
	);

	$effect(() => {
		enabled = driftWatch?.enabled ?? false;
		selectedTypes = new Set(
			driftWatch?.types?.length
				? driftWatch.types
				: ["economic", "pricing", "capability", "deprecation", "new_model"],
		);
	});

	async function loadAccess() {
		accessLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/drift/access`);
			if (res.ok) {
				access = (await res.json()) as DriftAccess;
			}
		} finally {
			accessLoading = false;
		}
	}

	async function persistWatch(nextEnabled: boolean) {
		if (!evaluationId || saving) return;
		saving = true;
		error = null;
		try {
			const evaluation = await updateEvaluationDriftWatch(orgId, evaluationId, {
				enabled: nextEnabled,
				types: nextEnabled ? Array.from(selectedTypes) : undefined,
			});
			enabled = evaluation.driftWatch?.enabled ?? false;
			onupdated?.(evaluation.driftWatch);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to update drift watch";
			enabled = driftWatch?.enabled ?? false;
		} finally {
			saving = false;
		}
	}

	function toggleEnabled() {
		if (!canShowToggle) return;
		const next = !enabled;
		enabled = next;
		void persistWatch(next);
	}

	function toggleType(typeId: string) {
		const next = new Set(selectedTypes);
		if (next.has(typeId)) next.delete(typeId);
		else next.add(typeId);
		if (next.size === 0) return;
		selectedTypes = next;
		if (enabled) {
			void persistWatch(true);
		}
	}

	$effect(() => {
		loadAccess();
	});
</script>

<div
	class="rounded-lg border border-slate-200 dark:border-gray-700 {compact
		? 'p-4'
		: 'p-5'} {enabled ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40' : ''}"
>
	<div class="flex items-start justify-between gap-4">
		<div class="min-w-0">
			<h3 class="text-sm font-semibold text-slate-900 dark:text-white">
				Monitor for drift
			</h3>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				{#if !hasSavedModel}
					Save a production model for this scenario to enable ongoing drift and new-model
					watch.
				{:else if accessLoading}
					Checking drift monitoring availability…
				{:else if canShowToggle}
					We will alert you when registry, pricing, or workload signals affect your saved model.
				{:else if needsPlatformPlan}
					Drift monitoring is included on the Platform plan. Upgrade your organization plan
					to watch this scenario for registry, pricing, and workload changes.
				{:else if needsDriftAddOn}
					Your plan includes drift monitoring, but the drift tracking add-on is not enabled
					yet. Turn it on in billing to start alerts for this scenario.
				{:else}
					Configure alerts after you save a model for this scenario.
				{/if}
			</p>
		</div>
		{#if canShowToggle}
			<label class="flex items-center gap-2 shrink-0 cursor-pointer">
				<input
					type="checkbox"
					class="rounded border-slate-300 text-primary focus:ring-primary"
					checked={enabled}
					disabled={saving}
					onchange={toggleEnabled}
				/>
				<span class="text-sm font-medium text-slate-700 dark:text-slate-300">
					{saving ? "Saving…" : enabled ? "On" : "Off"}
				</span>
			</label>
		{/if}
	</div>

	{#if showUpgrade}
		<div class="mt-3 space-y-2">
			{#if access?.canManageBilling}
				<a href={billingHref} class="btn btn--secondary text-sm inline-flex">
					{needsPlatformPlan ? "Upgrade plan" : "Enable drift add-on"}
				</a>
			{:else if access?.canViewBilling}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					You can view billing settings, but only org admins can change plans or enable add-ons.
				</p>
				<a href={billingHref} class="text-xs text-primary inline-block hover:underline">
					View billing settings →
				</a>
			{:else}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					Ask your org admin to
					{needsPlatformPlan
						? "upgrade to Platform"
						: "enable the drift tracking add-on in billing"}.
				</p>
			{/if}
		</div>
	{/if}

	{#if canShowToggle && enabled}
		<div class="mt-4 pt-4 border-t border-slate-200/80 dark:border-gray-700/80">
			<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
				Alert types
			</p>
			<div class="flex flex-wrap gap-2">
				{#each watchTypes as wt (wt.id)}
					<button
						type="button"
						class="badge text-xs cursor-pointer {selectedTypes.has(wt.id)
							? 'badge--info'
							: 'bg-slate-100 text-slate-600 dark:bg-gray-700 dark:text-slate-400'}"
						disabled={saving}
						onclick={() => toggleType(wt.id)}
					>
						{wt.label}
					</button>
				{/each}
			</div>
		</div>
	{/if}

	{#if error}
		<p class="text-sm text-danger mt-2" role="alert">{error}</p>
	{/if}
</div>
