<script lang="ts">
	/**
	 * The project's approvals: what waits for a decision, and the model approved for each scenario,
	 * from dataset tests and from comparisons approved without one. Opens under Model Comparison's list.
	 */
	import { approvalEvidence } from "../../lib/approval-evidence";
	import { FIND_ROUTES, type ProjectBenchmark } from "../../lib/find";
	import { pendingProposal } from "../../lib/find/pending-proposal";
	import {
		approvedModelModelLabel,
		approvedModelTierLabel,
		formatProjectHomeDate,
		groupApprovalsByScenario,
	} from "../../lib/find/project-home";
	import { scenarioLabel } from "../../lib/find/scenario-label";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";

	interface Props {
		orgId: string;
		projectId: string;
		/** Shows "Download brief" (needs benchmark.export). */
		canExportBrief?: boolean;
	}

	let { orgId, projectId, canExportBrief = false }: Props = $props();

	let benchmarks = $state<ProjectBenchmark[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	// The list leaves archived benchmarks out.
	const active = $derived(benchmarks);
	const approved = $derived(active.filter((benchmark) => benchmark.approvedModel));
	const linkClass = "text-xs font-medium text-brand-700 hover:underline dark:text-brand-300";
	const byScenario = $derived(groupApprovalsByScenario(active));
	/** Each benchmark with a proposal waiting for a decision, on the benchmark or on one of its runs. */
	const pending = $derived(
		active.flatMap((benchmark) => {
			const waiting = pendingProposal(benchmark);
			return waiting ? [{ benchmark, ...waiting }] : [];
		}),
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
{@const evidence = approvalEvidence(benchmark, benchmarks, benchmark.approvedModel?.modelId ?? "")}
<li class="pt-1">
	<p class="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
		<span class="wrap-anywhere">{modelLabel(benchmark, benchmark.approvedModel?.modelId)}</span>
		<span class="badge badge--success">{approvedModelTierLabel(benchmark.approvedModel?.tier)}</span>
		{#if evidence.limited}<span class="badge badge--warning">Limited evidence</span>{/if}
	</p>
	<p class="mt-0.5 text-xs text-ink-subtle">
		{benchmark.approvedModel?.withoutBenchmark ? "From a comparison" : `From ${benchmark.name}`}{evidence.text && evidence.text !== "No dataset test" ? ` · ${evidence.text.charAt(0).toLowerCase()}${evidence.text.slice(1)}` : ""} · {formatProjectHomeDate(benchmark.approvedModel?.acceptedAt ?? "")}
		{#if benchmark.driftWatch?.enabled}· watched{/if}
		{#if benchmark.approvedModel?.prompt}· prompt v{benchmark.approvedModel.prompt.version}{/if}
	</p>
	{#if stalePrompt(benchmark)}
		<p class="notice notice--warning mt-1 text-xs">
			Approved on prompt v{benchmark.approvedModel?.prompt?.version}; this test now uses
			v{benchmark.promptChoice?.version}. Re-run it and approve again to ship v{benchmark.promptChoice?.version}.
		</p>
	{/if}
	<p class="mt-1 flex flex-wrap gap-x-3 gap-y-1">
		{#if benchmark.approvedModel?.withoutBenchmark}
			<a href={FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id)} class={linkClass}>View approval</a>
			<a href={FIND_ROUTES.projectQuickCompareDetail(projectId, benchmark.approvedModel.withoutBenchmark.quickCompareId)} class={linkClass}>View comparison</a>
		{:else}
			<a href={FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id)} class={linkClass}>View evidence</a>
		{/if}
		{#if canExportBrief}
			<a href="/api/orgs/{orgId}/decisions/{benchmark._id}/brief?format=md" download class={linkClass}>Download brief</a>
		{/if}
	</p>
</li>
{/snippet}

<div class="space-y-5">
	{#if loading}
		<p role="status" class="text-sm text-ink-subtle">Loading approvals…</p>
	{:else if error}
		<div role="alert" class="notice notice--danger">
			{error}
			<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
		</div>
	{:else}
		{#if pending.length > 0}
			<section aria-labelledby="decide-pending">
				<h3 id="decide-pending" class="flex items-center gap-2 text-sm font-semibold text-ink">
					Waiting for approval <span class="tab-count tab-count--alert">{pending.length}</span>
				</h3>
				<ul class="mt-2 space-y-2">
					{#each pending as { benchmark, proposal, runId } (benchmark._id)}
						{@const changes = proposal.status === "changes_requested"}
						{@const decision = benchmark.kind === "decision"}
						{@const evidence = approvalEvidence(benchmark, benchmarks, proposal.modelId)}
						<li class="flex items-start justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2.5">
							<span class="min-w-0">
								<span class="block wrap-anywhere text-sm font-medium text-ink">{decision ? modelLabel(benchmark, proposal.modelId) : `${approvedModelTierLabel(proposal.tier)} choice from ${benchmark.name}`}</span>
								<span class="block text-xs text-ink-subtle">{[evidence.text, scenarioLabel(benchmark.scenarioId)].filter(Boolean).join(" · ")} · {changes ? "changes requested" : "submitted"} {formatProjectHomeDate(proposal.reviewedAt ?? proposal.proposedAt)}</span>
							</span>
							<a
								href={runId ? FIND_ROUTES.projectBenchmarkRunResults(projectId, benchmark._id, runId) : FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id)}
								class="btn btn--secondary btn--sm shrink-0"
							>Review<span class="sr-only">: {benchmark.name}</span></a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<section aria-labelledby="decide-approved">
			<h3 id="decide-approved" class="text-sm font-semibold text-ink">Approved models</h3>
			{#if approved.length === 0}
				<p class="mt-1 text-sm text-ink-muted">None yet. Approve one from a comparison's model choice, or from a dataset test's results.</p>
			{:else}
				<ul class="mt-1 divide-y divide-line">
					{#each byScenario as group (group.scenarioId ?? "general")}
						<li class="py-2.5">
							<p class="eyebrow">{group.label}</p>
							{#if group.current}
								<ul>{@render approvalRow(group.current)}</ul>
							{:else}
								<p class="mt-1 text-sm text-ink-muted">No current approval.</p>
							{/if}
							{#if group.replaced.length > 0}
								<details class="mt-1">
									<summary class="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
										{group.replaced.length} earlier approval{group.replaced.length === 1 ? "" : "s"}
									</summary>
									<ul class="mt-1 divide-y divide-line border-l-2 border-line pl-3">
										{#each group.replaced as benchmark (benchmark._id)}
											<li class="py-2 text-sm">
												<span class="text-ink">{modelLabel(benchmark, benchmark.approvedModel?.modelId)}</span>
												<span class="text-xs text-ink-subtle">
													· {benchmark.approvedModel?.withoutBenchmark ? "without a dataset test" : benchmark.name}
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
			<p class="mt-2 text-xs text-ink-subtle">One approved model per scenario. Approving another replaces it; the earlier one stays in its history.</p>
		</section>
	{/if}
</div>
