<script lang="ts">
	/**
	 * What the project has approved and what waits for a decision, across its benchmarks and its
	 * models approved without one. Sits at the top of the Benchmarks page (the Approvals page folded in).
	 */
	import DecisionHistory from "../decisions/DecisionHistory.svelte";
	import RecommendationApprovalPanel from "../../lib/features/benchmarks/ui/RecommendationApprovalPanel.svelte";
	import { FIND_ROUTES, type ProjectBenchmark } from "../../lib/find";
	import { getBenchmarkProgress } from "../../lib/find/project-progress";
	import { pendingProposal } from "../../lib/find/pending-proposal";
	import {
		approvedModelModelLabel,
		approvedModelTierLabel,
		formatProjectHomeDate,
		groupApprovalsByScenario,
	} from "../../lib/find/project-home";
	import { scenarioLabel } from "../../lib/find/scenario-label";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		teams: Team[];
		/** Shows "Download brief" (needs benchmark.export). */
		canExportBrief?: boolean;
	}

	let { orgId, projectId, activeTeamId, activeTeamName, teams, canExportBrief = false }: Props = $props();

	let benchmarks = $state<ProjectBenchmark[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	// The list leaves archived benchmarks out.
	const active = $derived(benchmarks);
	const approved = $derived(active.filter((benchmark) => benchmark.approvedModel));
	const byScenario = $derived(groupApprovalsByScenario(active));
	/** Each benchmark with a proposal waiting for a decision, on the benchmark or on one of its runs. */
	const pending = $derived(
		active.flatMap((benchmark) => {
			const waiting = pendingProposal(benchmark);
			return waiting ? [{ benchmark, ...waiting }] : [];
		}),
	);
	const ready = $derived(
		active.filter(
			(benchmark) =>
				benchmark.kind !== "decision" &&
				!benchmark.approvedModel &&
				!pendingProposal(benchmark) &&
				getBenchmarkProgress(benchmark).stage === "evaluated",
		),
	);

	async function load() {
		error = null;
		try {
			benchmarks = await listProjectBenchmarks(orgId, projectId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load approvals";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		orgId;
		projectId;
		void load();
	});

	/** The approval used a different prompt version than the benchmark now sends. */
	function stalePrompt(benchmark: ProjectBenchmark): boolean {
		if (benchmark.approvedModel?.withoutBenchmark) return false;
		const approved = benchmark.approvedModel?.prompt;
		const choice = benchmark.promptChoice;
		return Boolean(approved && choice && (approved.templateId !== choice.templateId || approved.version !== choice.version));
	}

	function modelLabel(benchmark: ProjectBenchmark, modelId?: string): string {
		return (
			benchmark.approvedModel?.withoutBenchmark?.modelName ||
			benchmark.recommendation?.withoutBenchmark?.modelName ||
			approvedModelModelLabel(benchmark) ||
			modelId ||
			"Model"
		);
	}
</script>

{#snippet approvalRow(benchmark: ProjectBenchmark)}
<li class="flex flex-wrap items-center justify-between gap-3 pt-1">
	<div class="min-w-0">
		<p class="text-sm font-medium text-slate-900 dark:text-white">
			{modelLabel(benchmark, benchmark.approvedModel?.modelId)}
			<span class="badge badge--success ml-2">{approvedModelTierLabel(benchmark.approvedModel?.tier)}</span>
		</p>
		<p class="text-xs text-slate-500 dark:text-slate-400">
			{benchmark.approvedModel?.withoutBenchmark ? "Approved without a benchmark" : `From ${benchmark.name}`} · approved {formatProjectHomeDate(benchmark.approvedModel?.acceptedAt ?? "")}
			{#if benchmark.driftWatch?.enabled}· drift watch on{/if}
			{#if benchmark.approvedModel?.prompt}· prompt v{benchmark.approvedModel.prompt.version}{/if}
		</p>
		{#if benchmark.approvedModel?.withoutBenchmark}
			<p class="mt-1 whitespace-pre-wrap wrap-anywhere text-xs text-slate-600 dark:text-slate-300">
				<span class="font-medium">No benchmark:</span> {benchmark.approvedModel.withoutBenchmark.reason}
			</p>
		{/if}
		{#if stalePrompt(benchmark)}
			<p class="mt-1 text-xs text-amber-700 dark:text-amber-300">
				Approved on prompt v{benchmark.approvedModel?.prompt?.version}; this benchmark now uses
				v{benchmark.promptChoice?.version}. Re-run it and approve again to ship v{benchmark.promptChoice?.version}.
			</p>
		{/if}
	</div>
	<div class="flex flex-wrap items-center gap-3">
	{#if benchmark.approvedModel?.withoutBenchmark}
		<a href={FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id)} class="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
			View approval
		</a>
		<a href={FIND_ROUTES.projectQuickCompareDetail(projectId, benchmark.approvedModel.withoutBenchmark.quickCompareId)} class="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
			View comparison
		</a>
	{:else}
		<a href={FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id)} class="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
			View evidence
		</a>
	{/if}
	{#if canExportBrief}
		<a href="/api/orgs/{orgId}/decisions/{benchmark._id}/brief?format=md" download class="btn btn--secondary text-sm">
			Download brief
		</a>
	{/if}
	</div>
</li>
{/snippet}


{#if loading}
	<p role="status" class="text-sm text-slate-500">Loading approvals…</p>
{:else if error}
	<div role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
		{error}
		<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
	</div>
{:else}
	<div class="space-y-4">
				<section aria-labelledby="decide-approved" class="card p-4">
					<h3 id="decide-approved" class="text-sm font-semibold text-slate-900 dark:text-white">Approved model per scenario</h3>
					<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Each scenario has one approved model. Approving another for the same scenario replaces it, and the earlier one stays in its history.</p>
					{#if approved.length === 0}
						<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">No model is approved for this project yet.</p>
					{:else}
						<ul class="mt-2 divide-y divide-slate-100 dark:divide-gray-800">
							{#each byScenario as group (group.scenarioId ?? "general")}
								<li class="py-3">
									<p class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{group.label}</p>
									{#if group.current}
										<ul>{@render approvalRow(group.current)}</ul>
									{:else}
										<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">No current approval.</p>
									{/if}
									{#if group.replaced.length > 0}
										<details class="mt-1">
											<summary class="cursor-pointer text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
												{group.replaced.length} earlier approval{group.replaced.length === 1 ? "" : "s"}
											</summary>
											<ul class="mt-1 divide-y divide-slate-100 border-l-2 border-slate-200 pl-3 dark:divide-gray-800 dark:border-gray-700">
												{#each group.replaced as benchmark (benchmark._id)}
													<li class="py-2 text-sm">
														<span class="text-slate-700 dark:text-slate-300">{modelLabel(benchmark, benchmark.approvedModel?.modelId)}</span>
														<span class="text-xs text-slate-500 dark:text-slate-400">
															· {benchmark.approvedModel?.withoutBenchmark ? "without a benchmark" : benchmark.name}
															· approved {formatProjectHomeDate(benchmark.approvedModel?.acceptedAt ?? "")}
															· replaced {formatProjectHomeDate(benchmark.approvedModel?.supersededAt ?? "")}
														</span>
													</li>
												{/each}
											</ul>
										</details>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				{#if pending.length > 0}
					<section aria-labelledby="decide-pending" class="card p-4">
						<h3 id="decide-pending" class="text-sm font-semibold text-slate-900 dark:text-white">In review</h3>
						<ul class="mt-2 divide-y divide-slate-100 dark:divide-gray-800">
							{#each pending as { benchmark, proposal, runId } (benchmark._id)}
								{#if benchmark.kind === "decision"}
									<li class="py-3">
										<RecommendationApprovalPanel
											{orgId}
											benchmarkId={benchmark._id}
											{proposal}
											modelName={modelLabel(benchmark, proposal.modelId)}
											tierLabel={approvedModelTierLabel("manual")}
											quickCompareHref={proposal.withoutBenchmark
												? FIND_ROUTES.projectQuickCompareDetail(projectId, proposal.withoutBenchmark.quickCompareId)
												: undefined}
											onreviewed={() => void load()}
										/>
									</li>
								{:else}
								<li class="flex flex-wrap items-center justify-between gap-3 py-3">
									<div class="min-w-0">
										<p class="text-sm font-medium text-slate-900 dark:text-white">
											{approvedModelTierLabel(proposal.tier)} recommendation from {benchmark.name}
										</p>
										<p class="text-xs text-slate-500 dark:text-slate-400">Scenario: {scenarioLabel(benchmark.scenarioId)}</p>
										<p class="text-xs text-slate-500 dark:text-slate-400">
											{proposal.status === "changes_requested" ? "Changes requested" : "Submitted"}
											{formatProjectHomeDate(proposal.reviewedAt ?? proposal.proposedAt)}
										</p>
									</div>
									<a
										href={runId ? FIND_ROUTES.projectBenchmarkRunResults(projectId, benchmark._id, runId) : FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id)}
										class="btn btn--secondary text-sm"
									>Review</a>
								</li>
								{/if}
							{/each}
						</ul>
					</section>
				{/if}

				{#if ready.length > 0}
					<section aria-labelledby="decide-ready" class="card p-4">
						<h3 id="decide-ready" class="text-sm font-semibold text-slate-900 dark:text-white">Ready to decide</h3>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
							These benchmarks have results. Pick the Performance, Budget or Balanced model and submit it for approval.
						</p>
						<ul class="mt-2 divide-y divide-slate-100 dark:divide-gray-800">
							{#each ready as benchmark (benchmark._id)}
								<li class="flex flex-wrap items-center justify-between gap-3 py-3">
									<p class="text-sm font-medium text-slate-900 dark:text-white">{benchmark.name}</p>
									<a href={FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id)} class="btn btn--secondary text-sm">Pick a recommendation</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}


		<details class="card p-4">
			<summary class="cursor-pointer text-sm font-semibold text-slate-900 dark:text-white">Decision history</summary>
			<div class="mt-3">
				<DecisionHistory {orgId} {teams} {activeTeamId} {activeTeamName} projectFilterId={projectId} embedded {canExportBrief} />
			</div>
		</details>
	</div>
{/if}
