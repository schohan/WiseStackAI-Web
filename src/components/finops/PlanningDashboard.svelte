<script lang="ts">
	import type { MonthlyRange, PlannedApproval, PortfolioProject } from "../../lib/features/finops/workflows/portfolio/portfolio-planning.service";
	import { FIND_ROUTES } from "../../lib/find/routes";
	import WorkloadPrompt from "./WorkloadPrompt.svelte";
	import { startingNumberCount } from "../../lib/find/workload-defaults";

	interface WarningLimit {
		id: string;
		scope: string;
		maxProjectedMonthlyUsd?: number;
		maxCostPerRequestUsd?: number;
	}

	/** What the dashboard endpoint sends: `PortfolioPlanningService.getDashboard`. */
	interface DashboardData {
		summary: {
			projectedMonthlyCostUsd: number;
			projectedAnnualCostUsd: number;
			projectedMonthlyRange: MonthlyRange | null;
			observedTestRunCostUsd: number;
			projectedProjectCount: number;
			projectionUnavailableCount: number;
			startingNumbersCount: number;
		};
		wiseStackCredits: { platformCredits: number };
		projects: PortfolioProject[];
	}

	interface Props {
		orgId: string;
		canManage?: boolean;
		guardrailsEnabled?: boolean;
	}

	let { orgId, canManage = false, guardrailsEnabled = false }: Props = $props();
	let data = $state<DashboardData | null>(null);
	let policies = $state<WarningLimit[]>([]);
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);
	let scope = $state<"organization" | "team" | "project">("organization");
	let selectedTeamId = $state("");
	let selectedProjectId = $state("");
	// A number input gives null once it is cleared.
	let maxMonthly = $state<number | null>(null);
	let estimate = $state<WorkloadPrompt>();
	let maxPerRequest = $state<number | null>(null);

	let teams = $derived(
		Array.from(
			new Map(
				(data?.projects ?? [])
					.filter((project) => project.teamId)
					.map((project) => [
						project.teamId!,
						{ id: project.teamId!, name: project.teamName ?? "Team" },
					]),
			).values(),
		),
	);
	let scopedProjects = $derived(
		scope === "team" && selectedTeamId
			? (data?.projects ?? []).filter((project) => project.teamId === selectedTeamId)
			: (data?.projects ?? []),
	);

	$effect(() => {
		void load();
	});

	/** Projects this limit would cover that have no expected volume, so every approval in them would warn. */
	const limitGiven = $derived(maxMonthly !== null || maxPerRequest !== null);
	const uncovered = $derived(
		scope === "project" || (scope === "team" && !selectedTeamId)
			? []
			: scopedProjects.filter((project) => !project.workload || project.workload.sources.requests === "default"),
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const dashboardResponse = await fetch(`/api/orgs/${orgId}/finops/dashboard`);
			if (!dashboardResponse.ok) throw new Error("Failed to load portfolio planning");
			data = (await dashboardResponse.json()) as DashboardData;
			if (guardrailsEnabled) {
				const policyResponse = await fetch(`/api/orgs/${orgId}/finops/guardrails`);
				if (!policyResponse.ok) throw new Error("Failed to load cost guardrails");
				const policyData = (await policyResponse.json()) as { policies: WarningLimit[] };
				policies = policyData.policies;
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message : "Failed to load planning";
		} finally {
			loading = false;
		}
	}

	async function saveGuardrail() {
		saving = true;
		error = null;
		success = null;
		try {
			if (estimate && !(await estimate.settle())) return;
			const response = await fetch(`/api/orgs/${orgId}/finops/guardrails`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					scope,
					...(scope === "team" ? { teamId: selectedTeamId } : {}),
					...(scope === "project" ? { projectId: selectedProjectId } : {}),
					maxProjectedMonthlyUsd: maxMonthly ?? undefined,
					maxCostPerRequestUsd: maxPerRequest ?? undefined,
				}),
			});
			const body = (await response.json().catch(() => ({}))) as { error?: string };
			if (!response.ok) throw new Error(body.error ?? "Failed to save guardrail");
			success = "Cost guardrail saved.";
			await load();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : "Failed to save guardrail";
		} finally {
			saving = false;
		}
	}

	function limitsLine(policy: WarningLimit): string {
		const limits = [
			policy.maxProjectedMonthlyUsd != null ? `${usd(policy.maxProjectedMonthlyUsd)}/mo` : null,
			policy.maxCostPerRequestUsd != null ? `${usd(policy.maxCostPerRequestUsd, 6)}/request` : null,
		].filter(Boolean);
		return limits.join(" · ") || "No limit set";
	}

	const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

	/** "Starting numbers" when nobody changed any of the three, null when all were set. */
	function startingLabel(workload: NonNullable<PortfolioProject["workload"]>): string | null {
		const count = startingNumberCount(workload.sources);
		if (count === 0) return null;
		return count === 3 ? "Starting numbers" : `${count} of 3 are starting numbers`;
	}

	const measuredTokens = (workload: NonNullable<PortfolioProject["workload"]>) =>
		workload.sources.inputTokens === "measured" && workload.sources.outputTokens === "measured";

	const fromUsage = (workload: NonNullable<PortfolioProject["workload"]>) =>
		Object.values(workload.sources).every((source) => source === "usage");

	const rangeLine = (range: MonthlyRange) => `${usd(range.lowUsd)} to ${usd(range.highUsd)}`;

	/** "10,000 requests a month, 1,000 tokens in and 250 out each" */
	function workloadLine(workload: NonNullable<PortfolioProject["workload"]>): string {
		const n = (value: number) => Math.round(value).toLocaleString();
		return `${n(workload.requestsPerMonth)} requests a month, ${n(workload.inputTokensPerRequest)} tokens in and ${n(workload.outputTokensPerRequest)} out each`;
	}

	/** Why a project has no monthly cost. */
	function missingCost(project: PortfolioProject): string {
		if (project.approvals.length === 0) return "No approved model";
		if (!project.workload) return "No workload plan";
		return "An approved model has no known price";
	}

	function alternativesNote(approval: PlannedApproval): string {
		if (approval.alternatives === null) return "No cheaper models suggested: this model has no published score to compare.";
		return "No cheaper live model has a published score this high.";
	}

	function usd(value: number | null | undefined, digits = 2): string {
		return value == null
			? "—"
			: new Intl.NumberFormat("en-US", {
					style: "currency",
					currency: "USD",
					maximumFractionDigits: digits,
				}).format(value);
	}
</script>

<div class="space-y-6">
	<div>
		<h1 class="page-title">Portfolio planning</h1>
		<p class="page-lede">
			What each project's approved models would cost in production, worked out from its workload plan. WiseStack does not see your production traffic.
		</p>
	</div>

	{#if error}
		<div class="notice notice--danger" role="alert">{error}</div>
	{/if}
	{#if success}
		<div class="notice notice--success" role="status">{success}</div>
	{/if}

	<div class="grid gap-4 sm:grid-cols-3">
		<div class="stat">
			<p class="stat-label">Estimated production cost</p>
			<p class="stat-value">{loading ? "…" : data?.summary.projectedProjectCount ? `${usd(data.summary.projectedMonthlyCostUsd)}/mo` : "—"}</p>
			{#if data}
				<p class="stat-note">
					{#if data.summary.projectedProjectCount}{usd(data.summary.projectedAnnualCostUsd)}/year for {plural(data.summary.projectedProjectCount, "project")}{:else}No project has an estimate yet{/if}{#if data.summary.projectionUnavailableCount && data.summary.projectedProjectCount}; {data.summary.projectionUnavailableCount} without an estimate{/if}
				</p>
				{#if data.summary.projectedMonthlyRange}<p class="stat-note">Range: {rangeLine(data.summary.projectedMonthlyRange)}/mo</p>{/if}
				{#if data.summary.startingNumbersCount}
					<p class="mt-2"><span class="badge badge--warning">{data.summary.startingNumbersCount} on starting numbers</span></p>
				{/if}
			{/if}
		</div>
		<div class="stat">
			<p class="stat-label">Benchmark run cost</p>
			<p class="stat-value">{loading ? "…" : data?.projects.some((project) => project.approvals.some((approval) => approval.observedTestRunEconomics)) ? usd(data.summary.observedTestRunCostUsd, 6) : "—"}</p>
			<p class="stat-note">The approved models' own runs. Sample runs call no provider, so they are left out.</p>
		</div>
		<div class="stat">
			<p class="stat-label">WiseStack credits</p>
			<p class="stat-value">{loading ? "…" : (data?.wiseStackCredits.platformCredits ?? 0).toLocaleString()}</p>
			<p class="stat-note">Balance for using WiseStack, not provider spend</p>
		</div>
	</div>

	<section class="card overflow-hidden">
		<div class="card-header">
			<h2 class="card-title">Projects</h2>
		</div>
		<div class="divide-y divide-line">
			{#if !loading && (data?.projects.length ?? 0) === 0}
				<p class="p-5 text-sm text-ink-subtle">No active projects yet.</p>
			{/if}
			{#each data?.projects ?? [] as project (project.projectId)}
				<article class="space-y-3 p-5">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="min-w-0">
							<a class="link font-semibold" href={FIND_ROUTES.project(project.projectId)}>{project.projectName}</a>
							<p class="text-xs text-ink-subtle">{[project.teamName ?? "Organization", project.owner?.label && `Owner: ${project.owner.label}`].filter(Boolean).join(" · ")}</p>
						</div>
						<div class="text-sm sm:text-right">
							{#if project.projectedEconomics}
								<p class="font-semibold text-ink">{usd(project.projectedEconomics.projectedMonthlyCostUsd)}/mo</p>
								<p class="text-xs text-ink-subtle">{project.projectedEconomics.monthlyRange ? `Range: ${rangeLine(project.projectedEconomics.monthlyRange)}` : "Estimate"}</p>
							{:else}
								<p class="font-medium text-ink-muted">No estimate</p>
								<p class="text-xs text-ink-subtle">{missingCost(project)}</p>
							{/if}
						</div>
					</div>

					<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
						{#if project.workload}
							<span>{workloadLine(project.workload)}</span>
							{#if startingLabel(project.workload)}<span class="badge badge--warning">{startingLabel(project.workload)}</span>{/if}
							{#if measuredTokens(project.workload)}<span class="badge badge--success">Tokens measured</span>{/if}
							{#if fromUsage(project.workload)}<span class="badge badge--success">From usage</span>{/if}
							<a class="link" href="{FIND_ROUTES.projectSettings(project.projectId)}#workload-planning">{startingLabel(project.workload) ? "Enter your own" : "Edit"}</a>
						{:else}
							<span>No workload plan.</span>
							<a class="link" href="{FIND_ROUTES.projectSettings(project.projectId)}#workload-planning">Set one up</a>
						{/if}
						{#if project.effectiveGuardrail}
							<span>Guardrail ({project.effectiveGuardrail.scope}): {limitsLine(project.effectiveGuardrail)}</span>
						{/if}
					</div>

					{#if project.approvals.length > 0}
						<ul class="divide-y divide-line rounded-lg border border-line" aria-label="Approved models for {project.projectName}">
							{#each project.approvals as approval (approval.benchmarkId)}
								<li class="space-y-2 p-3 text-sm">
									<div class="flex flex-wrap items-baseline justify-between gap-x-3">
										<p class="min-w-0 wrap-anywhere"><span class="font-medium text-ink">{approval.modelName}</span> <span class="text-ink-subtle">· {approval.scenarioLabel}</span></p>
										<p class="text-ink">{approval.projectedEconomics?.projectedMonthlyCostUsd == null ? "No cost" : `${usd(approval.projectedEconomics.projectedMonthlyCostUsd)}/mo`}</p>
									</div>
									{#if approval.alternatives?.length}
										<p class="text-xs text-ink-subtle">Cheaper, with the same or a higher published score. Compare one on your own data before switching:</p>
										<ul class="space-y-1">
											{#each approval.alternatives as alternative (alternative.modelId)}
												<li class="flex flex-wrap items-baseline justify-between gap-x-3 text-ink-muted">
													<span class="min-w-0 wrap-anywhere">{alternative.modelName}</span>
													<span>{usd(alternative.projectedMonthlyCostUsd)}/mo, {usd(alternative.savingMonthlyUsd)} less</span>
												</li>
											{/each}
										</ul>
									{:else if approval.projectedEconomics?.projectedMonthlyCostUsd != null}
										<p class="text-xs text-ink-subtle">{alternativesNote(approval)}</p>
									{/if}
								</li>
							{/each}
						</ul>
						{#if project.approvals.length > 1 && project.workload}
							<p class="text-xs text-ink-subtle">Requests are split evenly between the {project.approvals.length} approved models.</p>
						{/if}
					{/if}
				</article>
			{/each}
		</div>
	</section>

	{#if guardrailsEnabled}<section class="card">
		<div class="card-header"><h2 class="card-title">Cost guardrails</h2></div>
		<div class="card-body space-y-4">
			{#each policies as policy}
				<div class="flex items-center justify-between gap-3 text-sm">
					<span class="capitalize text-ink">{policy.scope}</span>
					<span class="text-ink-subtle">{limitsLine(policy)}</span>
				</div>
			{/each}
			{#if canManage}
				<form class="space-y-3 border-t border-line pt-4" onsubmit={(event) => { event.preventDefault(); void saveGuardrail(); }}>
					<div class="grid gap-3 sm:grid-cols-2">
						<label class="text-sm">Scope
							<select class="form-input mt-1 w-full" bind:value={scope}>
								<option value="organization">Organization</option>
								<option value="team">Team</option>
								<option value="project">Project</option>
							</select>
						</label>
						{#if scope === "team"}
							<label class="text-sm">Team
								<select class="form-input mt-1 w-full" bind:value={selectedTeamId} required>
									<option value="">Select team</option>
									{#each teams as team}<option value={team.id}>{team.name}</option>{/each}
								</select>
							</label>
						{:else if scope === "project"}
							<label class="text-sm">Project
								<select class="form-input mt-1 w-full" bind:value={selectedProjectId} required>
									<option value="">Select project</option>
									{#each scopedProjects as project}<option value={project.projectId}>{project.projectName}</option>{/each}
								</select>
							</label>
						{/if}
						<label class="text-sm">Max projected monthly USD
							<input class="form-input mt-1 w-full" type="number" min="0" step="0.01" bind:value={maxMonthly} />
						</label>
						<label class="text-sm">Max per request USD
							<input class="form-input mt-1 w-full" type="number" min="0" step="0.000001" bind:value={maxPerRequest} />
						</label>
					</div>
					{#if limitGiven && scope === "project" && selectedProjectId}
						{#key selectedProjectId}
							<WorkloadPrompt bind:this={estimate} {orgId} projectId={selectedProjectId} why="A cost limit is checked against an estimate. Without one, every approval in this project gets a warning." onsaved={() => void load()} />
						{/key}
					{:else if limitGiven && uncovered.length > 0}
						<div class="notice notice--warning text-sm">
							<p>{plural(uncovered.length, "project")} here {uncovered.length === 1 ? "has" : "have"} no request estimate, so this limit can't be checked properly. Add one:</p>
							<ul class="mt-1 flex flex-wrap gap-x-4 gap-y-1">
								{#each uncovered.slice(0, 5) as project (project.projectId)}
									<li><a class="link" href="{FIND_ROUTES.projectSettings(project.projectId)}#workload-planning">{project.projectName}</a></li>
								{/each}
								{#if uncovered.length > 5}<li>and {uncovered.length - 5} more</li>{/if}
							</ul>
						</div>
					{/if}
					<p class="text-xs text-ink-subtle">Selections that exceed a limit show a warning and require an audited override reason.</p>
					<button aria-busy={saving} class="btn btn--primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save guardrail"}</button>
				</form>
			{/if}
		</div>
	</section>{/if}
</div>
