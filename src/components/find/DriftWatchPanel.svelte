<script lang="ts">
	/**
	 * Watch for changes on a benchmark's approved model: registry, pricing and workload signals.
	 * Same frame and wording as the model choice panel (ChoiceWatchPanel); its own checks and settings.
	 */
	import { updateBenchmarkDriftWatch } from "../../lib/features/benchmarks/ui/benchmark-api";
	import type { ProjectDriftWatch } from "../../lib/find/types";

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
		/** Benchmark that owns drift monitoring (required). */
		benchmarkId: string;
		projectId?: string;
		hasSavedModel: boolean;
		driftWatch?: ProjectDriftWatch;
		compact?: boolean;
		/** Shown when no saved model exists. Defaults to the results-link explanation. */
		emptyMessage?: string;
		/** Primary action for the no-saved-model state. Omitted on the results page. */
		nextAction?: DriftNextAction;
		/** Run complete → Save a model → Turn on monitoring. */
		showSetupSteps?: boolean;
		savedModel?: DriftSavedModel;
		onupdated?: (watch: ProjectDriftWatch | undefined) => void;
	}

	let {
		orgId,
		benchmarkId,
		projectId,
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
		"Approve a model from the results. Then you can watch it for changes.";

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
	const headingId = $props.id();
	const chipClass = $derived(
		enabled
			? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
			: "bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300",
	);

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
			if (!res.ok) throw new Error(data.error ?? "Failed to prepare re-benchmark");
			if (data.benchmark?._id && projectId) {
				window.location.href = `/app/projects/${projectId}/benchmark/${data.benchmark._id}`;
			} else if (data.prefill && projectId) {
				const query = new URLSearchParams({
					modelIds: data.prefill.modelIds.join(","),
					triggeredByDriftAlertId: data.prefill.triggeredByDriftAlertId,
				});
				window.location.href = `/app/projects/${projectId}/benchmark/new?${query}`;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to prepare re-benchmark";
		} finally {
			alertBusy = false;
		}
	}

	async function persistWatch(nextEnabled: boolean) {
		if (!benchmarkId || saving) return;
		saving = true;
		error = null;
		try {
			const benchmark = await updateBenchmarkDriftWatch(orgId, benchmarkId, {
				enabled: nextEnabled,
				types: nextEnabled ? Array.from(selectedTypes) : undefined,
			});
			enabled = benchmark.driftWatch?.enabled ?? false;
			onupdated?.(benchmark.driftWatch);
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
<section class="space-y-3 rounded-xl border border-slate-200 bg-white {compact ? 'p-4' : 'p-4 sm:p-5'} dark:border-gray-700 dark:bg-gray-900" aria-labelledby={headingId}>
	<h2 id={headingId} class="text-base font-semibold">Watch for changes</h2>

	<div class="space-y-3">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h3 class="text-sm font-semibold">Model changes</h3>
			<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {chipClass}" role="status">{enabled ? "Watching" : "Off"}</span>
		</div>

		{#if !hasSavedModel}
			<p class="text-sm text-slate-600 dark:text-slate-400">{emptyMessage ?? defaultEmptyMessage}</p>
			{#if nextAction}
				{#if nextAction.href}
					<a href={nextAction.href} class="btn btn--primary btn--sm inline-flex">{nextAction.label}</a>
				{:else}
					<button type="button" class="btn btn--primary btn--sm" disabled={nextAction.disabled} onclick={() => nextAction.onclick?.()}>
						{nextAction.label}
					</button>
				{/if}
			{/if}
			{#if showSetupSteps}
				<ol class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
					<li class="text-emerald-700 dark:text-emerald-400">Run complete</li>
					<li class="text-slate-300 dark:text-slate-600" aria-hidden="true">/</li>
					<li class="font-medium text-slate-900 dark:text-white" aria-current="step">Approve a model</li>
					<li class="text-slate-300 dark:text-slate-600" aria-hidden="true">/</li>
					<li class="text-slate-500 dark:text-slate-400">Watch this model</li>
				</ol>
			{/if}
		{:else}
			{#if !enabled}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					{#if accessLoading}
						Checking whether drift monitoring is available…
					{:else if needsCredits}
						Add credits to watch this model for price, availability and workload changes.
					{:else}
						Get an alert when the approved model's price, availability or terms change, or a cheaper or newer model meets
						this benchmark's limits.
					{/if}
				</p>
			{/if}

			{#if savedModel}
				<dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
					<dt class="text-slate-500 dark:text-slate-400">Baseline</dt>
					<dd class="wrap-anywhere">
						{savedModel.modelName ?? "Model name unavailable"} · {savedModel.tierLabel}
					</dd>
					{#if savedModel.savedAtLabel || savedModel.sourceRun}
						<dt class="text-slate-500 dark:text-slate-400">Approved</dt>
						<dd>
							{#if savedModel.savedAtLabel}{savedModel.savedAtLabel}{/if}
							{#if savedModel.sourceRun}
								{savedModel.savedAtLabel ? "from" : "From"}
								<a href={savedModel.sourceRun.href} class="link">{savedModel.sourceRun.label}</a>
							{/if}
						</dd>
					{/if}
					{#if enabled}
						<dt class="text-slate-500 dark:text-slate-400">Alerts for</dt>
						<dd>{watchTypes.filter((wt) => selectedTypes.has(wt.id)).map((wt) => wt.label).join(", ")}</dd>
					{/if}
				</dl>
			{/if}

			{#if showUpgrade}
				{#if access?.canManageBilling}
					<a href={billingHref} class="btn btn--secondary btn--sm inline-flex">Add credits</a>
				{:else if access?.canViewBilling}
					<p class="text-xs text-slate-500 dark:text-slate-400">
						Only org admins can buy credits. <a href={billingHref} class="link">View billing settings</a>
					</p>
				{:else}
					<p class="text-xs text-slate-500 dark:text-slate-400">Ask your org admin to add credits in billing.</p>
				{/if}
			{/if}

			{#if canShowToggle}
				{#if !enabled}
					<button type="button" class="btn btn--secondary btn--sm" disabled={saving} aria-busy={saving} onclick={toggleEnabled}>
						{saving ? "Saving…" : "Watch this model"}
					</button>
				{:else}
					<details class="text-sm">
						<summary class="link cursor-pointer py-1">Model watch settings</summary>
						<div class="mt-2 space-y-4">
							<div>
								<p class="form-label text-xs">Alert me about</p>
								<div class="mt-1 flex flex-wrap gap-2">
									{#each watchTypes as wt (wt.id)}
										<button
											type="button"
											class="rounded-full px-2.5 py-0.5 text-xs font-medium {selectedTypes.has(wt.id)
												? 'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200'
												: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400'}"
											disabled={saving}
											aria-pressed={selectedTypes.has(wt.id)}
											onclick={() => toggleType(wt.id)}
										>
											{wt.label}
										</button>
									{/each}
								</div>
								<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Keep at least one.</p>
							</div>
							{#if config}
								<div class="grid gap-3 sm:grid-cols-2">
									<label class="form-label text-xs">
										Scan schedule
										<select class="form-input mt-1 w-full" bind:value={config.schedule} onchange={saveConfig} disabled={saving}>
											<option value="daily">Daily</option>
											<option value="weekly">Weekly</option>
										</select>
									</label>
									<label class="form-label text-xs">
										Minimum projected savings %
										<input class="form-input mt-1 w-full" type="number" min="0" max="100" bind:value={config.economicSavingsThresholdPercent} onchange={saveConfig} disabled={saving} />
									</label>
									<label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
										<input type="checkbox" bind:checked={config.notifyInApp} onchange={saveConfig} disabled={saving} />
										Show actionable in-app alerts
									</label>
								</div>
								<p class="text-xs text-slate-500 dark:text-slate-400">The schedule and savings apply to every watch in your organization.</p>
							{/if}
							<button type="button" class="btn btn--ghost btn--sm" disabled={saving} aria-busy={saving} onclick={toggleEnabled}>
								{saving ? "Saving…" : "Turn off model watch"}
							</button>
						</div>
					</details>
				{/if}
			{/if}
		{/if}
	</div>

	{#if alert}
		<div class="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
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
				<button class="btn btn--ghost btn--sm" type="button" onclick={() => (alert = null)}>Close</button>
			</div>
			{#if alert.eligibilityEvidence?.length}
				<ul class="grid gap-1 text-xs sm:grid-cols-2">
					{#each alert.eligibilityEvidence as evidence}
						<li class={evidence.eligible ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>
							{evidence.eligible ? "✓" : "×"} {evidence.requirement.replaceAll("_", " ")}
						</li>
					{/each}
				</ul>
			{/if}
			<div class="flex flex-wrap gap-2">
				{#if alert.alternativeModelId}
					<button class="btn btn--primary btn--sm" type="button" disabled={alertBusy} onclick={reEvaluate}>Re-evaluate</button>
					<button class="btn btn--secondary btn--sm" type="button" disabled={alertBusy || alert.challengerAddedAt} onclick={() => updateAlert({ action: "add_challenger" })}>
						{alert.challengerAddedAt ? "Challenger added" : "Add challenger"}
					</button>
				{/if}
				{#if alert.status === "new"}
					<button class="btn btn--secondary btn--sm" type="button" disabled={alertBusy} onclick={() => updateAlert({ status: "acknowledged" })}>Acknowledge</button>
				{/if}
			</div>
			{#if alert.status !== "dismissed"}
				<div class="flex flex-wrap items-start gap-2">
					<label class="sr-only" for="{headingId}-dismiss">Reason for dismissal</label>
					<input id="{headingId}-dismiss" class="form-input flex-1 text-xs" placeholder="Reason for dismissal" bind:value={dismissReason} />
					<button class="btn btn--ghost btn--sm" type="button" disabled={alertBusy || !dismissReason.trim()} onclick={() => updateAlert({ status: "dismissed", reason: dismissReason })}>Dismiss</button>
				</div>
				{#if !dismissReason.trim()}<p class="text-xs text-slate-500 dark:text-slate-400">Give a reason to dismiss this alert.</p>{/if}
			{/if}
		</div>
	{/if}

	{#if error}
		<p class="text-sm text-danger" role="alert">{error}</p>
	{/if}
</section>
{/if}
