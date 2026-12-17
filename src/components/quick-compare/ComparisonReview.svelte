<script lang="ts">
	import { tick } from "svelte";
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import type { QuickCompareOutput, QuickCompareSnapshotModel } from "../../lib/quick-compare-api";
	import type { ModelRankRow } from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
	import { isTypingTarget, voteForKey, type VotePreference } from "../../lib/quick-compare-page";

	/**
	 * Reading and judging answers: two side by side with a vote bar pinned to the bottom of the
	 * screen, or every answer as a grid. A, B, T and P vote; N opens the next pair.
	 */
	interface Props {
		models: QuickCompareSnapshotModel[];
		outputs: QuickCompareOutput[];
		rankRows: ModelRankRow[];
		pairProgress: { rated: number; total: number };
		/** Voting is possible: the run finished and the viewer can run comparisons. */
		canVote: boolean;
		busy: boolean;
		/** The Review tab is showing, so its keyboard shortcuts apply. */
		visible: boolean;
		leftId: string;
		rightId: string;
		viewMode: "compare" | "gallery";
		focusPane: "none" | "left" | "right";
		syncScroll: boolean;
		blindMode: boolean;
		namesRevealed: boolean;
		voteSaved: boolean;
		mobilePane: "left" | "right";
		onVote: (preference: VotePreference) => void;
		onNextPair: () => void;
		onShowResults: () => void;
	}

	let {
		models,
		outputs,
		rankRows,
		pairProgress,
		canVote,
		busy,
		visible,
		leftId = $bindable(),
		rightId = $bindable(),
		viewMode = $bindable(),
		focusPane = $bindable(),
		syncScroll = $bindable(),
		blindMode = $bindable(),
		namesRevealed = $bindable(),
		voteSaved = $bindable(),
		mobilePane = $bindable(),
		onVote,
		onNextPair,
		onShowResults,
	}: Props = $props();

	let sectionEl = $state<HTMLElement | null>(null);
	let leftPaneEl = $state<HTMLElement | null>(null);
	let rightPaneEl = $state<HTMLElement | null>(null);
	let syncingScroll = false;
	let copiedSide = $state<"left" | "right" | null>(null);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;

	const showNames = $derived(!blindMode || namesRevealed);
	const leftModel = $derived(models.find((m) => m.inferenceId === leftId) ?? null);
	const rightModel = $derived(models.find((m) => m.inferenceId === rightId) ?? null);
	const leftOut = $derived(leftId ? outputFor(leftId) : undefined);
	const rightOut = $derived(rightId ? outputFor(rightId) : undefined);
	const voteOpen = $derived(canVote && Boolean(leftId && rightId) && leftId !== rightId && focusPane === "none" && viewMode === "compare");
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

	function usd(value: number | null | undefined, digits = 4): string {
		return value == null ? "—" : `$${value.toFixed(digits)}`;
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
		voteSaved = false;
	}

	/** Puts a model in the pair (beside the current left answer) and scrolls to it. */
	export async function openInCompare(inferenceId: string) {
		viewMode = "compare";
		voteSaved = false;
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
		if (voteSaved) {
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
		onVote(preference);
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet kbd(key: string)}
	<kbd class="ml-1.5 hidden rounded border border-current/25 px-1 font-sans text-[10px] leading-4 opacity-70 lg:inline">{key}</kbd>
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

{#snippet pane(side: "A" | "B", model: QuickCompareSnapshotModel | null, out: QuickCompareOutput | undefined)}
	{@const key = side === "A" ? "left" : "right"}
	<section
		class="{focusPane === 'none' && rightId && mobilePane !== key ? 'hidden lg:flex' : 'flex'} min-h-0 flex-col rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900 {focusPane === key ? 'lg:col-span-2' : ''}"
		aria-label="Response {side}"
	>
		<header class="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-200 px-4 py-2.5 dark:border-gray-700">
			<div class="flex min-w-0 flex-1 items-center gap-2.5">
				{#if rightId}
					<span class="inline-grid size-6 shrink-0 place-items-center rounded-md bg-slate-900 text-xs font-semibold text-white dark:bg-white dark:text-slate-900">{side}</span>
				{/if}
				{#if showNames && models.length > 2}
					<select
						class="min-w-0 max-w-full truncate rounded-md bg-transparent py-1 text-sm font-semibold text-slate-900 hover:bg-slate-50 dark:text-white dark:hover:bg-gray-800"
						value={model?.inferenceId}
						onchange={(event) => pickModel(side, event.currentTarget.value)}
						aria-label="Model {side}"
					>
						{#each models as candidate (candidate.inferenceId)}
							<option value={candidate.inferenceId} disabled={candidate.inferenceId === (side === "A" ? rightId : leftId)}>{candidate.displayName}</option>
						{/each}
					</select>
				{:else}
					<h3 class="min-w-0 wrap-anywhere text-sm font-semibold text-slate-900 dark:text-white">
						{showNames ? (model?.displayName ?? "Response") : "Hidden model"}
					</h3>
				{/if}
			</div>
			{#if showNames && (out?.latencyMs != null || out?.tokenCount != null)}
				<p class="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
					{#if out.latencyMs != null}{out.latencyMs} ms{/if}{#if out.tokenCount != null}{out.latencyMs != null ? " · " : ""}{out.tokenCount} tokens{/if}
				</p>
			{/if}
		</header>
		<div
			bind:this={() => (side === "A" ? leftPaneEl : rightPaneEl), (el) => { if (side === "A") leftPaneEl = el; else rightPaneEl = el; }}
			class="min-h-24 flex-1 overflow-y-auto wrap-anywhere whitespace-pre-wrap px-4 py-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100 {focusPane === 'none' ? 'max-h-[min(50vh,28rem)]' : 'max-h-[65vh]'}"
			onscroll={() => onPaneScroll(key)}
		>
			{#if out?.assets?.length}<GeneratedOutput assets={out.assets} />{/if}
			{out?.text || (out?.assets?.length ? "" : "No output")}
		</div>
		<footer class="flex justify-end border-t border-slate-100 px-3 py-1.5 dark:border-gray-800">
			{@render paneActions(key, out?.text)}
		</footer>
	</section>
{/snippet}

<section class="scroll-mt-24 outline-none" aria-label="Review answers" tabindex="-1" bind:this={sectionEl}>
	{#if models.length > 1}
		<div class="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
			{#if showNames}
				<div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm dark:border-gray-700 dark:bg-gray-900" role="group" aria-label="Review view">
					<button type="button" class="rounded-md px-3 py-1 {viewMode === 'compare' ? 'bg-slate-100 font-medium text-slate-900 dark:bg-gray-800 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}" aria-pressed={viewMode === "compare"} onclick={() => { viewMode = "compare"; focusPane = "none"; }}>Side by side</button>
					<button type="button" class="rounded-md px-3 py-1 {viewMode === 'gallery' ? 'bg-slate-100 font-medium text-slate-900 dark:bg-gray-800 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}" aria-pressed={viewMode === "gallery"} onclick={() => { viewMode = "gallery"; focusPane = "none"; }}>All responses ({models.length})</button>
				</div>
			{:else}
				<button type="button" class="btn btn--secondary btn--sm" onclick={() => (namesRevealed = true)}>Reveal model names</button>
			{/if}
			{#if viewMode === "compare"}
				<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
					<label class="hidden items-center gap-2 lg:flex">
						<input type="checkbox" bind:checked={syncScroll} class="rounded border-slate-300" />
						Sync scroll
					</label>
					<label class="flex items-center gap-2" title="Hide model names until you vote">
						<input
							type="checkbox"
							checked={blindMode}
							onchange={(event) => {
								blindMode = event.currentTarget.checked;
								namesRevealed = !blindMode;
								focusPane = "none";
								voteSaved = false;
							}}
							class="rounded border-slate-300"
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
				<article class="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-gray-700 dark:bg-gray-900">
					<header class="mb-2 flex items-baseline justify-between gap-2">
						<h3 class="min-w-0 wrap-anywhere text-sm font-semibold">{model.displayName}</h3>
						<span class="text-xs text-slate-500 dark:text-slate-400">
							{#if row?.meanStars != null}★ {row.meanStars.toFixed(1)}{:else}{model.finalScore.toFixed(1)}{/if}
						</span>
					</header>
					{#if out?.assets?.length}<div class="mb-3"><GeneratedOutput assets={out.assets} /></div>{/if}
					<p class="line-clamp-6 flex-1 wrap-anywhere whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{truncatePreview(out?.text ?? "")}</p>
					{#if out?.usage || out?.latencyMs != null || out?.tokenCount != null}
						<div class="mt-3"><ResponseUsage latencyMs={out?.latencyMs} usage={out?.usage} tokenCount={out?.tokenCount} /></div>
					{/if}
					{#if out?.observedTestRunCostUsd != null || out?.costProjection}
						<div class="mt-2 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
							<p>Observed run {usd(out.observedTestRunCostUsd, 6)}</p>
							{#if out.costProjection}
								<p>
									Projected {usd(out.costProjection.projectedCostPerRequestUsd, 6)}/request ·
									{usd(out.costProjection.projectedMonthlyCostUsd, 2)}/month ·
									{usd(out.costProjection.projectedAnnualCostUsd, 2)}/year
								</p>
							{/if}
							{#if out.tokenCostAssumption}<p>{out.tokenCostAssumption}</p>{/if}
						</div>
					{/if}
					<button type="button" class="btn btn--secondary btn--sm mt-3 self-start" aria-label={`Compare ${model.displayName} side by side`} onclick={() => openInCompare(model.inferenceId)}>Compare side by side</button>
				</article>
			{/each}
		</div>
	{:else}
		{#if leftId && rightId && focusPane === "none"}
			<div class="mb-3 flex gap-4 border-b border-slate-200 lg:hidden dark:border-gray-800" role="group" aria-label="Response to read">
				<button type="button" class="min-h-11 border-b-2 border-transparent px-1 text-sm font-medium text-slate-600 aria-pressed:border-brand-600 aria-pressed:text-slate-900 dark:text-slate-400 dark:aria-pressed:border-brand-400 dark:aria-pressed:text-white" aria-pressed={mobilePane === "left"} onclick={() => (mobilePane = "left")}>Response A</button>
				<button type="button" class="min-h-11 border-b-2 border-transparent px-1 text-sm font-medium text-slate-600 aria-pressed:border-brand-600 aria-pressed:text-slate-900 dark:text-slate-400 dark:aria-pressed:border-brand-400 dark:aria-pressed:text-white" aria-pressed={mobilePane === "right"} onclick={() => (mobilePane = "right")}>Response B</button>
			</div>
		{/if}
		<div class="mb-3 grid gap-3 {focusPane === 'none' && rightId ? 'lg:grid-cols-2' : ''}">
			{#if focusPane !== "right"}{@render pane("A", leftModel, leftOut)}{/if}
			{#if focusPane !== "left" && rightId}{@render pane("B", rightModel, rightOut)}{/if}
		</div>

		{#if voteOpen}
			<div class="sticky bottom-3 z-10 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-900/95">
				<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div class="min-w-0 sm:flex-1">
						<h2 id="comparison-vote-title" class="text-sm font-semibold" role="status">
							{voteSaved ? (allRated ? "All pairs reviewed" : "Vote saved") : "Which response fits better?"}
						</h2>
						{#if pairProgress.total > 1}
							<div class="mt-1.5 flex items-center gap-2">
								<div class="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-slate-200 dark:bg-gray-700" role="progressbar" aria-label="Pairs reviewed" aria-valuemin={0} aria-valuemax={pairProgress.total} aria-valuenow={pairProgress.rated}>
									<div class="h-full rounded-full bg-brand-600 transition-[width] dark:bg-brand-400" style="width: {progressPercent}%"></div>
								</div>
								<span class="shrink-0 text-xs tabular-nums text-slate-600 dark:text-slate-400">{pairProgress.rated} of {pairProgress.total} pairs</span>
							</div>
						{/if}
					</div>
					{#if voteSaved}
						{#if !allRated}
							<button type="button" class="btn btn--primary text-sm" onclick={onNextPair}>Next pair{@render kbd("N")}</button>
						{:else}
							<button type="button" class="btn btn--primary text-sm" onclick={onShowResults}>See results</button>
						{/if}
					{:else}
						<div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-labelledby="comparison-vote-title">
							<button type="button" class="btn btn--secondary text-sm" disabled={busy} onclick={() => onVote("left")}>A is better{@render kbd("A")}</button>
							<button type="button" class="btn btn--secondary text-sm" disabled={busy} onclick={() => onVote("right")}>B is better{@render kbd("B")}</button>
							<button type="button" class="btn text-sm" disabled={busy} onclick={() => onVote("tie")}>Tie{@render kbd("T")}</button>
							<button type="button" class="btn text-sm" disabled={busy} onclick={() => onVote("both_poor")}>Both poor{@render kbd("P")}</button>
						</div>
					{/if}
				</div>
			</div>
		{/if}
	{/if}
</section>
