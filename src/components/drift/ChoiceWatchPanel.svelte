<script lang="ts">
	/**
	 * Drift watch on a comparison's model choice, in two parts:
	 * - Answer changes: re-ask the chosen model on a schedule (paid). A changed answer shows
	 *   next to the baseline, and can become the new baseline.
	 * - New models: free alerts when a matching model joins the registry, each with a link to compare it.
	 */
	import { onDestroy, onMount } from "svelte";
	import { refreshCreditBalance } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import OutputDiff from "./OutputDiff.svelte";
	import FrequencyPicker from "../ui/FrequencyPicker.svelte";
	import Switch from "../ui/Switch.svelte";
	import WatchRow from "./WatchRow.svelte";
	import WatchSwitch from "./WatchSwitch.svelte";
	import { alertHeading, isSettledAlert, type DriftAlertView } from "../../lib/drift-alerts";
	import { FIND_ROUTES } from "../../lib/find/routes";
	import { frequencyWords, type RunFrequency } from "../../lib/run-frequency";
	import {
		acceptComparisonWatch,
		answerCheckSchedule,
		checkComparisonWatch,
		checkInFlight,
		compareNewModelQuery,
		dismissNewModel,
		fetchComparisonWatch,
		formatCombinedPrice,
		lastCheckLabel,
		lastCheckTone,
		newModelsLabel,
		PromptWatchUnavailableError,
		setComparisonWatch,
		setNewModelWatch,
		type PromptWatchAccess,
		type PromptWatchView,
	} from "../../lib/prompt-watch-api";

	interface Props {
		orgId: string;
		quickCompareId: string;
		/** A watch the parent already loaded; the panel loads its own otherwise. */
		initial?: { watch: PromptWatchView | null; access: PromptWatchAccess };
		/** The choice itself, to name the row before it has a watch; with collapsible only. */
		choice?: { choiceName: string; model: { displayName: string } };
		/** Link to the comparison, shown on the Watches tab. */
		comparisonHref?: string;
		/** Whether the comparison has a model choice; without one the panel explains what to do first. */
		hasChoice?: boolean;
		onchange?: (watch: PromptWatchView) => void;
		/** One compact row (name, model, switches, status) that opens to the details: the Watches tab. */
		collapsible?: boolean;
		/** Start open; with collapsible only. */
		defaultOpen?: boolean;
		/** The organization's schedule, when the page has changed it since this watch loaded. */
		orgSchedule?: PromptWatchAccess["orgSchedule"];
		/** The alert a link opened this row for. */
		linkedAlert?: DriftAlertView | null;
	}

	let { orgId, quickCompareId, initial, choice, comparisonHref, hasChoice = true, onchange, collapsible = false, defaultOpen = false, orgSchedule, linkedAlert = null }: Props = $props();
	// svelte-ignore state_referenced_locally
	let open = $state(defaultOpen);

	// The initial props seed local state; the panel owns the watch after that.
	let watch = $state<PromptWatchView | null>(null);
	let access = $state<PromptWatchAccess | null>(null);
	let unavailable = $state<PromptWatchUnavailableError | null>(null);
	let loading = $state(true);
	let busy = $state(false);
	let error = $state<string | null>(null);
	/** Percent, as shown; the API keeps a fraction. */
	let thresholdDraft = $state<number | null>(85);
	/** Empty follows the organization's schedule. */
	let frequencyDraft = $state<RunFrequency | "">("");
	let pollTimer: ReturnType<typeof setTimeout> | null = null;
	const headingId = `choice-watch-${Math.random().toString(36).slice(2, 8)}`;

	const percent = (similarity: number) => Math.round(similarity * 100);

	function apply(next: { watch: PromptWatchView | null; access: PromptWatchAccess }) {
		// A check that starts, ends or fails changes the balance.
		if (checkInFlight(watch) !== checkInFlight(next.watch)) void refreshCreditBalance();
		watch = next.watch;
		access = next.access;
		if (next.watch) {
			thresholdDraft = percent(next.watch.similarityThreshold);
			frequencyDraft = next.watch.frequency ?? "";
			onchange?.(next.watch);
		}
		schedulePoll();
	}

	async function load() {
		try {
			apply(await fetchComparisonWatch(orgId, quickCompareId));
		} catch (err) {
			if (err instanceof PromptWatchUnavailableError) unavailable = err;
			else error = err instanceof Error ? err.message : "Could not load the watch";
		} finally {
			loading = false;
		}
	}

	/** While a check is queued or running, read the watch again every 2 seconds. */
	function schedulePoll() {
		if (pollTimer) clearTimeout(pollTimer);
		pollTimer = null;
		if (!checkInFlight(watch)) return;
		pollTimer = setTimeout(() => void load(), 2000);
	}

	onMount(() => {
		if (initial) {
			apply(initial);
			loading = false;
		} else {
			void load();
		}
	});
	onDestroy(() => {
		if (pollTimer) clearTimeout(pollTimer);
	});

	async function act(run: () => Promise<{ watch: PromptWatchView; access: PromptWatchAccess }>, failure: string) {
		if (busy) return;
		busy = true;
		error = null;
		try {
			apply(await run());
		} catch (err) {
			error = err instanceof Error ? err.message : failure;
		} finally {
			busy = false;
		}
	}

	const threshold = $derived(Number(thresholdDraft ?? Number.NaN) / 100);
	const thresholdProblem = $derived(
		Number.isInteger(thresholdDraft) && threshold >= 0.5 && threshold <= 0.99 ? null : "Use a whole number from 50 to 99.",
	);
	const thresholdChanged = $derived(watch !== null && !thresholdProblem && threshold !== watch.similarityThreshold);
	const frequencyChanged = $derived(watch !== null && frequencyDraft !== (watch.frequency ?? ""));
	const limits = $derived(access && { limit: access.limit, orgSchedule: orgSchedule ?? access.orgSchedule });
	const checks = $derived(limits && answerCheckSchedule(watch, limits));
	const credits = $derived(access?.creditsPerCheck ?? 1);
	const creditsLabel = $derived(`${credits} ${credits === 1 ? "credit" : "credits"}`);

	function formatTime(iso: string | null | undefined) {
		if (!iso) return "";
		return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
	}

	const statusClass = $derived(`badge--${lastCheckTone(watch)}`);
	const newModelsOn = $derived(Boolean(watch?.newModels?.enabled));
	const found = $derived(watch?.newModels?.found ?? []);
	/** How many found models show before "Show all". */
	const FOUND_SHOWN = 3;
	let showAllFound = $state(false);
	const visibleFound = $derived(showAllFound ? found : found.slice(0, FOUND_SHOWN));
	const toggleAnswer = () =>
		act(() => setComparisonWatch(orgId, quickCompareId, { enabled: !watch?.enabled }), watch?.enabled ? "Could not turn off the answer check" : "Could not turn on the answer check");
	const toggleNewModels = () =>
		act(() => setNewModelWatch(orgId, quickCompareId, !newModelsOn), newModelsOn ? "Could not turn off the new model watch" : "Could not turn on the new model watch");
	const changedText = $derived(
		watch?.enabled && watch.lastCheck?.status === "changed" && !watch.lastCheck.acceptedAt ? watch.lastCheck.text : null,
	);
</script>

{#snippet body()}
	{#if unavailable?.code === "FEATURE_DISABLED"}
		<p class="text-sm text-ink-muted">
			Drift monitoring is off for your organization. An admin can turn it on to re-check this model choice on a schedule.
		</p>
	{:else if !hasChoice}
		<p class="text-sm text-ink-muted">Choose a model first. Then you can watch its answer, and watch for new models.</p>
	{:else}
		{#if linkedAlert}
			<div class="notice {isSettledAlert(linkedAlert) ? 'notice--info' : 'notice--warning'} px-4 py-3 text-sm">
				<p class="font-semibold">{alertHeading(linkedAlert.type)} <span class="font-normal">· {formatTime(linkedAlert.detectedAt)}</span></p>
				<p class="mt-1 wrap-anywhere">{linkedAlert.message}</p>
				{#if isSettledAlert(linkedAlert)}
					<p class="mt-1">This alert is already settled.</p>
				{:else if linkedAlert.type === "new_model" && !newModelsOn}
					<p class="mt-1">New models is now off for this choice.</p>
				{/if}
			</div>
		{/if}
		<!-- On a comparison's Watch tab the two parts sit side by side, until a changed answer needs the width. -->
		<div class={collapsible ? "space-y-3" : changedText ? "space-y-6" : "grid items-start gap-6 lg:grid-cols-2"}>
		<div class="space-y-3">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<h3 id="{headingId}-answer" class="text-sm font-semibold">Answer changes</h3>
					<p class="mt-0.5 text-xs text-ink-muted">{creditsLabel} per check{checks ? ` · ${frequencyWords(checks.frequency)}` : ""}</p>
				</div>
				{#if collapsible}
					<!-- The row above has this switch. -->
				{:else if access?.canConfigure}
					<Switch checked={Boolean(watch?.enabled)} labelledby="{headingId}-answer" disabled={busy} onToggle={toggleAnswer} />
				{:else}
					<span class="badge badge--neutral">{watch?.enabled ? "On" : "Off"}</span>
				{/if}
			</div>
			{#if !watch?.enabled}
				<p class="text-sm text-ink-muted">
					Re-ask the chosen model this prompt and get an alert when its answer changes.
				</p>
			{:else}
				<span class="badge {statusClass}" role="status">{lastCheckLabel(watch)}</span>
				<dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
					<dt class="text-ink-subtle">Baseline</dt>
					<dd>{watch.baseline.source === "check" ? "Accepted from a check" : "The chosen answer"}, {formatTime(watch.baseline.capturedAt)}</dd>
					{#if watch.lastCheck}
						<dt class="text-ink-subtle">Last check</dt>
						<dd>
							{formatTime(watch.lastCheck.finishedAt ?? watch.lastCheck.queuedAt)}{#if watch.lastCheck.similarity !== null}{` · ${percent(watch.lastCheck.similarity)}% similar`}{/if}{` · ${watch.lastCheck.trigger === "manual" ? "checked by hand" : "on schedule"}`}
						</dd>
					{/if}
					<dt class="text-ink-subtle">Next check</dt>
					<dd>{checks?.nextAt && checks.nextAt.getTime() > Date.now() ? formatTime(checks.nextAt.toISOString()) : "Due now"}</dd>
					<dt class="text-ink-subtle">Alert when</dt>
					<dd>the answer is less than {percent(watch.similarityThreshold)}% similar</dd>
				</dl>
				{#if checks?.heldBack}
					<p class="notice notice--info px-4 py-3 text-sm">{checks.heldBack}</p>
				{/if}
				{#if watch.lastCheck?.status === "failed" || watch.lastCheck?.status === "skipped"}
					<p class="text-sm text-ink-muted">
						{watch.lastCheck.errorMessage}{watch.lastCheck.refunded ? " Its credits were refunded." : ""}
					</p>
				{/if}

				{#if changedText}
					<p class="text-sm font-medium text-amber-800 dark:text-amber-200">
						{watch.model.displayName} answered differently than the baseline.
					</p>
					<OutputDiff baseline={watch.baseline.text} latest={changedText} />
				{/if}

				{#if access?.canConfigure}
					<div class="flex flex-wrap items-start gap-2">
						{#if changedText}
							<button type="button" class="btn btn--primary btn--sm" disabled={busy}
								onclick={() => act(() => acceptComparisonWatch(orgId, quickCompareId), "Could not accept the answer")}>
								Accept as new baseline
							</button>
						{/if}
						<button type="button" class="btn btn--secondary btn--sm" disabled={busy || checkInFlight(watch)} aria-busy={checkInFlight(watch)}
							onclick={() => act(() => checkComparisonWatch(orgId, quickCompareId), "Could not start the check")}>
							{checkInFlight(watch) ? "Checking…" : `Check now (${creditsLabel})`}
						</button>
						<details class="text-sm">
							<summary class="link cursor-pointer py-1">Answer check settings</summary>
							<form class="mt-2 space-y-3" onsubmit={(event) => {
								event.preventDefault();
								if (thresholdProblem) return;
								void act(() => setComparisonWatch(orgId, quickCompareId, {
									enabled: true,
									similarityThreshold: threshold,
									// Sent only when changed: a saved choice that is now over the limit stays as it is.
									...(frequencyChanged ? { frequency: frequencyDraft || null } : {}),
								}), "Could not save the settings");
							}}>
								{#if limits}
									<FrequencyPicker
										id="{headingId}-frequency"
										label="Check the answer"
										bind:value={frequencyDraft}
										limit={limits.limit}
										emptyLabel="On the organization's schedule ({limits.orgSchedule})"
										emptyFrequency={limits.orgSchedule}
										creditsPerRun={credits}
										run="check"
									/>
								{/if}
								<div>
									<label class="form-label text-xs" for="{headingId}-threshold">Alert when the answer is less than this % similar</label>
									<input id="{headingId}-threshold" class="form-input mt-1 w-24" type="number" min="50" max="99" step="1" bind:value={thresholdDraft} aria-invalid={Boolean(thresholdProblem)} />
									{#if thresholdProblem}<p class="mt-1 text-xs text-danger">{thresholdProblem}</p>{/if}
									<p class="mt-1 text-xs text-ink-subtle">100% means the same answer. Lower values allow more rewording before an alert.</p>
								</div>
								<button type="submit" class="btn btn--secondary btn--sm" disabled={busy || Boolean(thresholdProblem) || !(thresholdChanged || frequencyChanged)}>Save</button>
							</form>
						</details>
					</div>
				{/if}
			{/if}
		</div>

		<div class="space-y-3 border-t border-line pt-3 {collapsible || changedText ? '' : 'lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0'}">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<h3 id="{headingId}-models" class="text-sm font-semibold">New models</h3>
					<p class="mt-0.5 text-xs text-ink-muted">Free · nothing runs until you compare</p>
				</div>
				{#if collapsible}
					<!-- The row above has this switch. -->
				{:else if access?.canConfigure}
					<Switch checked={newModelsOn} labelledby="{headingId}-models" disabled={busy} onToggle={toggleNewModels} />
				{:else}
					<span class="badge badge--neutral">{newModelsOn ? "On" : "Off"}</span>
				{/if}
			</div>
			{#if !newModelsOn}
				<p class="text-sm text-ink-muted">
					Get an alert when a model joins the registry that can do this task and costs no more than
					{watch?.model.displayName ?? "the chosen model"}.
					{#if found.length > 0}The {found.length} found earlier {found.length === 1 ? "comes" : "come"} back when you turn this on.{/if}
				</p>
			{:else}
				<span class="badge {found.length > 0 ? 'badge--info' : 'badge--neutral'}" role="status">{newModelsLabel(watch)}</span>
				<p class="text-sm text-ink-muted">
					Watching since {formatTime(watch?.newModels?.since)}{watch?.newModels?.lastScanAt ? ` · last scanned ${formatTime(watch.newModels.lastScanAt)}` : " · not scanned yet"}.
					Scans run on your organization's drift schedule.
				</p>
			{/if}
			{#if newModelsOn && found.length > 0 && watch}
				{#if found[0]?.chosenPrice !== null && found[0]?.chosenPrice !== undefined}
					<p class="text-sm text-ink-muted">
						{watch.model.displayName} costs {formatCombinedPrice(found[0].chosenPrice)}. These cost the same or less:
					</p>
				{/if}
				<ul class="divide-y divide-line rounded-lg border border-line" aria-label="New models found">
					{#each visibleFound as model (model.inferenceId)}
						<li class="flex flex-wrap items-center justify-between gap-2 p-3">
							<div class="min-w-0">
								<p class="wrap-anywhere text-sm font-medium">{model.displayName}</p>
								<p class="text-xs text-ink-muted">
									{formatCombinedPrice(model.price)} · found {formatTime(model.foundAt)}
								</p>
							</div>
							{#if access?.canConfigure}
								<div class="flex gap-2">
									<a class="btn btn--primary btn--sm" href={FIND_ROUTES.projectQuickCompareNew(watch.projectId, compareNewModelQuery(watch, model.inferenceId))}>Compare</a>
									<button type="button" class="btn btn--ghost btn--sm" disabled={busy} aria-label="Dismiss {model.displayName}"
										onclick={() => act(() => dismissNewModel(orgId, quickCompareId, model.inferenceId), "Could not dismiss the model")}>
										Dismiss
									</button>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
				{#if found.length > FOUND_SHOWN}
					<button type="button" class="link text-sm" aria-expanded={showAllFound} onclick={() => (showAllFound = !showAllFound)}>
						{showAllFound ? "Show fewer" : `Show all ${found.length}`}
					</button>
				{/if}
			{/if}
		</div>
		</div>
		{#if access && !access.canConfigure && !watch?.enabled && !newModelsOn}
			<p class="text-xs text-ink-subtle">Ask someone who can run comparisons to turn these on.</p>
		{/if}
	{/if}
{/snippet}

{#if loading}
	<p class="text-sm text-ink-subtle">Loading drift watch…</p>
{:else if unavailable?.code !== "FORBIDDEN" && collapsible}
	<WatchRow {headingId} title={watch?.choiceName ?? choice?.choiceName ?? "Watch"} href={comparisonHref} bind:open highlighted={linkedAlert !== null} {error}>
		{#snippet status()}
			<span>{watch?.model.displayName ?? choice?.model.displayName}</span>
			{#if watch?.enabled}<span class="badge {statusClass}" role="status">{lastCheckLabel(watch)}</span>{/if}
			{#if newModelsOn && found.length > 0}<span class="badge badge--info">{found.length} new {found.length === 1 ? "model" : "models"}</span>{/if}
			{#if watch?.enabled && watch.lastCheck?.status === "skipped"}<span class="basis-full">{watch.lastCheck.errorMessage}</span>{/if}
		{/snippet}
		{#snippet switches()}
			<WatchSwitch id="{headingId}-row-answer" label="Answer" note="{creditsLabel} per check" rowId={headingId} checked={Boolean(watch?.enabled)} canChange={Boolean(access?.canConfigure)} disabled={busy} onToggle={toggleAnswer} />
			<WatchSwitch id="{headingId}-row-models" label="New models" note="Free" rowId={headingId} checked={newModelsOn} canChange={Boolean(access?.canConfigure)} disabled={busy} onToggle={toggleNewModels} />
		{/snippet}
		{@render body()}
	</WatchRow>
{:else if unavailable?.code !== "FORBIDDEN"}
	<!-- Members who can't see drift data see nothing here. -->
	<section class="panel space-y-3 sm:p-5" aria-labelledby={headingId}>
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="min-w-0">
				<h2 id={headingId} class="section-title">
					{#if comparisonHref && watch}
						<a class="hover:underline" href={comparisonHref}>{watch.choiceName}</a>
					{:else}
						Watch for changes
					{/if}
				</h2>
				{#if watch && comparisonHref}
					<p class="text-sm text-ink-muted">{watch.model.displayName}</p>
				{/if}
			</div>
		</div>

		{@render body()}
		{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
	</section>
{/if}
