<script lang="ts">
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import SortHeader from "../ui/SortHeader.svelte";
	import type { TableSort } from "../../lib/table-sort";
	import {
		QUICK_COMPARE_ELO_MIN_VOTES,
		type LeaderboardSource,
	} from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import {
		LEADER_MIN_VOTES,
		RESULT_COLUMNS,
		costComparison,
		costPer1000,
		readResultsView,
		saveResultsView,
		sortResults,
		type LeaderboardRow,
		type ResultColumn,
		type ResultsView,
	} from "../../lib/quick-compare-page";
	import { evidenceText } from "../../lib/approval-evidence";
	import { casesText, type DatasetScore } from "../../lib/comparison-dataset-test";
	import { checkMustHaves, meetsMustHaves, type MustHaveCheck, type MustHaves } from "../../lib/must-haves";
	import type { QuickCompareOutput } from "../../lib/quick-compare-api";
	import type { UnansweredModel } from "../../lib/quick-compare-runs";
	import { formatLatency } from "../../lib/provider-usage";

	/**
	 * Results: every model ranked by how often reviewers (or the judge) preferred it, as cards with a
	 * piece of each answer or as a table that sorts. Sorting never changes a model's rank.
	 */
	interface Props {
		rows: LeaderboardRow[];
		outputs: QuickCompareOutput[];
		/** Models in the run that gave nothing to compare, listed last. */
		unanswered: UnansweredModel[];
		source: LeaderboardSource;
		hasJudgeVotes: boolean;
		hasHumanVotes: boolean;
		decisiveVotes: number;
		/** Show the score column: several completed runs make the rating meaningful. */
		showScore: boolean;
		/** The saved choice, when it is from the current run. */
		chosenInferenceId?: string | null;
		/** What the dataset scores measure; null hides the column until a test has finished. */
		datasetLabel?: string | null;
		/** Models that were tested but have no answer here. */
		datasetOthers?: number;
		/** The full results behind a dataset score. */
		datasetHref?: (score: DatasetScore) => string;
		/** The model approved, or waiting for approval, by inference id. */
		approval?: { inferenceId: string; label: string; tone: string } | null;
		mustHaves?: MustHaves | null;
		/** Leave out the models over them. */
		onlyMeeting?: boolean;
		/** The model approved for this scenario now, when it is in this run. */
		currentModelId?: string | null;
		canChoose: boolean;
		/** Models kept to test on a dataset. */
		finalistIds: readonly string[];
		/** A finalist is being saved. */
		savingFinalist: boolean;
		/** True when it saved. */
		onFinalist: (inferenceId: string, finalist: boolean) => Promise<boolean>;
		/** Opens the dataset test; absent when the viewer can't run one. */
		onTestFinalists?: () => void;
		onSourceChange: (source: LeaderboardSource) => void;
		onCompare: (inferenceId: string) => void;
		onChoose: (inferenceId: string) => void;
		onStartReview: () => void;
	}

	let {
		rows,
		outputs,
		unanswered,
		source,
		hasJudgeVotes,
		hasHumanVotes,
		decisiveVotes,
		showScore,
		chosenInferenceId = null,
		datasetLabel = null,
		datasetOthers = 0,
		datasetHref,
		approval = null,
		mustHaves = null,
		onlyMeeting = false,
		currentModelId = null,
		canChoose,
		finalistIds,
		savingFinalist,
		onFinalist,
		onTestFinalists,
		onSourceChange,
		onCompare,
		onChoose,
		onStartReview,
	}: Props = $props();

	const ranked = $derived(rows.filter((row) => row.rank !== null));
	const leader = $derived(decisiveVotes > 0 ? ranked[0] : undefined);
	/** Enough votes to call the model ahead the leader, not just ahead. */
	const settled = $derived(decisiveVotes >= LEADER_MIN_VOTES);
	/** The viewer can keep finalists, or there are some to see. */
	const showFinalists = $derived(canChoose || finalistIds.length > 0);
	const finalistCount = $derived(finalistIds.length);
	let view = $state<ResultsView>(readResultsView());
	let sort = $state<TableSort | null>(null);
	/** The filter never changes a rank or who leads. */
	const shown = $derived(onlyMeeting ? rows.filter((row) => meetsMustHaves(mustHaves, row)) : rows);
	const sorted = $derived(sortResults(shown, sort));
	const latencies = $derived(rows.flatMap((row) => (row.latencyMs === null ? [] : [row.latencyMs])));
	/** Marked only when there is a slower one to tell it from. */
	const fastest = $derived(latencies.length > 1 && Math.min(...latencies) < Math.max(...latencies) ? Math.min(...latencies) : null);
	const costs = $derived(rows.map((row) => row.costUsd));
	const datasetValues = $derived(rows.flatMap((row) => (row.dataset ? [row.dataset.value] : [])));
	/** Marked only when there is a lower one to tell it from. */
	const bestDataset = $derived(datasetValues.length > 1 && Math.max(...datasetValues) > Math.min(...datasetValues) ? Math.max(...datasetValues) : null);
	const showCost = $derived(rows.some((row) => row.costUsd !== null));
	const sourceLabel = $derived(source === "llm_judge" ? "Model judge votes" : source === "both" ? "Reviewer and judge votes" : "Reviewer votes");
	const sources = $derived(
		[
			{ id: "human" as const, label: "Reviewer" },
			{ id: "llm_judge" as const, label: "Judge" },
			...(hasHumanVotes ? [{ id: "both" as const, label: "Combined" }] : []),
		],
	);

	const sortColumns = $derived<ResultColumn[]>(["model", "preferred", ...(datasetLabel ? (["dataset"] as const) : []), ...(showScore ? (["score"] as const) : []), "latency", ...(showCost ? (["cost"] as const) : [])]);

	function overLimit(row: LeaderboardRow, id: MustHaveCheck["id"]): boolean {
		return checkMustHaves(mustHaves, row).some((item) => item.id === id && item.state === "over");
	}

	function pickView(next: ResultsView) {
		view = next;
		saveResultsView(next);
	}

	function percent(rate: number | null) {
		return rate === null ? 0 : Math.round(rate * 100);
	}
</script>

{#snippet marks(row: LeaderboardRow)}
	{#if row.inferenceId === leader?.inferenceId}<span class="badge {settled ? 'badge--warning' : 'badge--neutral'}">{settled ? "Leading" : "Ahead so far"}</span>{/if}
	{#if row.inferenceId === chosenInferenceId}<span class="badge badge--success">Chosen</span>{/if}
	{#if row.inferenceId === approval?.inferenceId}<span class="badge {approval.tone}">{approval.label}</span>{/if}
	{#if row.inferenceId === currentModelId && !(row.inferenceId === approval?.inferenceId && approval.label === "Approved")}<span class="badge badge--info">Current model</span>{/if}
{/snippet}

{#snippet preferred(row: LeaderboardRow)}
	{#if row.compared > 0}
		<div class="flex items-center gap-2">
			<div class="meter w-24 shrink-0" aria-hidden="true">
				<span class="meter-fill {settled && row.inferenceId === leader?.inferenceId ? 'meter-fill--warning' : ''}" style="width: {percent(row.preferenceRate)}%"></span>
			</div>
			<span class="whitespace-nowrap text-xs text-ink-muted">
				{row.wins} of {row.compared}{row.ties > 0 ? ` · ${row.ties} tied` : ""}
			</span>
		</div>
	{:else}
		<span class="text-xs">Not compared yet</span>
	{/if}
{/snippet}

{#snippet datasetScore(row: LeaderboardRow)}
	{#if row.dataset}
		{@const best = row.dataset.value === bestDataset}
		<a class="link {best ? 'font-semibold' : ''}" href={datasetHref?.(row.dataset)} aria-label="Dataset score {row.dataset.text} for {row.displayName}. See full results">{row.dataset.text}</a>
		<span class="block text-xs text-ink-subtle">{[best ? "Highest" : null, casesText(row.dataset.cases)].filter(Boolean).join(" · ")}</span>
	{:else}
		<span class="text-xs text-ink-subtle">Not tested</span>
	{/if}
{/snippet}

{#snippet finalist(row: LeaderboardRow, labelled: boolean)}
	{@const kept = finalistIds.includes(row.inferenceId)}
	{#if canChoose}
		<label class="inline-flex min-h-8 items-center gap-2 text-sm text-ink-muted {savingFinalist ? 'cursor-wait' : 'cursor-pointer'}">
			<input
				type="checkbox"
				class="rounded border-line"
				checked={kept}
				disabled={savingFinalist}
				aria-label="Keep {row.displayName} as a finalist"
				onchange={async (event) => {
					const box = event.currentTarget;
					if (!(await onFinalist(row.inferenceId, box.checked))) box.checked = !box.checked;
				}}
			/>
			{#if labelled}<span>Finalist</span>{/if}
		</label>
	{:else if kept}
		<span class="badge badge--info">Finalist</span>
	{/if}
{/snippet}

{#snippet actions(row: LeaderboardRow)}
	<button type="button" class="btn btn--ghost btn--sm" aria-label="Read the answer from {row.displayName}" onclick={() => onCompare(row.inferenceId)}>Read answer</button>
	{#if canChoose && row.inferenceId !== chosenInferenceId}
		<button type="button" class="btn btn--secondary btn--sm" aria-label="Choose {row.displayName}" onclick={() => onChoose(row.inferenceId)}>Choose</button>
	{/if}
{/snippet}

{#snippet over(row: LeaderboardRow, id: MustHaveCheck["id"])}
	{#if overLimit(row, id)}<span class="block text-xs text-danger">Over your limit</span>{/if}
{/snippet}

{#snippet cost(row: LeaderboardRow)}
	{@const compared = costComparison(row.costUsd, costs)}
	<span class={compared === "Lowest" ? "font-semibold text-ink" : ""}>{row.costUsd != null ? costPer1000(row.costUsd) : "—"}</span>
	{#if compared}<span class="block text-xs text-ink-subtle">{compared}</span>{/if}
	{@render over(row, "cost")}
{/snippet}

{#snippet header(column: ResultColumn, label: string, align: "left" | "right" = "right")}
	<SortHeader key={column} first={RESULT_COLUMNS[column].first} {align} class="px-4 py-2.5 font-medium {align === 'right' ? 'text-right' : ''}" {sort} onSort={(next) => (sort = next)}>{label}</SortHeader>
{/snippet}

{#snippet card(row: LeaderboardRow)}
	{@const out = outputs.find((item) => item.inferenceId === row.inferenceId)}
	<li class="card flex flex-col">
		<div class="flex flex-1 flex-col gap-3 p-4">
			<div class="flex flex-wrap items-center gap-1.5">
				<h3 class="mr-1 wrap-anywhere text-sm font-semibold text-ink">{row.displayName}</h3>
				{@render marks(row)}
			</div>
			{#if out?.assets?.length}<GeneratedOutput assets={out.assets} />{/if}
			{#if out?.text?.trim()}<p class="line-clamp-4 flex-1 wrap-anywhere whitespace-pre-line text-sm text-ink-muted">{out.text.trim()}</p>{/if}
			<dl class="mt-auto grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-3 text-sm">
				<div class="col-span-2">
					<dt class="text-xs text-ink-subtle">Preferred</dt>
					<dd class="mt-1">{@render preferred(row)}</dd>
				</div>
				{#if datasetLabel}
					<div class="col-span-2">
						<dt class="text-xs text-ink-subtle">Dataset score: {datasetLabel}</dt>
						<dd class="mt-0.5 tabular-nums">{@render datasetScore(row)}</dd>
					</div>
				{/if}
				<div>
					<dt class="text-xs text-ink-subtle">Latency</dt>
					<dd class="mt-0.5 tabular-nums">{row.latencyMs != null ? formatLatency(row.latencyMs) : "—"}{@render over(row, "latency")}</dd>
				</div>
				{#if showCost}
					<div>
						<dt class="text-xs text-ink-subtle">Cost per 1,000 runs</dt>
						<dd class="mt-0.5 tabular-nums">{@render cost(row)}</dd>
					</div>
				{/if}
				{#if showScore && row.compared > 0}
					<div>
						<dt class="text-xs text-ink-subtle">Vote score</dt>
						<dd class="mt-0.5 tabular-nums">{Math.round(row.elo)}</dd>
					</div>
				{/if}
			</dl>
		</div>
		<div class="flex flex-wrap items-center gap-1 border-t border-line px-3 py-2"><span class="mr-auto pl-1">{@render finalist(row, true)}</span>{@render actions(row)}</div>
	</li>
{/snippet}

<section aria-labelledby="comparison-results-title">
	<div class="mb-4 flex flex-wrap items-end justify-between gap-3">
		<div class="min-w-0">
			<h2 id="comparison-results-title" class="section-title">Ranking</h2>
			<p class="mt-0.5 text-sm text-ink-muted">
				{#if leader}
					{decisiveVotes < QUICK_COMPARE_ELO_MIN_VOTES ? "Preliminary" : "Current"} ranking from {sourceLabel.toLowerCase()} ·
					{evidenceText({ votes: decisiveVotes })}
				{:else}
					{source === "llm_judge" ? "No votes from the judge yet." : "No votes yet."}
				{/if}
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if hasJudgeVotes}
				<SegmentedControl options={sources} value={source} label="Score source" onChange={onSourceChange} />
			{/if}
			<SegmentedControl options={[{ id: "cards", label: "Cards" }, { id: "table", label: "Table" }]} value={view} label="Show results as" onChange={pickView} />
		</div>
	</div>

	{#if !leader}
		<div class="panel mb-4 flex flex-wrap items-center justify-between gap-3 border-dashed">
			<div class="min-w-0">
				<p class="text-sm font-semibold">Vote on pairs to rank the models</p>
				<p class="mt-0.5 text-sm text-ink-muted">Each vote moves the preferred answer up. The ranking fills in here as you go.</p>
			</div>
			<button type="button" class="btn btn--secondary btn--sm" onclick={onStartReview}>Start reviewing</button>
		</div>
	{/if}
	{#if shown.length === 0}
		<p class="panel mb-3 text-sm text-ink-muted" role="status">No model here meets your must-haves. Raise a limit, or show every model.</p>
	{/if}
	{#if view === "cards"}
		<ul class="grid gap-3 md:grid-cols-2 {shown.length === 3 ? 'xl:grid-cols-3' : ''}">
			{#each shown as row (row.inferenceId)}{@render card(row)}{/each}
		</ul>
		{#if unanswered.length > 0}
			<ul class="card mt-3 divide-y divide-line">
				{#each unanswered as model (model.inferenceId)}
					<li class="px-4 py-3 text-sm">
						<p class="font-medium text-ink-muted">{model.displayName}</p>
						<p class="mt-0.5 text-xs wrap-anywhere text-ink-subtle">Didn't answer: {model.reason}</p>
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		<!-- The table needs about 700px; narrower screens get one block per model so nothing is cut off. -->
		<div class="mb-3 flex items-center gap-2 lg:hidden">
			<label class="shrink-0 text-sm text-ink-muted" for="results-sort">Sort by</label>
			<select
				id="results-sort"
				class="form-select w-full text-sm sm:w-56"
				value={sort?.key ?? ""}
				onchange={(event) => {
					const key = event.currentTarget.value;
					sort = key ? { key, direction: RESULT_COLUMNS[key as ResultColumn].first } : null;
				}}
			>
				<option value="">Ranking</option>
				{#each sortColumns as column (column)}<option value={column}>{RESULT_COLUMNS[column].sortLabel}</option>{/each}
			</select>
		</div>
		<ul class="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface lg:hidden">
			{#each sorted as row (row.inferenceId)}
				{@const isLeader = settled && row.inferenceId === leader?.inferenceId}
				<li class="space-y-2.5 px-4 py-3 {isLeader ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''}">
					<div class="flex flex-wrap items-center gap-1.5">
						<span class="w-5 text-sm tabular-nums text-ink-subtle">{row.rank ?? "—"}</span>
						<span class="text-sm font-medium wrap-anywhere text-ink">{row.displayName}</span>
						{@render marks(row)}
					</div>
					{@render preferred(row)}
					<p class="text-xs tabular-nums text-ink-subtle">
						{[
							row.dataset ? `Dataset score ${row.dataset.text}` : null,
							row.latencyMs != null ? formatLatency(row.latencyMs) : null,
							row.costUsd != null ? `${costPer1000(row.costUsd)} per 1,000 runs` : null,
							showScore && row.compared > 0 ? `Vote score ${Math.round(row.elo)}` : null,
						].filter(Boolean).join(" · ")}
						{#if overLimit(row, "latency") || overLimit(row, "cost")}<span class="block text-danger">Over your {[overLimit(row, "latency") ? "speed" : null, overLimit(row, "cost") ? "cost" : null].filter(Boolean).join(" and ")} limit</span>{/if}
					</p>
					<div class="flex flex-wrap items-center gap-2">{@render finalist(row, true)}<span class="flex-1"></span>{@render actions(row)}</div>
				</li>
			{/each}
			{#each unanswered as model (model.inferenceId)}
				<li class="px-4 py-3 text-sm">
					<p class="font-medium text-ink-muted">{model.displayName}</p>
					<p class="mt-0.5 text-xs wrap-anywhere text-ink-subtle">Didn't answer: {model.reason}</p>
				</li>
			{/each}
		</ul>
		<div class="hidden overflow-x-auto rounded-card border border-line bg-surface shadow-card lg:block">
			<table class="w-full text-left text-sm">
				<thead>
					<tr class="border-b border-line text-xs text-ink-subtle">
						<th scope="col" class="w-12 px-4 py-2.5 font-medium">#</th>
						{@render header("model", "Model", "left")}
						{@render header("preferred", "Preferred", "left")}
						{#if datasetLabel}{@render header("dataset", "Dataset score")}{/if}
						{#if showScore}{@render header("score", "Vote score")}{/if}
						{@render header("latency", "Latency")}
						{#if showCost}{@render header("cost", "Cost per 1,000 runs")}{/if}
						{#if showFinalists}<th scope="col" class="px-4 py-2.5 text-center font-medium">Finalist</th>{/if}
						<th scope="col" class="px-4 py-2.5"><span class="sr-only">Actions</span></th>
					</tr>
				</thead>
				<tbody class="divide-y divide-line">
					{#each sorted as row (row.inferenceId)}
						{@const isLeader = settled && row.inferenceId === leader?.inferenceId}
						<tr class={isLeader ? "bg-amber-50/60 dark:bg-amber-950/20" : row.rank === null ? "text-ink-subtle" : ""}>
							<td class="px-4 py-3 tabular-nums text-ink-subtle">{row.rank ?? "—"}</td>
							<td class="px-4 py-3">
								<div class="flex flex-wrap items-center gap-1.5">
									<span class="font-medium {row.rank === null ? '' : 'text-ink'}">{row.displayName}</span>
									{@render marks(row)}
								</div>
							</td>
							<td class="px-4 py-3">
								{@render preferred(row)}
							</td>
							{#if datasetLabel}<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums">{@render datasetScore(row)}</td>{/if}
							{#if showScore}<td class="px-4 py-3 text-right tabular-nums">{row.compared > 0 ? Math.round(row.elo) : "—"}</td>{/if}
							<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-muted">
								{#if row.latencyMs != null}
									<span class={row.latencyMs === fastest ? "font-semibold text-ink" : ""}>{formatLatency(row.latencyMs)}</span>
									{#if row.latencyMs === fastest}<span class="block text-xs text-ink-subtle">Fastest</span>{/if}
									{@render over(row, "latency")}
								{:else}—{/if}
							</td>
							{#if showCost}<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-muted">{@render cost(row)}</td>{/if}
							{#if showFinalists}<td class="px-4 py-2 text-center">{@render finalist(row, false)}</td>{/if}
							<td class="px-4 py-2 text-right">
								<div class="flex justify-end gap-1">
									{@render actions(row)}
								</div>
							</td>
						</tr>
					{/each}
					{#each unanswered as model (model.inferenceId)}
						<tr class="text-ink-subtle">
							<td class="px-4 py-3">—</td>
							<td class="px-4 py-3 font-medium">{model.displayName}</td>
							<td class="px-4 py-3 text-xs wrap-anywhere" colspan={3 + Number(Boolean(datasetLabel)) + Number(showFinalists) + Number(showScore) + Number(showCost)}>Didn't answer: {model.reason}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
	{#if datasetLabel}
		<p class="mt-3 text-xs text-ink-subtle">
			Dataset score is {datasetLabel.charAt(0).toLowerCase() + datasetLabel.slice(1)} on the same dataset and prompt for every model. Votes and dataset scores are never combined.{#if datasetOthers > 0}{` ${datasetOthers} more tested ${datasetOthers === 1 ? "model isn't" : "models aren't"} in this run; see Dataset test.`}{/if}
		</p>
	{/if}
	{#if onTestFinalists}
		<div class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
			<p>
				{finalistCount === 0
					? "Tick the models worth a closer look as finalists, then test them on many cases."
					: `${finalistCount} ${finalistCount === 1 ? "finalist" : "finalists"} kept.`}
			</p>
			{#if finalistCount > 0}
				<button type="button" class="btn btn--secondary btn--sm" onclick={onTestFinalists}>Test {finalistCount === 1 ? "it" : "them"} on a dataset</button>
			{/if}
		</div>
	{/if}
</section>
