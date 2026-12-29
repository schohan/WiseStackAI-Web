<script lang="ts">
	/**
	 * The page of a model approved without a benchmark (`kind: "decision"`): what was picked, from which
	 * comparison and why, where the approval stands, its record, and the watch once approved.
	 */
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

	const status = $derived.by(() => {
		if (decision.approvedModel?.supersededAt) {
			return { label: "Replaced", detail: `Replaced by a later approval on ${formatProjectHomeDate(decision.approvedModel.supersededAt)}.`, tone: "neutral" };
		}
		if (decision.approvedModel) {
			const label = isSelfApproved(decision.recommendation) ? "Self-approved" : "Approved";
			return { label, detail: `${label} on ${formatProjectHomeDate(decision.approvedModel.acceptedAt)}.`, tone: "good" };
		}
		if (review === "rejected") return { label: "Rejected", detail: "An approver rejected it. Choose again from the comparison to submit another.", tone: "neutral" };
		if (review === "withdrawn") return { label: "Withdrawn", detail: "The proposer withdrew it.", tone: "neutral" };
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
					tierLabel: "No benchmark",
					modelName: pick?.modelName ?? null,
					savedAtLabel: formatProjectHomeDate(decision.approvedModel.acceptedAt),
				}
			: undefined,
	);
</script>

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
		/>
	{:else}
	<section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900 sm:p-5" aria-labelledby="decision-title">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h2 id="decision-title" class="text-base font-semibold">Model decision without a benchmark</h2>
			<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {chipClass}" role="status">{status.label}</span>
		</div>
		<dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
			<dt class="text-slate-500 dark:text-slate-400">Model</dt>
			<dd class="wrap-anywhere">{pick?.modelName ?? decision.recommendation?.modelId ?? "Unknown model"} · {approvedModelTierLabel("manual")}</dd>
			{#if comparisonHref}
				<dt class="text-slate-500 dark:text-slate-400">Picked in</dt>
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
		{#if status.detail}<p class="text-sm text-slate-600 dark:text-slate-400">{status.detail}</p>{/if}
		{#if comparisonHref}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				To test this model on a labeled dataset, use <a class="link" href={comparisonHref}>Benchmark this choice</a> on its comparison.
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
