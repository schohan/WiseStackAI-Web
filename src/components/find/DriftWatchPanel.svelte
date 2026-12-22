<script lang="ts">
	/**
	 * Watch for changes on a benchmark's approved model: registry, pricing and workload signals.
	 * On benchmark pages it is a panel; on the Watches page (`collapsible`) it is a row like a model
	 * choice's (ChoiceWatchPanel), and the page hands it its alerts.
	 */
	import { onMount } from "svelte";
	import DriftAlertNotice from "../drift/DriftAlertNotice.svelte";
	import DriftOrgSettings from "../drift/DriftOrgSettings.svelte";
	import WorkloadPrompt from "../finops/WorkloadPrompt.svelte";
	import { fetchWorkloadPlan, needsEstimate } from "../../lib/find/workload-plan";
	import WatchRow from "../drift/WatchRow.svelte";
	import WatchSwitch from "../drift/WatchSwitch.svelte";
	import { alertHeading, fetchDriftAlert, isSettledAlert, type DriftAlertView } from "../../lib/drift-alerts";
	import { updateBenchmarkDriftWatch } from "../../lib/features/benchmarks/ui/benchmark-api";
	import type { ProjectDriftWatch } from "../../lib/find/types";

	interface DriftAccess {
		featureEnabled: boolean;
		creditsSufficient: boolean;
		canConfigureWatch: boolean;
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
		/** A row that opens to the details: the Watches page. */
		collapsible?: boolean;
		defaultOpen?: boolean;
		highlighted?: boolean;
		/** Alerts on this model, when the page already loaded them; otherwise only one linked with `?driftAlert=`. */
		alerts?: DriftAlertView[];
		onalert?: (alert: DriftAlertView) => void;
		canConfigure?: boolean;
		canSettleAlerts?: boolean;
		/** Approved without a benchmark, so quality can't be re-checked. */
		withoutBenchmark?: boolean;
	}

	let {
		orgId,
		benchmarkId,
		projectId,
		hasSavedModel,
		driftWatch,
		compact = false,
		emptyMessage = "Approve a model from the results. Then you can watch it for changes.",
		nextAction,
		showSetupSteps = false,
		savedModel,
		onupdated,
		collapsible = false,
		defaultOpen = false,
		highlighted = false,
		alerts,
		onalert,
		canConfigure = true,
		canSettleAlerts = true,
		withoutBenchmark = false,
	}: Props = $props();

	const watchTypes = [
		{ id: "economic", label: "Cheaper models" },
		{ id: "pricing", label: "Price changes" },
		{ id: "capability", label: "Capabilities and scores" },
		{ id: "deprecation", label: "Retirement" },
		{ id: "terms", label: "Compliance and data residency" },
		{ id: "new_model", label: "New models" },
	] as const;

	let access = $state<DriftAccess | null>(null);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let enabled = $state(false);
	let selectedTypes = $state<Set<string>>(new Set());
	let linked = $state<DriftAlertView | null>(null);
	// svelte-ignore state_referenced_locally
	let open = $state(defaultOpen);

	const shownAlerts = $derived(alerts ?? (linked ? [linked] : []));
	const openAlerts = $derived(shownAlerts.filter((alert) => !isSettledAlert(alert)));
	const needsCredits = $derived(hasSavedModel && access !== null && !access.creditsSufficient);
	/** Turning it on needs credits; turning it off never does. */
	const canToggle = $derived(hasSavedModel && canConfigure && access !== null && (enabled || access.canConfigureWatch));
	const billingHref = "/app/settings/billing#buy-credits";
	const headingId = $props.id();
	const title = $derived(savedModel?.modelName ?? "Model name unavailable");

	$effect(() => {
		if (saving) return;
		enabled = driftWatch?.enabled ?? false;
		selectedTypes = new Set(
			driftWatch?.types?.length ? driftWatch.types : ["economic", "pricing", "capability", "deprecation", "new_model"],
		);
	});

	onMount(() => {
		void fetch(`/api/orgs/${orgId}/drift/access`)
			.then(async (res) => { if (res.ok) access = (await res.json()) as DriftAccess; })
			.catch(() => undefined);
		const linkedId = alerts ? null : new URLSearchParams(window.location.search).get("driftAlert");
		// A link can name any alert; show it here only when it is about this model.
		if (linkedId) void fetchDriftAlert(orgId, linkedId).then((alert) => { if (alert?.benchmarkId === benchmarkId) linked = alert; });
	});

	function updateAlert(alert: DriftAlertView) {
		if (linked?._id === alert._id) linked = alert;
		onalert?.(alert);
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
			// Turned on from the closed row: open it when cheaper-model alerts still need an estimate.
			if (enabled && collapsible && !open && projectId && selectedTypes.has("economic")) {
				const plan = await fetchWorkloadPlan(orgId, projectId);
				if (plan && needsEstimate(plan)) open = true;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not change the watch";
			enabled = driftWatch?.enabled ?? false;
		} finally {
			saving = false;
		}
	}

	function toggleEnabled() {
		if (!canToggle || saving) return;
		void persistWatch(!enabled);
	}

	function toggleType(typeId: string) {
		const next = new Set(selectedTypes);
		if (next.has(typeId)) next.delete(typeId);
		else next.add(typeId);
		if (next.size === 0) return;
		selectedTypes = next;
		if (enabled) void persistWatch(true);
	}
</script>

{#snippet details()}
	{#each shownAlerts as alert (alert._id)}
		<DriftAlertNotice {orgId} {projectId} {alert} canAct={canSettleAlerts} onupdated={updateAlert} />
	{/each}
	{#if !hasSavedModel}
		<p class="text-sm text-ink-muted">{emptyMessage}</p>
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
			<ol class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
				<li>Run complete</li>
				<li aria-hidden="true">/</li>
				<li class="font-medium text-ink" aria-current="step">Approve a model</li>
				<li aria-hidden="true">/</li>
				<li>Watch this model</li>
			</ol>
		{/if}
	{:else}
		{#if !enabled}
			<p class="text-sm text-ink-muted">
				{#if needsCredits}
					Add credits to watch this model for price, availability and workload changes.
				{:else}
					Get an alert when the approved model's price, availability or terms change, or a cheaper or newer model meets
					this benchmark's limits.
				{/if}
			</p>
		{/if}

		{#if savedModel}
			<dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
				{#if !collapsible}
					<dt class="text-ink-subtle">Approved model</dt>
					<dd class="wrap-anywhere">{title} · {savedModel.tierLabel}</dd>
				{/if}
				{#if savedModel.savedAtLabel || savedModel.sourceRun}
					<dt class="text-ink-subtle">Approved</dt>
					<dd>
						{#if savedModel.savedAtLabel}{savedModel.savedAtLabel}{/if}
						{#if savedModel.sourceRun}
							{savedModel.savedAtLabel ? "from" : "From"}
							<a href={savedModel.sourceRun.href} class="link">{savedModel.sourceRun.label}</a>
						{/if}
					</dd>
				{/if}
				{#if collapsible}
					<dt class="text-ink-subtle">Picked for</dt>
					<dd>{savedModel.tierLabel}</dd>
				{/if}
				{#if enabled}
					<dt class="text-ink-subtle">Alerts for</dt>
					<dd>{watchTypes.filter((wt) => selectedTypes.has(wt.id)).map((wt) => wt.label).join(", ")}</dd>
				{/if}
			</dl>
		{/if}

		{#if enabled && projectId && canConfigure && selectedTypes.has("economic")}
			<WorkloadPrompt {orgId} {projectId} why="Cheaper-model alerts need an estimate to work out the saving." />
		{/if}

		{#if withoutBenchmark}
			<p class="text-sm text-ink-muted">
				This model was approved without a benchmark, so its quality can't be checked again. Run a benchmark to add that.
			</p>
		{/if}

		{#if needsCredits}
			{#if access?.canManageBilling}
				<a href={billingHref} class="btn btn--secondary btn--sm inline-flex">Add credits</a>
			{:else if access?.canViewBilling}
				<p class="text-xs text-ink-subtle">Only org admins can buy credits. <a href={billingHref} class="link">View billing settings</a></p>
			{:else}
				<p class="text-xs text-ink-subtle">Ask your org admin to add credits in billing.</p>
			{/if}
		{/if}

		{#if !enabled && canToggle && !collapsible}
			<button type="button" class="btn btn--secondary btn--sm" disabled={saving} aria-busy={saving} onclick={toggleEnabled}>
				{saving ? "Saving…" : "Watch this model"}
			</button>
		{:else if enabled && canToggle}
			<details class="text-sm">
				<summary class="link cursor-pointer py-1">Alert settings</summary>
				<div class="mt-2 space-y-4">
					<div>
						<p class="form-label text-xs">Alert me about</p>
						<div class="chip-row mt-1">
							{#each watchTypes as wt (wt.id)}
								<button type="button" class="chip" disabled={saving} aria-pressed={selectedTypes.has(wt.id)} onclick={() => toggleType(wt.id)}>{wt.label}</button>
							{/each}
						</div>
						<p class="mt-1 text-xs text-ink-subtle">Keep at least one.</p>
					</div>
					{#if !collapsible}
						<DriftOrgSettings {orgId} />
						<button type="button" class="btn btn--ghost btn--sm" disabled={saving} aria-busy={saving} onclick={toggleEnabled}>
							{saving ? "Saving…" : "Turn off model watch"}
						</button>
					{/if}
				</div>
			</details>
		{/if}
	{/if}
{/snippet}

{#if access?.featureEnabled}
	{#if collapsible}
		<WatchRow {headingId} {title} href={savedModel?.sourceRun?.href} bind:open {highlighted} {error}>
			{#snippet status()}
				{#if savedModel?.sourceRun}<span class="wrap-anywhere">Approved from {savedModel.sourceRun.label}</span>{/if}
				{#if openAlerts.length > 0}
					<span class="badge badge--warning">{openAlerts.length === 1 ? alertHeading(openAlerts[0]!.type) : `${openAlerts.length} alerts`}</span>
				{/if}
			{/snippet}
			{#snippet switches()}
				<WatchSwitch id="{headingId}-switch" label="Model changes" rowId={headingId} checked={enabled} canChange={canConfigure} disabled={saving || !canToggle} onToggle={toggleEnabled} />
			{/snippet}
			{@render details()}
		</WatchRow>
	{:else}
		<section class="panel space-y-3 {compact ? '' : 'sm:p-5'}" aria-labelledby={headingId}>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 id={headingId} class="section-title">Watch for changes</h2>
				<span class="badge {enabled ? 'badge--success' : 'badge--neutral'}" role="status">{enabled ? "Watching" : "Off"}</span>
			</div>
			{@render details()}
			{#if error}<p class="text-sm text-danger" role="alert">{error}</p>{/if}
		</section>
	{/if}
{/if}
