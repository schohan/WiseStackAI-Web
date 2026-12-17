<script lang="ts">
	/**
	 * Drift watch on a comparison's model choice, in two parts:
	 * - Answer changes: re-ask the chosen model on the drift schedule (paid). A changed answer shows
	 *   next to the baseline, and can become the new baseline.
	 * - New models: free alerts when a matching model joins the registry, each with a link to compare it.
	 */
	import { onDestroy, onMount } from "svelte";
	import OutputDiff from "./OutputDiff.svelte";
	import Switch from "../ui/Switch.svelte";
	import { FIND_ROUTES } from "../../lib/find/routes";
	import {
		acceptComparisonWatch,
		checkComparisonWatch,
		checkInFlight,
		compareNewModelQuery,
		dismissNewModel,
		fetchComparisonWatch,
		formatPricePer1k,
		lastCheckLabel,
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
		/** A watch the parent already loaded (the Watches tab); the panel loads its own otherwise. */
		initial?: { watch: PromptWatchView; access: PromptWatchAccess };
		/** Link to the comparison, shown on the Watches tab. */
		comparisonHref?: string;
		/** Whether the comparison has a model choice; without one the panel explains what to do first. */
		hasChoice?: boolean;
		onchange?: (watch: PromptWatchView) => void;
		/** One compact row (name, model, switches, status) that opens to the details: the Watches tab. */
		collapsible?: boolean;
		/** Start open; with collapsible only. */
		defaultOpen?: boolean;
	}

	let { orgId, quickCompareId, initial, comparisonHref, hasChoice = true, onchange, collapsible = false, defaultOpen = false }: Props = $props();
	// svelte-ignore state_referenced_locally
	let open = $state(defaultOpen);

	// The initial props seed local state; the panel owns the watch after that.
	let watch = $state<PromptWatchView | null>(null);
	let access = $state<PromptWatchAccess | null>(null);
	let unavailable = $state<PromptWatchUnavailableError | null>(null);
	let loading = $state(true);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let thresholdDraft = $state("0.85");
	let pollTimer: ReturnType<typeof setTimeout> | null = null;
	const headingId = `choice-watch-${Math.random().toString(36).slice(2, 8)}`;

	function apply(next: { watch: PromptWatchView | null; access: PromptWatchAccess }) {
		watch = next.watch;
		access = next.access;
		if (next.watch) {
			thresholdDraft = String(next.watch.similarityThreshold);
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

	const threshold = $derived(Number(thresholdDraft));
	const thresholdProblem = $derived(
		Number.isFinite(threshold) && threshold >= 0.5 && threshold <= 0.99 ? null : "Use a number from 0.5 to 0.99.",
	);
	const thresholdChanged = $derived(watch !== null && !thresholdProblem && threshold !== watch.similarityThreshold);
	const credits = $derived(access?.creditsPerCheck ?? 1);
	const creditsLabel = $derived(`${credits} ${credits === 1 ? "credit" : "credits"}`);

	function formatTime(iso: string | null | undefined) {
		if (!iso) return "";
		return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
	}

	const statusClass = $derived.by(() => {
		const status = watch?.enabled ? watch.lastCheck?.status : undefined;
		if (status === "changed" && !watch?.lastCheck?.acceptedAt) return "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200";
		if (status === "same") return "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200";
		if (status === "failed") return "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200";
		return "bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300";
	});
	const newModelsOn = $derived(Boolean(watch?.newModels?.enabled));
	const found = $derived(watch?.newModels?.found ?? []);
	/** How many found models show before "Show all". */
	const FOUND_SHOWN = 3;
	let showAllFound = $state(false);
	const visibleFound = $derived(showAllFound ? found : found.slice(0, FOUND_SHOWN));
	const chipNeutral = "bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300";
	const chipNews = "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200";
	const changedText = $derived(
		watch?.enabled && watch.lastCheck?.status === "changed" && !watch.lastCheck.acceptedAt ? watch.lastCheck.text : null,
	);
</script>

{#snippet body()}
	{#if unavailable?.code === "FEATURE_DISABLED"}
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Drift monitoring is off for your organization. An admin can turn it on to re-check this model choice on a schedule.
		</p>
	{:else if !hasChoice}
		<p class="text-sm text-slate-600 dark:text-slate-400">Choose a model first. Then you can watch its answer, and watch for new models.</p>
	{:else}
		<div class="space-y-3">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<h3 id="{headingId}-answer" class="text-sm font-semibold">Answer changes</h3>
					<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{creditsLabel} per check · on your drift schedule</p>
				</div>
				{#if collapsible}
					<!-- The row above has this switch. -->
				{:else if access?.canConfigure}
					<Switch checked={Boolean(watch?.enabled)} labelledby="{headingId}-answer" disabled={busy} onToggle={() =>
						act(() => setComparisonWatch(orgId, quickCompareId, { enabled: !watch?.enabled }), watch?.enabled ? "Could not turn off the answer check" : "Could not turn on the answer check")} />
				{:else}
					<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {chipNeutral}">{watch?.enabled ? "On" : "Off"}</span>
				{/if}
			</div>
			{#if !watch?.enabled}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Re-ask the chosen model this prompt and get an alert when its answer changes.
				</p>
			{:else}
				<span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium {statusClass}" role="status">{lastCheckLabel(watch)}</span>
				<dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
					<dt class="text-slate-500 dark:text-slate-400">Baseline</dt>
					<dd>{watch.baseline.source === "check" ? "Accepted from a check" : "The chosen answer"}, {formatTime(watch.baseline.capturedAt)}</dd>
					{#if watch.lastCheck}
						<dt class="text-slate-500 dark:text-slate-400">Last check</dt>
						<dd>
							{formatTime(watch.lastCheck.finishedAt ?? watch.lastCheck.queuedAt)}{#if watch.lastCheck.similarity !== null}{` · similarity ${watch.lastCheck.similarity.toFixed(2)}`}{/if}{` · ${watch.lastCheck.trigger}`}
						</dd>
					{/if}
					<dt class="text-slate-500 dark:text-slate-400">Alert below</dt>
					<dd>similarity {watch.similarityThreshold.toFixed(2)}</dd>
				</dl>
				{#if watch.lastCheck?.status === "failed" || watch.lastCheck?.status === "skipped"}
					<p class="text-sm text-slate-700 dark:text-slate-300">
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
							<form class="mt-2 flex flex-wrap items-end gap-2" onsubmit={(event) => {
								event.preventDefault();
								if (!thresholdProblem) void act(() => setComparisonWatch(orgId, quickCompareId, { enabled: true, similarityThreshold: threshold }), "Could not save the threshold");
							}}>
								<div>
									<label class="form-label text-xs" for="{headingId}-threshold">Alert when similarity is below</label>
									<input id="{headingId}-threshold" class="form-input mt-1 w-24" type="number" min="0.5" max="0.99" step="0.01" bind:value={thresholdDraft} aria-invalid={Boolean(thresholdProblem)} />
								</div>
								<button type="submit" class="btn btn--sm" disabled={busy || !thresholdChanged}>Save</button>
							</form>
							{#if thresholdProblem}<p class="mt-1 text-xs text-danger">{thresholdProblem}</p>{/if}
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">1.00 means the same answer. Lower values allow more rewording before an alert.</p>
						</details>
					</div>
				{/if}
			{/if}
		</div>

		<div class="space-y-3 border-t border-slate-200 pt-3 dark:border-gray-700">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<h3 id="{headingId}-models" class="text-sm font-semibold">New models</h3>
					<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-400">Free · nothing runs until you compare</p>
				</div>
				{#if collapsible}
					<!-- The row above has this switch. -->
				{:else if access?.canConfigure}
					<Switch checked={newModelsOn} labelledby="{headingId}-models" disabled={busy} onToggle={() =>
						act(() => setNewModelWatch(orgId, quickCompareId, !newModelsOn), newModelsOn ? "Could not turn off the new model watch" : "Could not turn on the new model watch")} />
				{:else}
					<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {chipNeutral}">{newModelsOn ? "On" : "Off"}</span>
				{/if}
			</div>
			{#if !newModelsOn}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Get an alert when a model joins the registry that can do this task and costs no more than
					{watch?.model.displayName ?? "the chosen model"}.
				</p>
			{:else}
				<span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium {found.length > 0 ? chipNews : chipNeutral}" role="status">{newModelsLabel(watch)}</span>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Watching since {formatTime(watch?.newModels?.since)}{watch?.newModels?.lastScanAt ? ` · last scanned ${formatTime(watch.newModels.lastScanAt)}` : " · not scanned yet"}.
					Scans run on your organization's drift schedule.
				</p>
			{/if}
			{#if found.length > 0 && watch}
				{#if found[0]?.chosenPrice !== null && found[0]?.chosenPrice !== undefined}
					<p class="text-sm text-slate-600 dark:text-slate-400">
						{watch.model.displayName} costs {formatPricePer1k(found[0].chosenPrice)}. These cost the same or less:
					</p>
				{/if}
				<ul class="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-gray-700 dark:border-gray-700" aria-label="New models found">
					{#each visibleFound as model (model.inferenceId)}
						<li class="flex flex-wrap items-center justify-between gap-2 p-3">
							<div class="min-w-0">
								<p class="wrap-anywhere text-sm font-medium">{model.displayName}</p>
								<p class="text-xs text-slate-600 dark:text-slate-400">
									{formatPricePer1k(model.price)} · found {formatTime(model.foundAt)}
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
		{#if access && !access.canConfigure && !watch?.enabled && !newModelsOn}
			<p class="text-xs text-slate-500 dark:text-slate-400">Ask someone who can configure drift monitoring to turn these on.</p>
		{/if}
	{/if}
{/snippet}

{#if loading}
	<p class="text-sm text-slate-500 dark:text-slate-400">Loading drift watch…</p>
{:else if unavailable?.code !== "FORBIDDEN" && collapsible}
	<section class="panel p-0" aria-labelledby={headingId}>
		<div class="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-5">
			<div class="min-w-0 flex-1 basis-56">
				<h3 id={headingId} class="text-sm font-semibold">
					{#if comparisonHref && watch}<a class="hover:underline" href={comparisonHref}>{watch.choiceName}</a>{:else}{watch?.choiceName ?? "Watch"}{/if}
				</h3>
				<p class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
					<span>{watch?.model.displayName}</span>
					{#if watch?.enabled}<span class="rounded-full px-2 py-px font-medium {statusClass}" role="status">{lastCheckLabel(watch)}</span>{/if}
					{#if newModelsOn && found.length > 0}<span class="badge badge--info">{found.length} new {found.length === 1 ? "model" : "models"}</span>{/if}
				</p>
			</div>
			{#if hasChoice && unavailable?.code !== "FEATURE_DISABLED"}
				<div class="flex items-center gap-2" title="{creditsLabel} per check · on your drift schedule">
					<span id="{headingId}-row-answer" class="text-sm text-ink-muted">Answer</span>
					{#if access?.canConfigure}
						<Switch checked={Boolean(watch?.enabled)} labelledby="{headingId}-row-answer {headingId}" disabled={busy} onToggle={() =>
							act(() => setComparisonWatch(orgId, quickCompareId, { enabled: !watch?.enabled }), watch?.enabled ? "Could not turn off the answer check" : "Could not turn on the answer check")} />
					{:else}
						<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {chipNeutral}">{watch?.enabled ? "On" : "Off"}</span>
					{/if}
				</div>
				<div class="flex items-center gap-2" title="Free · nothing runs until you compare">
					<span id="{headingId}-row-models" class="text-sm text-ink-muted">New models</span>
					{#if access?.canConfigure}
						<Switch checked={newModelsOn} labelledby="{headingId}-row-models {headingId}" disabled={busy} onToggle={() =>
							act(() => setNewModelWatch(orgId, quickCompareId, !newModelsOn), newModelsOn ? "Could not turn off the new model watch" : "Could not turn on the new model watch")} />
					{:else}
						<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {chipNeutral}">{newModelsOn ? "On" : "Off"}</span>
					{/if}
				</div>
			{/if}
			<button type="button" class="btn btn--ghost btn--sm" aria-expanded={open} aria-controls="{headingId}-details" onclick={() => (open = !open)}>
				{open ? "Hide details" : "Details"}
				<svg class="size-4 transition-transform {open ? 'rotate-180' : ''}" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" /></svg>
			</button>
		</div>
		{#if open}
			<div id="{headingId}-details" class="space-y-3 border-t border-line px-4 py-4 sm:px-5">
				{@render body()}
			</div>
		{/if}
		{#if error}<p role="alert" class="px-4 pb-3 text-sm text-danger sm:px-5">{error}</p>{/if}
	</section>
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
					<p class="text-sm text-slate-600 dark:text-slate-400">{watch.model.displayName}</p>
				{/if}
			</div>
		</div>

		{@render body()}
		{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
	</section>
{/if}
