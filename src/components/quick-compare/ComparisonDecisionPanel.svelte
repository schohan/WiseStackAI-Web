<script lang="ts">
	import ApproveChoice from "../find/ApproveChoice.svelte";
	import ChoiceWatchPanel from "../drift/ChoiceWatchPanel.svelte";
	import SaveAsTestCase from "./SaveAsTestCase.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { matchDisplayTitle } from "../../lib/find/project-home";
	import { createDraftBenchmark, listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import type { QuickCompareRecord, QuickCompareSnapshotModel } from "../../lib/quick-compare-api";
	import type { QuickCompareRunView } from "../../lib/quick-compare-runs";

	/**
	 * What to do with the result: the model choice and its approval, watching it, and reusing
	 * this comparison. Sits beside the tabs on wide screens and below them otherwise.
	 */
	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		trial: QuickCompareRecord;
		savedWinner: { run: QuickCompareRunView; model: QuickCompareSnapshotModel } | null;
		/** The viewer can run comparisons, so can choose and add to collections. */
		canManage: boolean;
		/** There is a finished run with an answer to choose from. */
		canChoose: boolean;
		canCreateBenchmarkDraft: boolean;
		canSaveCase: boolean;
		suggestedCaseAnswer: string;
		/** Shown as a hint while nothing is chosen. */
		leaderName?: string | null;
		busy: boolean;
		onChoose: () => void;
		onAddToCollection: () => void;
	}

	let {
		orgId,
		projectId,
		activeTeamId,
		trial,
		savedWinner,
		canManage,
		canChoose,
		canCreateBenchmarkDraft,
		canSaveCase,
		suggestedCaseAnswer,
		leaderName = null,
		busy,
		onChoose,
		onAddToCollection,
	}: Props = $props();

	/** A benchmark draft already started from this comparison, to continue instead of starting another. */
	let existingDraftId = $state<string | null>(null);
	/** Where this comparison's model choice stands when it was submitted for approval without a benchmark. */
	let approval = $state<{ status: "in_review" | "changes_requested" | "approved"; modelName: string } | null>(null);
	/** Bumped after "Approve this choice" submits, to read the approval again. */
	let approvalReload = $state(0);
	let creatingBenchmark = $state(false);
	let benchmarkError = $state<string | null>(null);

	const hasNamedChoice = $derived(Boolean(savedWinner && trial.choice));
	const showReuse = $derived(canSaveCase || (canManage && Boolean(savedWinner)) || (canCreateBenchmarkDraft && !hasNamedChoice));
	const approvalBadge = $derived(
		approval?.status === "approved"
			? { label: "Approved", tone: "badge--success" }
			: approval?.status === "changes_requested"
				? { label: "Changes requested", tone: "badge--danger" }
				: approval
					? { label: "Awaiting approval", tone: "badge--warning" }
					: null,
	);

	$effect(() => {
		const matchId = trial._id;
		approvalReload;
		existingDraftId = null;
		approval = null;
		if (!canCreateBenchmarkDraft || !matchId) return;
		let cancelled = false;
		void listProjectBenchmarks(orgId, projectId)
			.then((benchmarks) => {
				if (cancelled) return;
				existingDraftId = benchmarks.find((benchmark) =>
					benchmark.status === "draft" && benchmark.sourceMatch?.matchId === matchId)?._id ?? null;
				// The approval of this comparison's choice; it names the model it approved.
				const decision = benchmarks.find((benchmark) =>
					benchmark.kind === "decision" && !benchmark.approvedModel?.supersededAt &&
					(benchmark.approvedModel?.withoutBenchmark ?? benchmark.recommendation?.withoutBenchmark)?.quickCompareId === matchId);
				const pick = decision?.approvedModel?.withoutBenchmark ?? decision?.recommendation?.withoutBenchmark;
				if (decision && pick) {
					approval = {
						status: decision.approvedModel ? "approved" : decision.recommendation?.status === "changes_requested" ? "changes_requested" : "in_review",
						modelName: pick.modelName,
					};
				}
			})
			.catch(() => {
				// Creating a new draft, or submitting the choice, still works.
			});
		return () => { cancelled = true; };
	});

	async function createBenchmarkFromMatch() {
		if (!activeTeamId || !canCreateBenchmarkDraft || creatingBenchmark) return;
		creatingBenchmark = true;
		benchmarkError = null;
		try {
			const draft = await createDraftBenchmark(orgId, {
				projectId,
				teamId: activeTeamId,
				// Named after what the model is for, when the comparison has a named choice.
				name: trial.choice?.name.trim() || trial.name?.trim() || matchDisplayTitle(trial.prompt),
				// A comparison on General leaves the scenario for the wizard's first step.
				scenarioId: trial.scenarioId ?? undefined,
				sourceMatchId: trial._id,
			});
			window.location.href = FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: draft._id });
		} catch (err) {
			benchmarkError = err instanceof Error ? err.message : "Could not create the benchmark draft";
			creatingBenchmark = false;
		}
	}
</script>

{#snippet benchmarkAction(label: string, hint: string)}
	<div class="space-y-1.5">
		{#if existingDraftId}
			<a class="btn btn--secondary btn--sm" href={FIND_ROUTES.projectBenchmarkNew(projectId, { benchmarkId: existingDraftId })}>Continue benchmark setup</a>
			<p class="text-xs text-slate-600 dark:text-slate-400">You started a benchmark from this comparison.</p>
		{:else}
			<button aria-busy={creatingBenchmark} type="button" class="btn btn--secondary btn--sm" disabled={creatingBenchmark} onclick={createBenchmarkFromMatch}>
				{creatingBenchmark ? "Creating draft…" : label}
			</button>
			<p class="text-xs text-slate-600 dark:text-slate-400">{hint}</p>
		{/if}
		{#if benchmarkError}<p class="text-sm text-red-600 dark:text-red-400" role="alert">{benchmarkError}</p>{/if}
	</div>
{/snippet}

<div class="space-y-4">
	<section
		class="rounded-xl border border-brand-200 border-l-4 border-l-brand-500 bg-brand-50/60 p-4 dark:border-brand-900 dark:border-l-brand-400 dark:bg-brand-950/30"
		aria-labelledby="best-match-title"
	>
		<p class="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">Decision</p>
		<h2 id="best-match-title" class="mt-1 text-base font-semibold" tabindex="-1">Model choice</h2>

		{#if savedWinner}
			<div class="mt-3 rounded-lg border border-emerald-200 bg-white p-3 dark:border-emerald-900 dark:bg-gray-900">
				<div class="flex items-start gap-2">
					<svg class="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
					<div class="min-w-0">
						<p class="wrap-anywhere font-semibold text-slate-900 dark:text-white">{trial.choice?.name ?? savedWinner.model.displayName}</p>
						<p class="text-xs text-slate-600 dark:text-slate-400">
							{trial.choice ? `${savedWinner.model.displayName} · ` : ""}Run {savedWinner.run.number}
						</p>
						{#if trial.choice?.note}<p class="mt-1.5 wrap-anywhere text-sm text-slate-700 dark:text-slate-300">{trial.choice.note}</p>{/if}
					</div>
				</div>
				{#if approvalBadge}
					<div class="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-gray-800">
						<span class="badge {approvalBadge.tone}" role="status">{approvalBadge.label}</span>
						<a class="link" href={FIND_ROUTES.projectBenchmarks(projectId)}>See approvals</a>
					</div>
				{/if}
			</div>
		{:else}
			<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">
				No model chosen yet.{#if leaderName}{" "}<span class="text-slate-800 dark:text-slate-200">{leaderName}</span> leads the ranking.{/if}
			</p>
		{/if}

		{#if canManage && canChoose}
			<button type="button" class="btn {savedWinner ? 'btn--secondary' : 'btn--primary'} btn--sm mt-3 w-full" disabled={busy} onclick={onChoose}>
				{savedWinner ? "Change model choice" : "Choose a model"}
			</button>
		{/if}

		{#if hasNamedChoice && canCreateBenchmarkDraft}
			<div class="mt-4 space-y-3 border-t border-brand-200/70 pt-4 dark:border-brand-900">
				{@render benchmarkAction(
					"Benchmark this choice",
					trial.scenarioId
						? "Test the chosen model against the others on a labeled dataset."
						: "Test the chosen model against the others on a labeled dataset. You pick a scenario first.",
				)}
				{#if !approval}
					<ApproveChoice {orgId} {projectId} quickCompare={trial} onsubmitted={() => (approvalReload += 1)} />
				{/if}
			</div>
		{/if}
	</section>

	{#if hasNamedChoice}
		<ChoiceWatchPanel {orgId} quickCompareId={trial._id} />
	{/if}

	{#if showReuse}
		<section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900" aria-labelledby="next-steps-title">
			<h2 id="next-steps-title" class="text-sm font-semibold">Reuse this comparison</h2>
			{#if canCreateBenchmarkDraft && !hasNamedChoice}
				{@render benchmarkAction("Create benchmark", "Test this prompt and these models with a labeled dataset.")}
			{/if}
			{#if canSaveCase}
				<SaveAsTestCase {orgId} {projectId} matchId={trial._id} suggestedAnswer={suggestedCaseAnswer} hasAttachment={Boolean(trial.attachments?.length)} />
			{/if}
			{#if canManage && savedWinner}
				<div class="space-y-1.5">
					<button type="button" class="btn btn--secondary btn--sm" disabled={busy} onclick={onAddToCollection}>Add model to collection</button>
					<p class="text-xs text-slate-600 dark:text-slate-400">Keep {savedWinner.model.displayName} in a collection for later comparisons.</p>
				</div>
			{/if}
		</section>
	{/if}
</div>
