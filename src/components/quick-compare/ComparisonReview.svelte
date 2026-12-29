<script lang="ts">
	import { tick } from "svelte";
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import type { QuickCompareOutput, QuickCompareSnapshotModel } from "../../lib/quick-compare-api";
	import type { UnansweredModel } from "../../lib/quick-compare-runs";
	import { formatLatency, formatUsd } from "../../lib/provider-usage";
	import type { ModelRankRow } from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
	import { isTypingTarget, voteForKey, type VotePreference } from "../../lib/quick-compare-page";

	/**
	 * Reading and judging answers: two side by side with a vote bar pinned to the bottom of the
	 * screen, or every answer as a grid. A, B, T and P vote; N opens the next pair. A pair already
	 * voted on shows the vote, which can be changed.
	 */
	interface Props {
		models: QuickCompareSnapshotModel[];
		outputs: QuickCompareOutput[];
		rankRows: ModelRankRow[];
		/** Models in the run that gave nothing to compare. */
		unanswered: UnansweredModel[];
		/** The viewer's vote on the pair on screen, if any. */
		myVote: VotePreference | null;
		pairProgress: { rated: number; total: number };
		/** Voting is possible: the run finished and the viewer can run comparisons. */
		canVote: boolean;
		busy: boolean;
		/** The Review tab is showing, so its keyboard shortcuts apply. */
		visible: boolean;
		/** Models kept to test on a dataset. */
		finalistIds: readonly string[];
		/** A finalist is being saved. */
		savingFinalist: boolean;
		/** True when it saved. */
		onFinalist: (inferenceId: string, finalist: boolean) => Promise<boolean>;
		leftId: string;
		rightId: string;
		viewMode: "compare" | "gallery";
		focusPane: "none" | "left" | "right";
		syncScroll: boolean;
		blindMode: boolean;
		namesRevealed: boolean;
		mobilePane: "left" | "right";
		onBlindChange: (on: boolean) => void;
		/** Resolves true when the vote saved. */
		onVote: (preference: VotePreference) => Promise<boolean>;
		onNextPair: () => void;
		onShowResults: () => void;
	}

	let {
		models,
		outputs,
		rankRows,
		unanswered,
		myVote,
		pairProgress,
		canVote,
		busy,
		visible,
		finalistIds,
		savingFinalist,
		onFinalist,
		leftId = $bindable(),
		rightId = $bindable(),
		viewMode = $bindable(),
		focusPane = $bindable(),
		syncScroll = $bindable(),
		blindMode,
		namesRevealed = $bindable(),
		mobilePane = $bindable(),
		onBlindChange,
		onVote,
		onNextPair,
		onShowResults,
	}: Props = $props();

	let sectionEl = $state<HTMLElement | null>(null);
	let leftPaneEl = $state<HTMLElement | null>(null);
	let rightPaneEl = $state<HTMLElement | null>(null);
	/** The pair whose vote is being changed, so moving to another pair ends it. */
	let changingPair = $state<string | null>(null);
	let syncingScroll = false;
	let copiedSide = $state<"left" | "right" | null>(null);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;

	const showNames = $derived(!blindMode || namesRevealed);
	const leftModel = $derived(models.find((m) => m.inferenceId === leftId) ?? null);
	const rightModel = $derived(models.find((m) => m.inferenceId === rightId) ?? null);
	const leftOut = $derived(leftId ? outputFor(leftId) : undefined);
	const rightOut = $derived(rightId ? outputFor(rightId) : undefined);
	const voteOpen = $derived(canVote && Boolean(leftId && rightId) && leftId !== rightId && focusPane === "none" && viewMode === "compare");
	const pairKey = $derived(`${leftId}|${rightId}`);
	/** This pair has the viewer's vote. With names hidden the question is asked again. */
	const reviewed = $derived(myVote !== null && showNames && changingPair !== pairKey);
	const VOTE_TEXT: Record<VotePreference, string> = {
		left: "You preferred A",
		right: "You preferred B",
		tie: "You called it a tie",
		both_poor: "You marked both poor",
	};
	/** Only offer "Sync scroll" when an answer is long enough to scroll. */
	let scrollable = $state(false);
	$effect(() => {
		// The pair, the view and the tab decide which answers are on screen.
		pairKey; focusPane; viewMode; visible;
		const panes = [leftPaneEl, rightPaneEl].filter((el) => el !== null);
		const measure = () => { scrollable = panes.length === 2 && panes.some((el) => el.scrollHeight > el.clientHeight + 1); };
		const observer = new ResizeObserver(measure);
		for (const el of panes) observer.observe(el);
		measure();
		return () => observer.disconnect();
	});
	const allRated = $derived(pairProgress.total > 0 && pairProgress.rated >= pairProgress.total);
	const progressPercent = $derived(pairProgress.total > 0 ? Math.round((pairProgress.rated / pairProgress.total) * 100) : 0);

	function outputFor(inferenceId: string) {
		return outputs.find((o) => o.inferenceId === inferenceId);
	}

	function truncatePreview(text: string, maxLines = 6): string {
		const lines = text.split("\n");
		if (lines.length <= maxLines && text.length <= 480) return text;
		const clipped = lines.slice(0, maxLines).join("\n");
		return clipped.length > 480 ? `${clipped.slice(0, 480)}…` : `${clipped}\n…`;
	}

	function monthly(value: number | null | undefined): string {
		return value == null ? "—" : `$${value.toFixed(2)}`;
	}

	async function vote(preference: VotePreference) {
		if (await onVote(preference)) changingPair = null;
	}

	function onPaneScroll(side: "left" | "right") {
		if (!syncScroll || syncingScroll) return;
		const source = side === "left" ? leftPaneEl : rightPaneEl;
		const target = side === "left" ? rightPaneEl : leftPaneEl;
		if (!source || !target) return;
		syncingScroll = true;
		target.scrollTop = source.scrollTop;
		requestAnimationFrame(() => {
			syncingScroll = false;
		});
	}

	async function copyText(text: string, side: "left" | "right") {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			return;
		}
		copiedSide = side;
		clearTimeout(copiedTimer);
		copiedTimer = setTimeout(() => {
			if (copiedSide === side) copiedSide = null;
		}, 1600);
	}

	function pickModel(side: "A" | "B", inferenceId: string) {
		if (side === "A") leftId = inferenceId;
		else rightId = inferenceId;
	}

	/** Puts a model in the pair (beside the current left answer) and scrolls to it. */
	export async function openInCompare(inferenceId: string) {
		viewMode = "compare";
		focusPane = "none";
		if (!leftId || leftId === inferenceId) {
			leftId = inferenceId;
			rightId = models.find((m) => m.inferenceId !== inferenceId)?.inferenceId ?? "";
		} else {
			rightId = inferenceId;
		}
		mobilePane = leftId === inferenceId ? "left" : "right";
		if (blindMode) namesRevealed = false;
		await tick();
		sectionEl?.scrollIntoView({ block: "start", behavior: "smooth" });
		sectionEl?.focus({ preventScroll: true });
	}

	function onKeydown(event: KeyboardEvent) {
		if (!visible || busy || event.defaultPrevented) return;
		if (document.querySelector("dialog[open]")) return;
		const inField = isTypingTarget(event.target);
		if (reviewed) {
			if (!inField && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "n" && !allRated) {
				event.preventDefault();
				onNextPair();
			}
			return;
		}
		if (!voteOpen) return;
		const preference = voteForKey({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, inField });
		if (!preference) return;
		event.preventDefault();
		void vote(preference);
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet kbd(key: string)}
	<kbd class="kbd ml-1.5 hidden lg:inline-block">{key}</kbd>
{/snippet}

{#snippet paneActions(side: "left" | "right", text: string | undefined)}
	<div class="flex flex-wrap items-center gap-1">
		{#if rightId}
			<button type="button" class="btn btn--ghost btn--sm" onclick={() => (focusPane = focusPane === side ? "none" : side)}>
				{focusPane === side ? "Back to pair" : "Expand"}
			</button>
		{/if}
		<span class="relative inline-flex">
			<button
				type="button"
				class="btn btn--ghost btn--sm"
				onclick={() => text && copyText(text, side)}
				disabled={!text}
				aria-describedby={copiedSide === side ? `copied-${side}` : undefined}
			>
				{copiedSide === side ? "Copied" : "Copy"}
			</button>
			{#if copiedSide === side}
				<span id="copied-{side}" role="status" class="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-md dark:bg-white dark:text-slate-900">
					Text copied
				</span>
			{/if}
		</span>
	</div>
{/snippet}

{#snippet finalist(model: QuickCompareSnapshotModel)}
	{#if canVote}
		<label class="inline-flex min-h-8 items-center gap-2 text-sm text-ink-muted {savingFinalist ? 'cursor-wait' : 'cursor-pointer'}">
			<input
				type="checkbox"
				class="rounded border-line"
				checked={finalistIds.includes(model.inferenceId)}
				disabled={savingFinalist}
				aria-label="Keep {model.displayName} as a finalist"
				onchange={async (event) => {
					const box = event.currentTarget;
					if (!(await onFinalist(model.inferenceId, box.checked))) box.checked = !box.checked;
				}}
			/>
			Keep as finalist
		</label>
	{:else if finalistIds.includes(model.inferenceId)}
		<span class="badge badge--info">Finalist</span>
	{/if}
{/snippet}

{#snippet pane(side: "A" | "B", model: QuickCompareSnapshotModel | null, out: QuickCompareOutput | undefined)}
	{@const key = side === "A" ? "left" : "right"}
	<section
		class="{focusPane === 'none' && rightId && mobilePane !== key ? 'hidden lg:flex' : 'flex'} min-h-0 flex-col rounded-card border border-line bg-surface shadow-card {focusPane === key ? 'lg:col-span-2' : ''}"
		aria-label="Response {side}"
	>
		<header class="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-2.5">
			<div class="flex min-w-0 flex-1 items-center gap-2.5">
				{#if rightId}
					<span class="inline-grid size-6 shrink-0 place-items-center rounded-md bg-slate-900 text-xs font-semibold text-white dark:bg-white dark:text-slate-900">{side}</span>
				{/if}
				{#if showNames && models.length > 2}
					<select
						class="min-w-0 max-w-full truncate rounded-md bg-transparent py-1 text-sm font-semibold text-ink hover:bg-surface-muted"
						value={model?.inferenceId}
						onchange={(event) => pickModel(side, event.currentTarget.value)}
						aria-label="Model {side}"
					>
						{#each models as candidate (candidate.inferenceId)}
							<option value={candidate.inferenceId} disabled={candidate.inferenceId === (side === "A" ? rightId : leftId)}>{candidate.displayName}</option>
						{/each}
					</select>
				{:else}
					<h3 class="min-w-0 wrap-anywhere text-sm font-semibold text-ink">
						{showNames ? (model?.displayName ?? "Response") : "Hidden model"}
					</h3>
				{/if}
			</div>
			{#if showNames && (out?.latencyMs != null || out?.tokenCount != null)}
				<p class="shrink-0 text-xs tabular-nums text-ink-subtle">
					{#if out.latencyMs != null}{formatLatency(out.latencyMs)}{/if}{#if out.tokenCount != null}{out.latencyMs != null ? " · " : ""}{out.tokenCount} tokens{/if}
				</p>
			{/if}
		</header>
		<div
			bind:this={() => (side === "A" ? leftPaneEl : rightPaneEl), (el) => { if (side === "A") leftPaneEl = el; else rightPaneEl = el; }}
			class="min-h-24 flex-1 overflow-y-auto wrap-anywhere px-4 py-3 text-sm leading-relaxed text-ink {focusPane === 'none' ? 'max-h-[min(50vh,28rem)]' : 'max-h-[65vh]'}"
			onscroll={() => onPaneScroll(key)}
		>
			{#if out?.assets?.length}<GeneratedOutput assets={out.assets} />{/if}
			{#if out?.text?.trim()}<p class="whitespace-pre-wrap">{out.text.trim()}</p>{:else if !out?.assets?.length}<p>No output</p>{/if}
		</div>
		<footer class="flex flex-wrap items-center justify-between gap-x-3 border-t border-line px-3 py-1.5">
			<div class="pl-1">{#if showNames && model}{@render finalist(model)}{/if}</div>
			{@render paneActions(key, out?.text)}
		</footer>
	</section>
{/snippet}

<section class="scroll-mt-24 outline-none" aria-label="Review answers" tabindex="-1" bind:this={sectionEl}>
	{#if models.length > 1}
		<div class="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
			{#if showNames}
				<SegmentedControl
					options={[{ id: "compare", label: "Two at a time" }, { id: "gallery", label: `All responses (${models.length})` }]}
					value={viewMode}
					label="Review view"
					onChange={(next) => { viewMode = next; focusPane = "none"; }}
				/>
			{:else}
				<button type="button" class="btn btn--secondary btn--sm" onclick={() => (namesRevealed = true)}>Reveal model names</button>
			{/if}
			{#if viewMode === "compare"}
				<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
					{#if scrollable}
						<label class="hidden items-center gap-2 lg:flex">
							<input type="checkbox" bind:checked={syncScroll} class="rounded border-line" />
							Sync scroll
						</label>
					{/if}
					<label class="flex items-center gap-2" title="Hide model names until you vote">
						<input
							type="checkbox"
							checked={blindMode}
							onchange={(event) => onBlindChange(event.currentTarget.checked)}
							class="rounded border-line"
						/>
						Blind review
					</label>
				</div>
			{/if}
		</div>
	{/if}

	{#if viewMode === "gallery" && showNames && models.length > 1}
		<div class="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
			{#each models as model (model.inferenceId)}
				{@const out = outputFor(model.inferenceId)}
				{@const row = rankRows.find((r) => r.inferenceId === model.inferenceId)}
				<article class="flex flex-col rounded-card border border-line bg-surface p-4 shadow-card">
					<header class="mb-2 flex items-baseline justify-between gap-2">
						<h3 class="min-w-0 wrap-anywhere text-sm font-semibold">{model.displayName}</h3>
						{#if row?.meanStars != null}<span class="text-xs text-ink-subtle">★ {row.meanStars.toFixed(1)}</span>{/if}
					</header>
					{#if out?.assets?.length}<div class="mb-3"><GeneratedOutput assets={out.assets} /></div>{/if}
					<p class="line-clamp-6 flex-1 wrap-anywhere whitespace-pre-wrap text-sm text-ink">{truncatePreview(out?.text ?? "")}</p>
					{#if out?.usage || out?.latencyMs != null || out?.tokenCount != null}
						<div class="mt-3"><ResponseUsage latencyMs={out?.latencyMs} usage={out?.usage} tokenCount={out?.tokenCount} /></div>
					{/if}
					{#if out?.observedTestRunCostUsd != null || out?.costProjection}
						<div class="mt-2 space-y-0.5 text-xs text-ink-muted">
							{#if out.observedTestRunCostUsd != null}<p>Observed run {formatUsd(out.observedTestRunCostUsd)}</p>{/if}
							{#if out.costProjection}
								<p>
									Projected {out.costProjection.projectedCostPerRequestUsd == null ? "—" : formatUsd(out.costProjection.projectedCostPerRequestUsd)}/request ·
									{monthly(out.costProjection.projectedMonthlyCostUsd)}/month ·
									{monthly(out.costProjection.projectedAnnualCostUsd)}/year
								</p>
							{/if}
							{#if out.tokenCostAssumption}<p>{out.tokenCostAssumption}</p>{/if}
						</div>
					{/if}
					<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
						<button type="button" class="btn btn--secondary btn--sm" aria-label={`Compare ${model.displayName} side by side`} onclick={() => openInCompare(model.inferenceId)}>Compare side by side</button>
						{@render finalist(model)}
					</div>
				</article>
			{/each}
		</div>
	{:else}
		{#if leftId && rightId && focusPane === "none"}
			<div class="mb-3 flex gap-4 border-b border-line lg:hidden" role="group" aria-label="Response to read">
				<button type="button" class="min-h-11 border-b-2 border-transparent px-1 text-sm font-medium text-ink-muted aria-pressed:border-brand-600 aria-pressed:text-ink dark:aria-pressed:border-brand-400" aria-pressed={mobilePane === "left"} onclick={() => (mobilePane = "left")}>Response A</button>
				<button type="button" class="min-h-11 border-b-2 border-transparent px-1 text-sm font-medium text-ink-muted aria-pressed:border-brand-600 aria-pressed:text-ink dark:aria-pressed:border-brand-400" aria-pressed={mobilePane === "right"} onclick={() => (mobilePane = "right")}>Response B</button>
			</div>
		{/if}
		<div class="mb-3 grid gap-3 {focusPane === 'none' && rightId ? 'lg:grid-cols-2' : ''}">
			{#if focusPane !== "right"}{@render pane("A", leftModel, leftOut)}{/if}
			{#if focusPane !== "left" && rightId}{@render pane("B", rightModel, rightOut)}{/if}
		</div>

		{#if voteOpen}
			<div class="sticky bottom-3 z-10 rounded-card border border-line bg-surface/95 shadow-lg backdrop-blur {reviewed ? 'px-3 py-1.5 sm:p-3' : 'p-3'}">
				<div class="flex gap-3 sm:flex-row sm:items-center sm:justify-between {reviewed ? 'flex-wrap items-center justify-between gap-y-1' : 'flex-col'}">
					<div class="min-w-0 sm:flex-1">
						<h2 id="comparison-vote-title" class="text-sm font-semibold" role="status">
							{reviewed && myVote ? VOTE_TEXT[myVote] : "Which response fits better?"}
						</h2>
						{#if pairProgress.total > 1}
							<div class="mt-1.5 flex items-center gap-2">
								<div class="meter max-w-48" role="progressbar" aria-label="Pairs reviewed" aria-valuemin={0} aria-valuemax={pairProgress.total} aria-valuenow={pairProgress.rated}>
									<span class="meter-fill" style="width: {progressPercent}%"></span>
								</div>
								<span class="shrink-0 text-xs tabular-nums text-ink-muted">{pairProgress.rated} of {pairProgress.total} pairs</span>
							</div>
						{/if}
					</div>
					{#if reviewed}
						<div class="flex gap-1 sm:gap-2">
							<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={() => (changingPair = pairKey)}>Change vote</button>
							{#if !allRated}
								<button type="button" class="btn btn--primary btn--sm" onclick={onNextPair}>Next pair{@render kbd("N")}</button>
							{:else}
								<button type="button" class="btn btn--secondary btn--sm" onclick={onShowResults}>See results</button>
							{/if}
						</div>
					{:else}
						<div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-labelledby="comparison-vote-title">
							<button type="button" class="btn btn--secondary text-sm" disabled={busy} onclick={() => vote("left")}>A is better{@render kbd("A")}</button>
							<button type="button" class="btn btn--secondary text-sm" disabled={busy} onclick={() => vote("right")}>B is better{@render kbd("B")}</button>
							<button type="button" class="btn text-sm" disabled={busy} onclick={() => vote("tie")}>Tie{@render kbd("T")}</button>
							<button type="button" class="btn text-sm" disabled={busy} onclick={() => vote("both_poor")}>Both poor{@render kbd("P")}</button>
							{#if changingPair === pairKey}
								<button type="button" class="btn btn--ghost text-sm max-sm:col-span-2" disabled={busy} onclick={() => (changingPair = null)}>Keep my vote</button>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		{/if}
	{/if}

	{#if unanswered.length > 0 && showNames}
		<div class="notice notice--warning mt-4 px-4 py-3 text-sm" role="note">
			<p class="font-medium">{unanswered.length === 1 ? "1 model didn't answer" : `${unanswered.length} models didn't answer`}</p>
			<ul class="mt-1 space-y-0.5">
				{#each unanswered as model (model.inferenceId)}
					<li class="wrap-anywhere"><span class="font-medium">{model.displayName}:</span> {model.reason}</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>
