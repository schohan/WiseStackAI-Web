<script lang="ts">
	import ApproveChoice from "../find/ApproveChoice.svelte";
	import {
		APPROVAL_BADGE,
		OUTCOME_ACTION_LABELS,
		answerWatchStatus,
		approvalOfChoice,
		comparisonApprovals,
		comparisonBenchmark,
		newModelWatchStatus,
		outcomeNextAction,
		outcomeOptions,
		watchOverdue,
		type ComparisonApproval,
		type OutcomeAction,
	} from "../../lib/comparison-outcome";
	import { casesText, type DatasetScores } from "../../lib/comparison-dataset-test";
	import { approvalEvidence } from "../../lib/approval-evidence";
	import { switchingText } from "../../lib/find/current-model";
	import { shownApproval } from "../../lib/find/comparison-list";
	import type { DriftScheduleView } from "../../lib/drift-schedule";
	import { FIND_ROUTES, type ProjectBenchmark } from "../../lib/find";
	import { TONE_BADGE, watchAttention } from "../../lib/find/project-tab-views";
	import { fetchApprovalRequired } from "../../lib/features/benchmarks/ui/benchmark-api";
	import type { PromptWatchAccess, PromptWatchView } from "../../lib/prompt-watch-api";
	import type { QuickCompareRecord, QuickCompareSnapshotModel } from "../../lib/quick-compare-api";
	import type { QuickCompareRunView } from "../../lib/quick-compare-runs";
	import type { LeaderboardRow } from "../../lib/quick-compare-page";

	/**
	 * The comparison's outcome, above the tabs: the model chosen, one main button for what to do next,
	 * a status for each step that was taken (benchmark, approval, watches), and links to the others.
	 */
	interface Props {
		orgId: string;
		projectId: string;
		trial: QuickCompareRecord;
		savedWinner: { run: QuickCompareRunView; model: QuickCompareSnapshotModel } | null;
		/** The viewer can run comparisons and there is an answer to choose. */
		canChoose: boolean;
		/** The viewer can benchmark, and finalize or submit a choice. */
		canBenchmark: boolean;
		/** The model ahead in the votes. */
		leader?: LeaderboardRow | null;
		/** The chosen model's votes, when it was chosen from the current run. */
		chosenRow?: LeaderboardRow | null;
		/** The model approved for the scenario now, when it is in this run. */
		currentRow?: LeaderboardRow | null;
		/** Null while loading, or when the viewer can't see watches. */
		watching: { watch: PromptWatchView | null; access: PromptWatchAccess; schedule: DriftScheduleView | null } | null;
		/** Blind review: keep the card's place, but don't name the model. */
		concealed: boolean;
		busy: boolean;
		/** The project's dataset tests and approvals; null until read. */
		benchmarks: ProjectBenchmark[] | null;
		benchmarksFailed: boolean;
		/** Scores from this comparison's dataset tests. */
		scores: DatasetScores | null;
		/** A choice was finalized or submitted: read the approvals again. */
		onSubmitted: () => Promise<void>;
		onChoose: () => void;
		onBenchmark: () => void;
		onShowWatch: () => void;
		onReveal: () => void;
	}

	let {
		orgId,
		projectId,
		trial,
		savedWinner,
		canChoose,
		canBenchmark,
		leader = null,
		chosenRow = null,
		currentRow = null,
		watching,
		concealed,
		busy,
		benchmarks,
		benchmarksFailed,
		scores,
		onSubmitted,
		onChoose,
		onBenchmark,
		onShowWatch,
		onReveal,
	}: Props = $props();

	/** The organization has someone approve each choice; when not, the viewer finalizes it. */
	let approvalRequired = $state(true);
	let submitting = $state(false);

	const comparisonId = $derived(trial._id);
	const winnerId = $derived(trial.winnerInferenceId);
	const hasNamedChoice = $derived(Boolean(savedWinner && trial.choice));
	const approvals = $derived<ComparisonApproval[]>(benchmarks ? (comparisonApprovals(benchmarks).get(comparisonId) ?? []) : []);
	const approval = $derived(approvalOfChoice(approvals, trial.winnerModelId));
	/** Another model of this comparison that is approved or waits: from before the choice changed, or picked from a dataset test. */
	const otherApproval = $derived(approval ? null : shownApproval(trial, approvals));
	/** With no choice of its own, the comparison ends in the model its dataset test did. */
	const decided = $derived(savedWinner ? null : otherApproval);
	const benchmark = $derived(benchmarks ? comparisonBenchmark(benchmarks, comparisonId) : null);
	const canSubmit = $derived(canBenchmark && hasNamedChoice && benchmarks !== null && !approval);

	const watch = $derived(hasNamedChoice ? (watching?.watch ?? null) : null);
	const overdue = $derived(watchOverdue(watch, watching?.schedule ?? null));
	/** Only the watches that are on. */
	const watchTiles = $derived([
		...(watch?.enabled ? [{ label: "Answer watch", status: answerWatchStatus(watch, overdue) }] : []),
		...(watch?.newModels?.enabled ? [{ label: "New model watch", status: newModelWatchStatus(watch, overdue) }] : []),
	]);
	const canStartWatch = $derived(hasNamedChoice && Boolean(watching?.access.canConfigure) && watchTiles.length === 0);

	const action = $derived(
		outcomeNextAction({
			hasChoice: Boolean(savedWinner),
			canChoose: canChoose && !decided,
			canBenchmark: canBenchmark && benchmarks !== null,
			canFinalize: canSubmit && !approvalRequired,
			approval: approval?.status ?? null,
			benchmark: benchmark?.state ?? null,
			attention: watch ? watchAttention(watch) : [],
			canStartWatch,
		}),
	);
	const options = $derived(outcomeOptions({ action, canStartBenchmark: canBenchmark && benchmarks !== null && !benchmark, canSubmit, canStartWatch }));

	/** "Tool-call accuracy 89.6% on 12 cases" */
	function scoreText(inferenceId: string | undefined): string | null {
		const score = inferenceId ? scores?.byModel.get(inferenceId) : undefined;
		return score && scores ? `${scores.label} ${score.text}${score.cases ? ` on ${casesText(score.cases)}` : ""}` : null;
	}

	const facts = $derived(
		!savedWinner ? "" : [
			trial.choice ? `For ${trial.choice.name}` : null,
			chosenRow && chosenRow.compared > 0 ? `preferred in ${chosenRow.wins} of ${chosenRow.compared} ${chosenRow.compared === 1 ? "vote" : "votes"}` : null,
			scoreText(savedWinner.model.inferenceId),
			`prompt run ${savedWinner.run.number}`,
		].filter(Boolean).join(" · "),
	);

	const factsOf = (row: LeaderboardRow) => ({ name: row.displayName, costUsd: row.costUsd, latencyMs: row.latencyMs, score: row.dataset && row.dataset.value <= 1 ? row.dataset.value : null });
	/** Is switching worth it: the chosen model, else the one ahead, against the current one. */
	const switching = $derived.by(() => {
		const candidate = savedWinner ? chosenRow : leader;
		if (!candidate || !currentRow || candidate.inferenceId === currentRow.inferenceId) return null;
		return switchingText(factsOf(candidate), factsOf(currentRow));
	});
	/** An approval resting on no dataset test, or on few cases. */
	function limited(item: ComparisonApproval): boolean {
		const record = benchmarks?.find((entry) => entry._id === item.recordId);
		return Boolean(record && approvalEvidence(record, benchmarks ?? [], item.modelId).limited);
	}

	const benchmarkHref = $derived(
		!benchmark ? null
		: benchmark.state === "draft" ? FIND_ROUTES.projectDatasetTestNew(projectId, { benchmarkId: benchmark.id })
		: FIND_ROUTES.projectBenchmarkDetail(projectId, benchmark.id),
	);
	const hrefOf = (item: ComparisonApproval) => item.runId
		? FIND_ROUTES.projectBenchmarkRunResults(projectId, item.recordId, item.runId)
		: FIND_ROUTES.projectBenchmarkDetail(projectId, item.recordId);
	const approvalHref = $derived(approval ? hrefOf(approval) : null);
	const fromTest = $derived(benchmarks?.find((record) => record._id === decided?.recordId)?.kind !== "decision");
	const decidedScore = $derived(scoreText(trial.models.find((model) => model.displayName === decided?.modelName)?.inferenceId));

	$effect(() => {
		let cancelled = false;
		void fetchApprovalRequired(orgId).then((required) => { if (!cancelled) approvalRequired = required; });
		return () => { cancelled = true; };
	});

	// Submitting is about the model on screen: a new choice closes the form.
	$effect(() => {
		winnerId;
		submitting = false;
	});

	function run(next: OutcomeAction) {
		if (next === "choose") onChoose();
		else if (next === "benchmark") onBenchmark();
		else if (next === "finalize") submitting = true;
		else onShowWatch();
	}

	const formatDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
</script>

{#snippet mainButton(next: OutcomeAction)}
	{@const href = next === "continue-benchmark" || next === "open-benchmark" ? benchmarkHref : next === "see-requested-changes" ? approvalHref : null}
	{#if href}
		<a class="btn btn--primary btn--sm" {href}>{OUTCOME_ACTION_LABELS[next]}</a>
	{:else}
		<button type="button" class="btn btn--primary btn--sm" disabled={busy} onclick={() => run(next)}>
			{OUTCOME_ACTION_LABELS[next]}
		</button>
	{/if}
{/snippet}

{#snippet versusCurrent()}
	{#if switching && currentRow}
		<p class="mt-1 text-sm text-ink-muted">Against the current model, <span class="text-ink">{currentRow.displayName}</span>: {switching}.</p>
	{/if}
{/snippet}

{#snippet bestOnDataset(besides: string | null)}
	{#if scores?.best && scores.best.displayName !== besides}
		<p class="mt-1 text-sm text-ink-muted">
			<span class="text-ink">{scores.best.displayName}</span> scored highest on the dataset: {scores.best.score.text}{scores.best.score.cases ? ` on ${casesText(scores.best.score.cases)}` : ""}.
		</p>
	{/if}
{/snippet}

<section id="comparison-outcome" class="panel panel--accent relative mb-6 scroll-mt-20" aria-label="Outcome">
	<div class={concealed ? "invisible" : ""} inert={concealed}>
		<div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
			<div class="min-w-0 flex-1 basis-72">
				<h2 id="best-match-title" class="eyebrow eyebrow--accent scroll-mt-24" tabindex="-1">Model choice</h2>
				{#if savedWinner}
					<p class="mt-1 wrap-anywhere text-lg font-semibold text-ink">{savedWinner.model.displayName}</p>
					<p class="wrap-anywhere text-sm text-ink-muted">{facts}</p>
					{#if trial.choice?.note}<p class="mt-1 wrap-anywhere text-sm text-ink-muted">{trial.choice.note}</p>{/if}
					{#if leader && leader.inferenceId !== savedWinner.model.inferenceId}
						<p class="mt-1 text-sm text-ink-muted"><span class="text-ink">{leader.displayName}</span> is ahead in the votes.</p>
					{/if}
					{@render bestOnDataset(savedWinner.model.displayName)}
					{@render versusCurrent()}
				{:else if decided}
					<p class="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-ink">
						<span class="wrap-anywhere">{decided.modelName ?? "A tested model"}</span>
						<span class="badge {APPROVAL_BADGE[decided.status].tone}">{APPROVAL_BADGE[decided.status].label}</span>
					</p>
					<p class="wrap-anywhere text-sm text-ink-muted">
						{[fromTest ? "Picked from a dataset test" : "Decided without a dataset test", decidedScore, decided.approvedAt ? `approved ${formatDay(decided.approvedAt)}` : null, limited(decided) ? "limited evidence" : null].filter(Boolean).join(" · ")}
					</p>
				{:else}
					<p class="mt-1 text-lg font-semibold text-ink">No model chosen yet</p>
					<p class="text-sm text-ink-muted">
						{#if leader}<span class="text-ink">{leader.displayName}</span> is ahead in the votes.{:else}Compare the answers, then choose the model you will use.{/if}
					</p>
					{@render bestOnDataset(null)}
					{@render versusCurrent()}
				{/if}
			</div>
			<div class="flex flex-wrap gap-2">
				{#if (savedWinner || decided) && canChoose}
					<button type="button" class="btn btn--secondary btn--sm" disabled={busy} onclick={onChoose}>{savedWinner ? "Change model choice" : "Choose another model"}</button>
				{/if}
				{#if decided}
					<a class="btn {decided.status === 'approved' ? 'btn--secondary' : 'btn--primary'} btn--sm" href={hrefOf(decided)}>
						{decided.status === "in_review" ? "Review" : decided.status === "changes_requested" ? OUTCOME_ACTION_LABELS["see-requested-changes"] : "See approval"}
					</a>
				{/if}
				{#if action && !(action === "finalize" && submitting)}{@render mainButton(action)}{/if}
			</div>
		</div>

		{#if savedWinner}
			{#if benchmarksFailed}
				<p class="mt-4 border-t border-line-accent pt-3 text-sm text-ink-muted" role="status">Couldn't load this choice's dataset test and approval. Reload the page to try again.</p>
			{/if}
			{#if benchmark || approval || otherApproval || watchTiles.length > 0}
				<dl class="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line-accent pt-4 lg:grid-cols-4">
					{#if benchmark}
						<div class="min-w-0">
							<dt class="text-xs text-ink-muted">Dataset test</dt>
							<dd class="mt-1 space-y-1 text-sm">
								<span class="badge {TONE_BADGE[benchmark.tone]}">{benchmark.label}</span>
								{#if action !== "open-benchmark" && action !== "continue-benchmark"}
									<a class="link block text-xs" href={benchmarkHref}>{benchmark.state === "draft" ? "Continue setup" : "Open results"}</a>
								{/if}
							</dd>
						</div>
					{/if}
					{#if approval || otherApproval}
						<div class="min-w-0">
							<dt class="text-xs text-ink-muted">Approval</dt>
							<dd class="mt-1 space-y-1 text-sm">
								{#if approval}
									<span class="badge {APPROVAL_BADGE[approval.status].tone}">{approval.selfApproved ? "Self-approved" : APPROVAL_BADGE[approval.status].label}</span>
									{#if approval.status === "approved" && limited(approval)}<p class="text-xs text-ink-muted">Approved on limited evidence</p>{/if}
									<p class="text-xs text-ink-muted">
										{#if approval.approvedAt}{formatDay(approval.approvedAt)}{" · "}{/if}<a class="link" href={approvalHref}>{approval.selfApproved ? "See decision" : "See approval"}</a>
									</p>
								{:else if otherApproval}
									<span class="badge badge--neutral">Not submitted</span>
									<p class="wrap-anywhere text-xs text-ink-muted"><a class="link" href={hrefOf(otherApproval)}>{otherApproval.modelName ?? "Another model"}</a> {otherApproval.status === "approved" ? "is approved" : "waits for approval"}, not this one.</p>
								{/if}
							</dd>
						</div>
					{/if}
					{#each watchTiles as tile (tile.label)}
						<div class="min-w-0">
							<dt class="text-xs text-ink-muted">{tile.label}</dt>
							<dd class="mt-1 space-y-1 text-sm">
								<span class="badge {TONE_BADGE[tile.status.tone]}">{tile.status.label}</span>
								{#if tile.status.note}<p class="text-xs text-ink-muted">{tile.status.note}</p>{/if}
								<button type="button" class="link block text-xs" onclick={onShowWatch}>See details<span class="sr-only">: {tile.label}</span></button>
							</dd>
						</div>
					{/each}
				</dl>
			{/if}
			{#if options.length > 0 && !submitting}
				<div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-accent pt-3 text-sm">
					<span class="text-ink-muted">You can also</span>
					{#each options as option (option)}
						{#if option === "benchmark"}
							<button type="button" class="link" onclick={onBenchmark}>{OUTCOME_ACTION_LABELS.benchmark}</button>
						{:else if option === "submit"}
							<button type="button" class="link" onclick={() => (submitting = true)}>{approvalRequired ? "Submit" : "Finalize"} {winnerId && scores?.byModel.has(winnerId) ? "this choice" : "without a dataset test"}</button>
						{:else}
							<button type="button" class="link" onclick={onShowWatch}>Watch for changes</button>
						{/if}
					{/each}
				</div>
			{/if}
			{#if submitting && canSubmit}
				<div class="mt-4">
					<ApproveChoice
						{orgId}
						{projectId}
						quickCompare={trial}
						{approvalRequired}
						oncancel={() => (submitting = false)}
						onsubmitted={() => { submitting = false; void onSubmitted(); }}
					/>
				</div>
			{/if}
		{/if}
	</div>
	{#if concealed}
		<div class="absolute inset-0 flex flex-col items-start justify-center gap-1 px-4">
			<p class="text-sm font-semibold text-ink">Hidden during blind review</p>
			<button type="button" class="link text-sm" onclick={onReveal}>Reveal model names</button>
		</div>
	{/if}
</section>
