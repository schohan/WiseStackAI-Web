<script lang="ts">
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import {
		QUICK_COMPARE_ELO_MIN_VOTES,
		type LeaderboardSource,
	} from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
	import type { LeaderboardRow } from "../../lib/quick-compare-page";

	/** Results: every model ranked by how often reviewers (or the judge) preferred it. */
	interface Props {
		rows: LeaderboardRow[];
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
	const sourceLabel = $derived(source === "llm_judge" ? "Model judge" : source === "both" ? "Reviewers and judge" : "Your votes");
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

<section aria-labelledby="comparison-results-title">
	<div class="mb-4 flex flex-wrap items-end justify-between gap-3">
		<div class="min-w-0">
			<h2 id="comparison-results-title" class="text-base font-semibold">Ranking</h2>
			<p class="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
				{#if leader}
					{decisiveVotes < QUICK_COMPARE_ELO_MIN_VOTES ? "Preliminary" : "Current"} ranking from {sourceLabel.toLowerCase()} ·
					{decisiveVotes} {decisiveVotes === 1 ? "comparison" : "comparisons"}
				{:else}
					No votes from {sourceLabel.toLowerCase()} yet.
				{/if}
			</p>
		</div>
		{#if hasJudgeVotes}
			<SegmentedControl options={sources} value={source} label="Score source" onChange={onSourceChange} />
		{/if}
	</div>

	{#if !leader}
		<div class="rounded-xl border-2 border-dashed border-slate-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-900">
			<p class="text-sm font-semibold">Vote on pairs to rank the models</p>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">Each vote moves the preferred answer up. The ranking fills in here as you go.</p>
			<button type="button" class="btn btn--primary btn--sm mt-4" onclick={onStartReview}>Start reviewing</button>
		</div>
	{:else}
		<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card dark:border-gray-700 dark:bg-gray-900">
			<table class="w-full text-left text-sm">
				<thead>
					<tr class="border-b border-slate-200 text-xs text-slate-500 dark:border-gray-700 dark:text-slate-400">
						<th scope="col" class="w-12 px-4 py-2.5 font-medium">#</th>
						<th scope="col" class="px-4 py-2.5 font-medium">Model</th>
						<th scope="col" class="min-w-44 px-4 py-2.5 font-medium">Preferred</th>
						{#if showScore}<th scope="col" class="px-4 py-2.5 text-right font-medium">Score</th>{/if}
						<th scope="col" class="px-4 py-2.5 text-right font-medium">Latency</th>
						{#if showCost}<th scope="col" class="px-4 py-2.5 text-right font-medium">Cost</th>{/if}
						<th scope="col" class="px-4 py-2.5"><span class="sr-only">Actions</span></th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each rows as row (row.inferenceId)}
						{@const isLeader = row.inferenceId === leader?.inferenceId}
						{@const isChosen = row.inferenceId === chosenInferenceId}
						<tr class={isLeader ? "bg-amber-50/60 dark:bg-amber-950/20" : row.rank === null ? "text-slate-500 dark:text-slate-400" : ""}>
							<td class="px-4 py-3 tabular-nums text-slate-500 dark:text-slate-400">{row.rank ?? "—"}</td>
							<td class="px-4 py-3">
								<div class="flex flex-wrap items-center gap-1.5">
									<span class="font-medium {row.rank === null ? '' : 'text-slate-900 dark:text-white'}">{row.displayName}</span>
									{#if isLeader}<span class="badge badge--warning">Leading</span>{/if}
									{#if isChosen}<span class="badge badge--success">Chosen</span>{/if}
								</div>
							</td>
							<td class="px-4 py-3">
								{#if row.compared > 0}
									<div class="flex items-center gap-2">
										<div class="meter w-24 shrink-0" aria-hidden="true">
											<span class="meter-fill {isLeader ? 'meter-fill--warning' : ''}" style="width: {percent(row.preferenceRate)}%"></span>
										</div>
										<span class="whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
											{row.wins} of {row.compared}{row.ties > 0 ? ` · ${row.ties} tied` : ""}
										</span>
									</div>
								{:else}
									<span class="text-xs">Not compared yet</span>
								{/if}
							</td>
							{#if showScore}<td class="px-4 py-3 text-right tabular-nums">{row.compared > 0 ? Math.round(row.elo) : "—"}</td>{/if}
							<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">{row.latencyMs != null ? `${row.latencyMs} ms` : "—"}</td>
							{#if showCost}<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">{row.costUsd != null ? `$${row.costUsd.toFixed(6)}` : "—"}</td>{/if}
							<td class="px-4 py-2 text-right">
								<div class="flex justify-end gap-1">
									<button type="button" class="btn btn--ghost btn--sm" aria-label="Compare {row.displayName}" onclick={() => onCompare(row.inferenceId)}>Compare</button>
									{#if canChoose && !isChosen}
										<button type="button" class="btn btn--secondary btn--sm" aria-label="Choose {row.displayName}" onclick={() => onChoose(row.inferenceId)}>Choose</button>
									{/if}
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>
