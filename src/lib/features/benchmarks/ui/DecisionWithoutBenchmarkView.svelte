<script lang="ts">
	/**
	 * The page of a model approved without a benchmark (`kind: "decision"`): what was picked, from which
	 * comparison and why, where the approval stands, its record, and the watch once approved.
	 */
	import { approvalSummary, type ApprovalSummary } from "../../../approval-evidence";
	import { comparisonTests, datasetScores } from "../../../comparison-dataset-test";
	import { currentApprovalFor, switchingText, type ModelFacts } from "../../../find/current-model";
	import { fetchQuickCompare, type QuickCompareRecord } from "../../../quick-compare-api";
	import { listQuickCompareRuns, successfulRunModels } from "../../../quick-compare-runs";
	import { rankModelsFromJudgments } from "../../quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
	import ApprovalSummaryView from "./ApprovalSummaryView.svelte";
	import { listProjectBenchmarks } from "./benchmark-api";
	import DriftWatchPanel from "../../../../components/find/DriftWatchPanel.svelte";
	import RecommendationApprovalPanel from "./RecommendationApprovalPanel.svelte";
	import BenchmarkDecisionRecord from "./BenchmarkDecisionRecord.svelte";
	import { FIND_ROUTES, type ProjectBenchmark } from "../../../find";
	import { isSelfApproved } from "../../../find/types";
	import { approvedModelTierLabel, formatProjectHomeDate } from "../../../find/project-home";

	interface Props {
		orgId: string;
		projectId: string;
		decision: ProjectBenchmark;
		/** Reads the decision again after a review or a watch change. */
		onchanged: () => void;
	}

	let { orgId, projectId, decision, onchanged }: Props = $props();

	const pick = $derived(decision.approvedModel?.withoutBenchmark ?? decision.recommendation?.withoutBenchmark);
	const review = $derived(decision.recommendation?.status);
	const waiting = $derived(!decision.approvedModel && (review === "proposed" || review === "changes_requested"));
	const comparisonHref = $derived(pick ? FIND_ROUTES.projectQuickCompareDetail(projectId, pick.quickCompareId) : undefined);

	/** The comparison it was picked in, and the project's tests and approvals. Undefined while loading, null when gone. */
	let comparison = $state<QuickCompareRecord | null | undefined>(undefined);
	let records = $state<ProjectBenchmark[]>([]);
	const comparisonId = $derived(pick?.quickCompareId);
	$effect(() => {
		const id = comparisonId;
		decision;
		if (!id) return;
		let cancelled = false;
		void Promise.all([fetchQuickCompare(orgId, id).catch(() => null), listProjectBenchmarks(orgId, projectId).catch(() => [])]).then(([found, list]) => {
			if (cancelled) return;
			records = list;
			comparison = found;
		});
		return () => { cancelled = true; };
	});

	/** Must-haves, evidence, cost and risks, from the latest run the model answered in. */
	const summary = $derived.by((): ApprovalSummary | null => {
		if (!comparison || !pick) return null;
		const run = [...listQuickCompareRuns(comparison)].reverse().find((item) => successfulRunModels(item).some((model) => model.displayName === pick.modelName));
		const model = run?.models.find((item) => item.displayName === pick.modelName);
		if (!run || !model) return null;
		const answered = successfulRunModels(run);
		const row = rankModelsFromJudgments(answered, run.judgments, "human").find((item) => item.inferenceId === model.inferenceId);
		const scores = datasetScores(comparisonTests(records, comparison._id), run.models);
		const tested = scores?.byModel.get(model.inferenceId) ?? null;
		const factsOf = (item: { inferenceId: string; displayName: string }): ModelFacts => {
			const output = run.outputs.find((entry) => entry.inferenceId === item.inferenceId);
			const score = scores?.byModel.get(item.inferenceId)?.value;
			return { name: item.displayName, costUsd: output?.observedTestRunCostUsd ?? null, latencyMs: output?.latencyMs ?? null, score: score !== undefined && score <= 1 ? score : null };
		};
		const facts = factsOf(model);
		const standing = currentApprovalFor(records, decision.scenarioId);
		const standingName = standing?._id === decision._id ? undefined
			: standing?.approvedModel?.withoutBenchmark?.modelName ?? standing?.runs?.flatMap((item) => item.modelSnapshots ?? []).find((item) => item.modelId === standing.approvedModel?.modelId)?.displayName;
		const current = answered.find((item) => item.displayName === standingName && item.inferenceId !== model.inferenceId);
		const switching = current ? switchingText(facts, factsOf(current)) : null;
		return approvalSummary({
			mustHaves: comparison.mustHaves ?? null,
			latencyMs: facts.latencyMs,
			costUsd: facts.costUsd,
			monthlyUsd: run.outputs.find((entry) => entry.inferenceId === model.inferenceId)?.costProjection?.projectedMonthlyCostUsd ?? null,
			cases: tested ? tested.cases : null,
			score: tested && scores ? `${scores.label} ${tested.text}` : null,
			votes: { won: row?.wins ?? 0, counted: (row?.wins ?? 0) + (row?.losses ?? 0) + (row?.ties ?? 0) },
			better: tested && scores?.best && scores.best.displayName !== model.displayName ? { name: scores.best.displayName, score: `${scores.label} ${scores.best.score.text}` } : null,
			switching: current && switching ? { from: current.displayName, text: switching } : null,
		});
	});

	const status = $derived.by(() => {
		if (decision.approvedModel?.supersededAt) {
			return { label: "Replaced", detail: `Replaced by a later approval on ${formatProjectHomeDate(decision.approvedModel.supersededAt)}.`, tone: "neutral" };
		}
		if (decision.approvedModel) {
			const label = isSelfApproved(decision.recommendation) ? "Self-approved" : "Approved";
			return { label, detail: `${label} on ${formatProjectHomeDate(decision.approvedModel.acceptedAt)}.`, tone: "good" };
		}
		if (review === "rejected") return { label: "Rejected", detail: "An approver rejected it. Choose again from the comparison to submit another.", tone: "neutral" };
		if (review === "withdrawn") return { label: "Withdrawn", detail: "The person who submitted it withdrew it.", tone: "neutral" };
		return { label: "Not submitted", detail: "", tone: "neutral" };
	});

	const chipClass = $derived(
		status.tone === "good"
			? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
			: status.tone === "warn"
				? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
				: "bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300",
	);

	const savedModel = $derived(
		decision.approvedModel
			? {
					tierLabel: "No dataset test",
					modelName: pick?.modelName ?? null,
					savedAtLabel: formatProjectHomeDate(decision.approvedModel.acceptedAt),
				}
			: undefined,
	);
</script>

{#snippet evidence()}
	{#if summary}
		<ApprovalSummaryView {summary} />
	{:else if comparison === undefined}
		<p class="text-sm text-ink-subtle" role="status">Loading the evidence…</p>
	{:else}
		<p class="text-sm text-ink-muted">The comparison it was chosen in is gone or changed, so its evidence can't be shown.</p>
	{/if}
{/snippet}

<div class="max-w-3xl space-y-5">
	{#if waiting && decision.recommendation}
		<!-- While it waits, the review panel shows the model, the reason, the comparison and the actions. -->
		<RecommendationApprovalPanel
			{orgId}
			benchmarkId={decision._id}
			proposal={decision.recommendation}
			modelName={pick?.modelName ?? decision.recommendation.modelId}
			tierLabel={approvedModelTierLabel("manual")}
			quickCompareHref={comparisonHref}
			onreviewed={onchanged}
		>
			{#snippet summary()}{@render evidence()}{/snippet}
		</RecommendationApprovalPanel>
	{:else}
	<section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900 sm:p-5" aria-labelledby="decision-title">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h2 id="decision-title" class="text-base font-semibold">Model decision without a dataset test</h2>
			<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {chipClass}" role="status">{status.label}</span>
		</div>
		<dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
			<dt class="text-slate-500 dark:text-slate-400">Model</dt>
			<dd class="wrap-anywhere">{pick?.modelName ?? decision.recommendation?.modelId ?? "Unknown model"} · {approvedModelTierLabel("manual")}</dd>
			{#if comparisonHref}
				<dt class="text-slate-500 dark:text-slate-400">Chosen in</dt>
				<dd><a class="link" href={comparisonHref}>The comparison it came from</a></dd>
			{/if}
			{#if decision.recommendation?.proposedAt}
				<dt class="text-slate-500 dark:text-slate-400">Submitted</dt>
				<dd>{formatProjectHomeDate(decision.recommendation.proposedAt)}</dd>
			{/if}
			{#if pick?.reason}
				<dt class="text-slate-500 dark:text-slate-400">Reason</dt>
				<dd class="whitespace-pre-wrap wrap-anywhere">{pick.reason}</dd>
			{/if}
			{#if decision.recommendation?.reviewNote}
				<dt class="text-slate-500 dark:text-slate-400">Review note</dt>
				<dd class="whitespace-pre-wrap wrap-anywhere">{decision.recommendation.reviewNote}</dd>
			{/if}
		</dl>
		{@render evidence()}
		{#if status.detail}<p class="text-sm text-slate-600 dark:text-slate-400">{status.detail}</p>{/if}
		{#if comparisonHref}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				To test this model on many cases, open <a class="link" href="{comparisonHref}#dataset">Dataset test</a> on its comparison.
			</p>
		{/if}
	</section>
	{/if}

	<DriftWatchPanel
		{orgId}
		benchmarkId={decision._id}
		{projectId}
		hasSavedModel={Boolean(decision.approvedModel && !decision.approvedModel.supersededAt)}
		driftWatch={decision.driftWatch}
		emptyMessage={decision.approvedModel?.supersededAt
			? "A later approval replaced this one, so its model is no longer watched from here."
			: "Once this model is approved, you can watch it for changes."}
		{savedModel}
		onupdated={onchanged}
	/>

	<BenchmarkDecisionRecord
		{orgId}
		benchmarkId={decision._id}
		showComments={!waiting}
		version={`${review ?? ""}:${decision.recommendation?.reviewedAt ?? ""}:${decision.approvedModel?.acceptedAt ?? ""}`}
	/>
</div>
