<script lang="ts">
	/** One alert on an approved model: what changed, and what to do about it. */
	import { alertHeading, alertStatusLabel, isSettledAlert, type DriftAlertView } from "../../lib/drift-alerts";
	import { FIND_ROUTES } from "../../lib/find/routes";

	interface Props {
		orgId: string;
		projectId?: string;
		alert: DriftAlertView;
		/** Whether the viewer may acknowledge, dismiss or act on it. */
		canAct?: boolean;
		onupdated: (alert: DriftAlertView) => void;
	}

	let { orgId, projectId, alert, canAct = true, onupdated }: Props = $props();

	const id = $props.id();
	let busy = $state(false);
	let error = $state<string | null>(null);
	let dismissing = $state(false);
	let reason = $state("");
	const settled = $derived(isSettledAlert(alert));

	async function send(path: string, init: RequestInit, failure: string) {
		const res = await fetch(`/api/orgs/${orgId}/drift/alerts/${alert._id}${path}`, init);
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data.error ?? failure);
		return data;
	}

	async function act(run: () => Promise<void>, failure: string) {
		if (busy) return;
		busy = true;
		error = null;
		try {
			await run();
		} catch (err) {
			error = err instanceof Error ? err.message : failure;
		} finally {
			busy = false;
		}
	}

	const update = (body: Record<string, unknown>) =>
		act(async () => {
			onupdated(await send("", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, "Could not update the alert"));
			dismissing = false;
		}, "Could not update the alert");

	const benchmarkAgain = () =>
		act(async () => {
			const data = await send("/re-evaluate", { method: "POST" }, "Could not prepare the benchmark");
			if (!projectId) return;
			if (data.benchmark?._id) {
				window.location.href = FIND_ROUTES.projectBenchmarkDetail(projectId, data.benchmark._id);
			} else if (data.prefill) {
				const query = new URLSearchParams({
					modelIds: data.prefill.modelIds.join(","),
					triggeredByDriftAlertId: data.prefill.triggeredByDriftAlertId,
				});
				window.location.href = `${FIND_ROUTES.projectDatasetTestNew(projectId)}?${query}`;
			}
		}, "Could not prepare the benchmark");
</script>

<div class="notice {settled ? 'notice--info' : 'notice--warning'} space-y-3 p-4" role="group" aria-labelledby="{id}-title">
	<div>
		<p id="{id}-title" class="text-sm font-semibold">
			{alertHeading(alert.type)} <span class="font-normal">· {alertStatusLabel(alert.status)} · {new Date(alert.detectedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>
		</p>
		<p class="mt-1 text-sm wrap-anywhere">{alert.message}</p>
		{#if alert.projectedSavings}
			<p class="mt-1 text-sm">
				About {alert.projectedSavings.percent}% cheaper{#if alert.projectedSavings.monthlyUsd > 0}{` ($${alert.projectedSavings.monthlyUsd.toFixed(2)} a month)`}{/if}.
			</p>
		{/if}
		{#if settled}<p class="mt-1 text-sm">There is nothing left to do about this alert.</p>{/if}
	</div>
	{#if alert.eligibilityEvidence?.length}
		<ul class="grid gap-1 text-xs sm:grid-cols-2" aria-label="Your limits">
			{#each alert.eligibilityEvidence as evidence, index (index)}
				<li>{evidence.eligible ? "✓ Meets" : "✗ Misses"} {evidence.requirement.replaceAll("_", " ")}</li>
			{/each}
		</ul>
	{/if}
	{#if !settled && canAct}
		{#if dismissing}
			<form class="flex flex-wrap items-end gap-2" onsubmit={(event) => {
				event.preventDefault();
				if (reason.trim()) void update({ status: "dismissed", reason });
			}}>
				<div class="min-w-0 flex-1 basis-56">
					<label class="form-label text-xs" for="{id}-reason">Why dismiss it? (required)</label>
					<input id="{id}-reason" class="form-input mt-1" bind:value={reason} />
				</div>
				<button type="submit" class="btn btn--secondary btn--sm" disabled={busy || !reason.trim()}>Dismiss alert</button>
				<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={() => (dismissing = false)}>Cancel</button>
			</form>
		{:else}
			<div class="flex flex-wrap gap-2">
				{#if alert.alternativeModelId && alert.status !== "re_evaluating"}
					<button type="button" class="btn btn--primary btn--sm" disabled={busy} onclick={benchmarkAgain}>Test both models</button>
					<button type="button" class="btn btn--secondary btn--sm" disabled={busy || Boolean(alert.challengerAddedAt)} onclick={() => update({ action: "add_challenger" })}>
						{alert.challengerAddedAt ? "Added to shortlist" : "Add to shortlist"}
					</button>
				{/if}
				{#if alert.status === "new"}
					<button type="button" class="btn btn--secondary btn--sm" disabled={busy} onclick={() => update({ status: "acknowledged" })}>Acknowledge</button>
				{/if}
				<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={() => (dismissing = true)}>Dismiss…</button>
			</div>
		{/if}
	{/if}
	{#if error}<p class="text-sm text-danger" role="alert">{error}</p>{/if}
</div>
