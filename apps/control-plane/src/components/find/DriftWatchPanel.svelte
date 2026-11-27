<script lang="ts">
	import { updateEvaluationDriftWatch } from "../../lib/features/evaluations/ui/evaluation-api";
	import type { WorkspaceDriftWatch } from "../../lib/find/types";

	interface DriftAccess {
		featureEnabled: boolean;
		billingEnabled: boolean;
		creditsSufficient: boolean;
		creditBalance: number;
		canConfigureWatch: boolean;
		plan: string;
		canViewBilling: boolean;
		canManageBilling: boolean;
	}

	export interface DriftNextAction {
		label: string;
		href?: string;
		onclick?: () => void;
		disabled?: boolean;
	}

	export interface DriftSavedModel {
		tierLabel: string;
		modelName?: string | null;
		savedAtLabel?: string | null;
		sourceRun?: { label: string; href: string };
	}

	interface Props {
		orgId: string;
		/** Evaluation that owns drift monitoring (required). */
		evaluationId: string;
		workspaceId?: string;
		hasSavedModel: boolean;
		driftWatch?: WorkspaceDriftWatch;
		compact?: boolean;
		/** Shown when no saved model exists. Defaults to the results-link explanation. */
		emptyMessage?: string;
		/** Primary action for the no-saved-model state. Omitted on the results page. */
		nextAction?: DriftNextAction;
		/** Run complete → Save a model → Turn on monitoring. */
		showSetupSteps?: boolean;
		savedModel?: DriftSavedModel;
		onupdated?: (watch: WorkspaceDriftWatch | undefined) => void;
	}

	let {
		orgId,
		evaluationId,
		hasSavedModel,
		driftWatch,
		compact = false,
		emptyMessage,
		nextAction,
		showSetupSteps = false,
		savedModel,
		onupdated,
	}: Props = $props();

	const watchTypes = [
		{ id: "economic", label: "Economic (cheaper alternatives)" },
		{ id: "pricing", label: "Pricing changes" },
		{ id: "capability", label: "Capability / benchmarks" },
		{ id: "deprecation", label: "Deprecation" },
		{ id: "terms", label: "Compliance / residency" },
		{ id: "new_model", label: "New model releases" },
	] as const;

	const defaultEmptyMessage =
		"Monitoring compares later runs to a model you save from results.";

	let access = $state<DriftAccess | null>(null);
	let accessLoading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let enabled = $state(false);
	let selectedTypes = $state<Set<string>>(new Set());
	let config = $state<{
		schedule: "daily" | "weekly";
		economicSavingsThresholdPercent: number;
		notifyInApp: boolean;
	} | null>(null);
	let alert = $state<Record<string, any> | null>(null);
	let alertBusy = $state(false);
	let dismissReason = $state("");

	const showPanel = $derived(!accessLoading && Boolean(access?.featureEnabled));
	const canShowToggle = $derived(hasSavedModel && access?.canConfigureWatch);
	const needsCredits = $derived(
		hasSavedModel &&
			access &&
			access.featureEnabled &&
			!access.creditsSufficient &&
			!accessLoading,
	);
	const showUpgrade = $derived(needsCredits);
	const billingHref = "/app/settings/billing#buy-credits";

	$effect(() => {
		if (saving) return;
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
				if (access.featureEnabled) {
					const configRes = await fetch(`/api/orgs/${orgId}/drift/config`);
					if (configRes.ok) config = await configRes.json();
				}
			}
		} finally {
			accessLoading = false;
		}
	}

	async function saveConfig() {
		if (!config) return;
		saving = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/drift/config`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(config),
			});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error ?? "Failed to save drift settings");
			config = data;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save drift settings";
		} finally {
			saving = false;
		}
	}

	async function loadLinkedAlert() {
		const id = new URLSearchParams(window.location.search).get("driftAlert");
		if (!id) return;
		const res = await fetch(`/api/orgs/${orgId}/drift/alerts/${id}`);
		if (res.ok) alert = await res.json();
	}

	async function updateAlert(body: Record<string, unknown>) {
		if (!alert || alertBusy) return;
		alertBusy = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/drift/alerts/${alert._id}`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error ?? "Failed to update alert");
			alert = data;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to update alert";
		} finally {
			alertBusy = false;
		}
	}

	async function reEvaluate() {
		if (!alert || alertBusy) return;
		alertBusy = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/drift/alerts/${alert._id}/re-evaluate`, { method: "POST" });
			const data = await res.json();
			if (!res.ok) throw new Error(data.error ?? "Failed to prepare re-evaluation");
			if (data.evaluation?._id && workspaceId) {
				window.location.href = `/app/workspaces/${workspaceId}/evaluations/${data.evaluation._id}`;
			} else if (data.prefill && workspaceId) {
				const query = new URLSearchParams({
					modelIds: data.prefill.modelIds.join(","),
					triggeredByDriftAlertId: data.prefill.triggeredByDriftAlertId,
				});
				window.location.href = `/app/workspaces/${workspaceId}/evaluations/new?${query}`;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to prepare re-evaluation";
		} finally {
			alertBusy = false;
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
		loadLinkedAlert();
	});
</script>

{#if showPanel}
<div
	class="rounded-xl border border-slate-200 dark:border-gray-700 {compact
		? 'p-4'
		: 'p-5'} {enabled ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40' : 'bg-white dark:bg-gray-900/40'}"
>
	<div class="flex items-start justify-between gap-4">
		<div class="min-w-0">
			<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<h2 class="text-base font-semibold">Drift monitoring</h2>
				<span class="badge {enabled ? 'badge--success' : 'badge--neutral'}" role="status">
					{enabled ? "Monitoring on" : "Monitoring off"}
				</span>
			</div>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				{#if !hasSavedModel}
					{emptyMessage ?? defaultEmptyMessage}
				{:else if accessLoading}
					Checking drift monitoring availability…
				{:else if canShowToggle}
					Alerts fire when registry, pricing, or workload signals affect your saved model.
				{:else if needsCredits}
					Add credits to watch your saved model for registry, pricing, and workload changes.
				{:else}
					Configure alerts for your saved model.
				{/if}
			</p>
		</div>
		{#if canShowToggle}
			<button
				type="button"
				class="btn text-sm shrink-0 {enabled ? 'btn--secondary' : 'btn--primary'}"
				aria-pressed={enabled}
				disabled={saving}
				onclick={toggleEnabled}
			>
				{saving ? "Saving…" : enabled ? "Turn off" : "Turn on"}
			</button>
		{/if}
	</div>

	{#if hasSavedModel && savedModel}
		<div class="mt-3 rounded-lg border border-slate-200/80 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/50 px-3 py-2">
			<p class="text-xs font-medium text-slate-600 dark:text-slate-400">Monitoring baseline</p>
			<p class="mt-0.5 wrap-anywhere text-sm font-medium text-slate-900 dark:text-white">
				{savedModel.modelName ?? "Model name unavailable"}
			</p>
			<p class="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-600 dark:text-slate-400">
				<span>{savedModel.tierLabel}</span>
				<span>
					{#if savedModel.savedAtLabel || savedModel.sourceRun}<span aria-hidden="true">· </span>{/if}
					{#if savedModel.savedAtLabel}Saved {savedModel.savedAtLabel}{/if}
					{#if savedModel.sourceRun}
						{savedModel.savedAtLabel ? "from" : "Selected from"}
						<a href={savedModel.sourceRun.href} class="font-medium text-brand-700 underline dark:text-brand-300">{savedModel.sourceRun.label}</a>
					{/if}
				</span>
			</p>
		</div>
	{/if}

	{#if !hasSavedModel && nextAction}
		<div class="mt-4">
			{#if nextAction.href}
				<a href={nextAction.href} class="btn btn--primary text-sm inline-flex">
					{nextAction.label}
				</a>
			{:else}
				<button
					type="button"
					class="btn btn--primary text-sm"
					disabled={nextAction.disabled}
					onclick={() => nextAction.onclick?.()}
				>
					{nextAction.label}
				</button>
			{/if}
		</div>
	{/if}

	{#if !hasSavedModel && showSetupSteps}
		<ol class="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
			<li class="text-emerald-700 dark:text-emerald-400">Run complete</li>
			<li class="text-slate-300 dark:text-slate-600" aria-hidden="true">/</li>
			<li class="font-medium text-slate-900 dark:text-white" aria-current="step">Save a model</li>
			<li class="text-slate-300 dark:text-slate-600" aria-hidden="true">/</li>
			<li class="text-slate-500 dark:text-slate-400">Turn on monitoring</li>
		</ol>
	{/if}

	{#if showUpgrade}
		<div class="mt-3 space-y-2">
			{#if access?.canManageBilling}
				<a href={billingHref} class="btn btn--secondary text-sm inline-flex">
					Add credits
				</a>
			{:else if access?.canViewBilling}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					You can view billing settings, but only org admins can change plans or buy credits.
				</p>
				<a href={billingHref} class="text-xs text-primary inline-block hover:underline">
					View billing settings →
				</a>
			{:else}
				<p class="text-xs text-slate-500 dark:text-slate-400">
					Ask your org admin to
					add credits in billing.
				</p>
			{/if}
		</div>
	{/if}

	{#if canShowToggle}
		<details class="mt-4 border-t border-slate-200/80 pt-3 dark:border-gray-700/80" open={enabled}>
			<summary class="text-sm font-medium">Alert settings</summary>
			<div class="mt-3">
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
							aria-pressed={selectedTypes.has(wt.id)}
							onclick={() => toggleType(wt.id)}
						>
							{wt.label}
						</button>
					{/each}
				</div>
			</div>
			{#if config}
				<div class="mt-4 grid gap-3 border-t border-slate-200/80 pt-4 dark:border-gray-700/80 sm:grid-cols-2">
					<label class="text-xs text-slate-600 dark:text-slate-400">
						Scan schedule
						<select class="input mt-1 w-full" bind:value={config.schedule} onchange={saveConfig} disabled={saving}>
							<option value="daily">Daily</option>
							<option value="weekly">Weekly</option>
						</select>
					</label>
					<label class="text-xs text-slate-600 dark:text-slate-400">
						Minimum projected savings %
						<input class="input mt-1 w-full" type="number" min="0" max="100" bind:value={config.economicSavingsThresholdPercent} onchange={saveConfig} disabled={saving} />
					</label>
					<label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
						<input type="checkbox" bind:checked={config.notifyInApp} onchange={saveConfig} disabled={saving} />
						Show actionable in-app alerts
					</label>
				</div>
			{/if}
		</details>
	{/if}

	{#if alert}
		<div class="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
			<div class="flex items-start justify-between gap-3">
				<div>
					<p class="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">{alert.type} drift · {alert.status}</p>
					<p class="mt-1 text-sm font-medium text-slate-900 dark:text-white">{alert.message}</p>
					<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
						Confidence {Math.round((alert.confidence ?? 0) * 100)}% · Registry data {alert.dataQuality}
						{#if alert.projectedSavings}
							· {alert.projectedSavings.percent}% projected savings
							{#if alert.projectedSavings.monthlyUsd > 0}
								(${alert.projectedSavings.monthlyUsd.toFixed(2)}/month)
							{/if}
						{/if}
					</p>
				</div>
				<button class="text-xs text-slate-500 hover:underline" type="button" onclick={() => (alert = null)}>Close</button>
			</div>
			{#if alert.eligibilityEvidence?.length}
				<ul class="mt-3 grid gap-1 text-xs sm:grid-cols-2">
					{#each alert.eligibilityEvidence as evidence}
						<li class={evidence.eligible ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
							{evidence.eligible ? "✓" : "×"} {evidence.requirement.replaceAll("_", " ")}
						</li>
					{/each}
				</ul>
			{/if}
			<div class="mt-4 flex flex-wrap gap-2">
				{#if alert.status === "new"}
					<button class="btn btn--secondary btn--sm" type="button" disabled={alertBusy} onclick={() => updateAlert({ status: "acknowledged" })}>Acknowledge</button>
				{/if}
				{#if alert.alternativeModelId}
					<button class="btn btn--secondary btn--sm" type="button" disabled={alertBusy || alert.challengerAddedAt} onclick={() => updateAlert({ action: "add_challenger" })}>
						{alert.challengerAddedAt ? "Challenger added" : "Add challenger"}
					</button>
					<button class="btn btn--primary btn--sm" type="button" disabled={alertBusy} onclick={reEvaluate}>Re-evaluate</button>
				{/if}
			</div>
			{#if alert.status !== "dismissed"}
				<div class="mt-3 flex gap-2">
					<input class="input flex-1 text-xs" placeholder="Reason for dismissal" bind:value={dismissReason} />
					<button class="btn btn--secondary btn--sm" type="button" disabled={alertBusy || !dismissReason.trim()} onclick={() => updateAlert({ status: "dismissed", reason: dismissReason })}>Dismiss</button>
				</div>
			{/if}
		</div>
	{/if}

	{#if error}
		<p class="text-sm text-danger mt-2" role="alert">{error}</p>
	{/if}
</div>
{/if}
