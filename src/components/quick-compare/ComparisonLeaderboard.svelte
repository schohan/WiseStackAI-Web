<script lang="ts">
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import {
		QUICK_COMPARE_ELO_MIN_VOTES,
		type LeaderboardSource,
	} from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
	import type { LeaderboardRow } from "../../lib/quick-compare-page";
	import type { UnansweredModel } from "../../lib/quick-compare-runs";
	import { formatLatency, formatUsd } from "../../lib/provider-usage";

	/** Results: every model ranked by how often reviewers (or the judge) preferred it. */
	interface Props {
		rows: LeaderboardRow[];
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
		canChoose: boolean;
		onSourceChange: (source: LeaderboardSource) => void;
		onCompare: (inferenceId: string) => void;
		onChoose: (inferenceId: string) => void;
		onStartReview: () => void;
	}

	let {
		rows,
		unanswered,
		source,
		hasJudgeVotes,
		hasHumanVotes,
		decisiveVotes,
		showScore,
		chosenInferenceId = null,
		canChoose,
		onSourceChange,
		onCompare,
		onChoose,
		onStartReview,
	}: Props = $props();

	const ranked = $derived(rows.filter((row) => row.rank !== null));
	const leader = $derived(decisiveVotes > 0 ? ranked[0] : undefined);
	const showCost = $derived(rows.some((row) => row.costUsd !== null));
	const sourceLabel = $derived(source === "llm_judge" ? "Model judge votes" : source === "both" ? "Reviewer and judge votes" : "Reviewer votes");
	const sources = $derived(
		[
			{ id: "human" as const, label: "Reviewer" },
			{ id: "llm_judge" as const, label: "Judge" },
			...(hasHumanVotes ? [{ id: "both" as const, label: "Combined" }] : []),
		],
	);

	function percent(rate: number | null) {
		return rate === null ? 0 : Math.round(rate * 100);
	}
</script>

{#snippet marks(row: LeaderboardRow)}
	{#if row.inferenceId === leader?.inferenceId}<span class="badge badge--warning">Leading</span>{/if}
	{#if row.inferenceId === chosenInferenceId}<span class="badge badge--success">Chosen</span>{/if}
{/snippet}

{#snippet preferred(row: LeaderboardRow)}
	{#if row.compared > 0}
		<div class="flex items-center gap-2">
			<div class="meter w-24 shrink-0" aria-hidden="true">
				<span class="meter-fill {row.inferenceId === leader?.inferenceId ? 'meter-fill--warning' : ''}" style="width: {percent(row.preferenceRate)}%"></span>
			</div>
			<span class="whitespace-nowrap text-xs text-ink-muted">
				{row.wins} of {row.compared}{row.ties > 0 ? ` · ${row.ties} tied` : ""}
			</span>
		</div>
	{:else}
		<span class="text-xs">Not compared yet</span>
	{/if}
{/snippet}

{#snippet actions(row: LeaderboardRow)}
	<button type="button" class="btn btn--ghost btn--sm" aria-label="Compare {row.displayName}" onclick={() => onCompare(row.inferenceId)}>Compare</button>
	{#if canChoose && row.inferenceId !== chosenInferenceId}
		<button type="button" class="btn btn--secondary btn--sm" aria-label="Choose {row.displayName}" onclick={() => onChoose(row.inferenceId)}>Choose</button>
	{/if}
{/snippet}

<section aria-labelledby="comparison-results-title">
	<div class="mb-4 flex flex-wrap items-end justify-between gap-3">
		<div class="min-w-0">
			<h2 id="comparison-results-title" class="text-base font-semibold">Ranking</h2>
			<p class="mt-0.5 text-sm text-ink-muted">
				{#if leader}
					{decisiveVotes < QUICK_COMPARE_ELO_MIN_VOTES ? "Preliminary" : "Current"} ranking from {sourceLabel.toLowerCase()} ·
					{decisiveVotes} {decisiveVotes === 1 ? "vote" : "votes"}
				{:else}
					{source === "llm_judge" ? "No votes from the judge yet." : "No votes yet."}
				{/if}
			</p>
		</div>
		{#if hasJudgeVotes}
			<SegmentedControl options={sources} value={source} label="Score source" onChange={onSourceChange} />
		{/if}
	</div>

	{#if !leader}
		<div class="panel border-dashed p-8 text-center">
			<p class="text-sm font-semibold">Vote on pairs to rank the models</p>
			<p class="mt-1 text-sm text-ink-muted">Each vote moves the preferred answer up. The ranking fills in here as you go.</p>
			<button type="button" class="btn btn--primary btn--sm mt-4" onclick={onStartReview}>Start reviewing</button>
		</div>
	{:else}
		<!-- The table needs about 700px; narrower screens get one block per model so nothing is cut off. -->
		<ul class="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface lg:hidden">
			{#each rows as row (row.inferenceId)}
				{@const isLeader = row.inferenceId === leader?.inferenceId}
				<li class="space-y-2.5 px-4 py-3 {isLeader ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''}">
					<div class="flex flex-wrap items-center gap-1.5">
						<span class="w-5 text-sm tabular-nums text-ink-subtle">{row.rank ?? "—"}</span>
						<span class="text-sm font-medium wrap-anywhere text-ink">{row.displayName}</span>
						{@render marks(row)}
					</div>
					{@render preferred(row)}
					<p class="text-xs tabular-nums text-ink-subtle">
						{[
							row.latencyMs != null ? formatLatency(row.latencyMs) : null,
							row.costUsd != null ? formatUsd(row.costUsd) : null,
							showScore && row.compared > 0 ? `Score ${Math.round(row.elo)}` : null,
						].filter(Boolean).join(" · ")}
					</p>
					<div class="flex gap-2">{@render actions(row)}</div>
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
						<th scope="col" class="px-4 py-2.5 font-medium">Model</th>
						<th scope="col" class="min-w-44 px-4 py-2.5 font-medium">Preferred</th>
						{#if showScore}<th scope="col" class="px-4 py-2.5 text-right font-medium">Score</th>{/if}
						<th scope="col" class="px-4 py-2.5 text-right font-medium">Latency</th>
						{#if showCost}<th scope="col" class="px-4 py-2.5 text-right font-medium">Cost</th>{/if}
						<th scope="col" class="px-4 py-2.5"><span class="sr-only">Actions</span></th>
					</tr>
				</thead>
				<tbody class="divide-y divide-line">
					{#each rows as row (row.inferenceId)}
						{@const isLeader = row.inferenceId === leader?.inferenceId}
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
							{#if showScore}<td class="px-4 py-3 text-right tabular-nums">{row.compared > 0 ? Math.round(row.elo) : "—"}</td>{/if}
							<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-muted">{row.latencyMs != null ? formatLatency(row.latencyMs) : "—"}</td>
							{#if showCost}<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-muted">{row.costUsd != null ? formatUsd(row.costUsd) : "—"}</td>{/if}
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
							<td class="px-4 py-3 text-xs wrap-anywhere" colspan={3 + Number(showScore) + Number(showCost)}>Didn't answer: {model.reason}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>
