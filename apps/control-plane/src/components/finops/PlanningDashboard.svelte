<script lang="ts">
	interface WarningLimit {
		id: string;
		scope: string;
		maxProjectedMonthlyUsd?: number;
		maxCostPerRequestUsd?: number;
		preferredStrategy: string;
	}

	interface WorkspaceRow {
		workspaceId: string;
		workspaceName: string;
		teamId: string | null;
		teamName: string | null;
		owner?: { userId: string; label: string | null } | null;
		taskType: string;
		approvedModel: { modelName: string; tier: string } | null;
		workloadProfile: { name: string; scope: string } | null;
		effectiveGuardrail: WarningLimit | null;
		projectedEconomics: {
			projectedMonthlyCostUsd: number | null;
			projectedAnnualCostUsd: number | null;
			projectedCostPerRequestUsd: number | null;
		} | null;
		observedTestRunEconomics: { observedTestRunCostUsd: number } | null;
		optimizationAlternatives: Array<{
			modelId: string;
			modelName: string;
			providerName: string;
			projectedMonthlyCostUsd: number;
			deltaMonthlyUsd: number | null;
		}>;
	}

	interface DashboardData {
		summary: {
			projectedMonthlyCostUsd: number;
			projectedAnnualCostUsd: number;
			observedTestRunCostUsd: number;
			projectedWorkspaceCount: number;
			projectionUnavailableCount: number;
		};
		wiseStackCredits: { kind: "platform_credits"; platformCredits: number };
		workspaces: WorkspaceRow[];
		consolidationSignals: Array<{
			kind: string;
			key: string;
			workspaceNames: string[];
			message: string;
			disclaimer: string;
		}>;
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
	let scope = $state<"organization" | "team" | "workspace">("organization");
	let selectedTeamId = $state("");
	let selectedWorkspaceId = $state("");
	let maxMonthly = $state("");
	let maxPerRequest = $state("");
	let preferredStrategy = $state("balanced");

	let teams = $derived(
		Array.from(
			new Map(
				(data?.workspaces ?? [])
					.filter((workspace) => workspace.teamId)
					.map((workspace) => [
						workspace.teamId!,
						{ id: workspace.teamId!, name: workspace.teamName ?? "Team" },
					]),
			).values(),
		),
	);
	let scopedWorkspaces = $derived(
		scope === "team" && selectedTeamId
			? (data?.workspaces ?? []).filter((workspace) => workspace.teamId === selectedTeamId)
			: (data?.workspaces ?? []),
	);

	$effect(() => {
		void load();
	});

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
			const response = await fetch(`/api/orgs/${orgId}/finops/guardrails`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					scope,
					...(scope === "team" ? { teamId: selectedTeamId } : {}),
					...(scope === "workspace" ? { workspaceId: selectedWorkspaceId } : {}),
					maxProjectedMonthlyUsd: maxMonthly === "" ? undefined : Number(maxMonthly),
					maxCostPerRequestUsd: maxPerRequest === "" ? undefined : Number(maxPerRequest),
					preferredStrategy,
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

	function usd(value: number | null | undefined, digits = 2): string {
		return value == null
			? "Unavailable"
			: new Intl.NumberFormat("en-US", {
					style: "currency",
					currency: "USD",
					maximumFractionDigits: digits,
				}).format(value);
	}
</script>

<div class="space-y-6">
	<div>
		<p class="text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-400">FinOps</p>
		<h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Portfolio planning</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Compare projected production economics, observed test-run spend, and WiseStack credits without mixing the categories.
		</p>
	</div>

	{#if error}
		<div class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300" role="alert">{error}</div>
	{/if}
	{#if success}
		<div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{success}</div>
	{/if}

	<div class="grid gap-4 sm:grid-cols-3">
		<div class="card card-body">
			<p class="text-sm text-slate-500 dark:text-slate-400">Projected production</p>
			<p class="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "…" : usd(data?.summary.projectedMonthlyCostUsd)}/mo</p>
			<p class="mt-1 text-xs text-slate-500">{usd(data?.summary.projectedAnnualCostUsd)}/year · {(data?.summary.projectionUnavailableCount ?? 0)} unavailable</p>
		</div>
		<div class="card card-body">
			<p class="text-sm text-slate-500 dark:text-slate-400">Observed test runs</p>
			<p class="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "…" : usd(data?.summary.observedTestRunCostUsd, 6)}</p>
			<p class="mt-1 text-xs text-slate-500">Measured benchmark spend; not a monthly forecast</p>
		</div>
		<div class="card card-body">
			<p class="text-sm text-slate-500 dark:text-slate-400">WiseStack credits</p>
			<p class="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{loading ? "…" : (data?.wiseStackCredits.platformCredits ?? 0).toLocaleString()}</p>
			<p class="mt-1 text-xs text-slate-500">Platform credits; not provider inference dollars</p>
		</div>
	</div>

	<section class="card overflow-hidden">
		<div class="card-header">
			<h2 class="font-semibold text-slate-900 dark:text-white">Workspace economics</h2>
		</div>
		<div class="divide-y divide-slate-200 dark:divide-gray-800">
			{#if !loading && (data?.workspaces.length ?? 0) === 0}
				<p class="p-5 text-sm text-slate-500">No active workspaces yet.</p>
			{/if}
			{#each data?.workspaces ?? [] as workspace}
				<article class="space-y-3 p-5">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div>
							<a class="font-semibold text-brand-600 hover:underline dark:text-brand-400" href={`/app/workspaces/${workspace.workspaceId}`}>{workspace.workspaceName}</a>
							<p class="text-xs text-slate-500">{workspace.teamName ?? "Organization"} · {workspace.taskType}{#if workspace.owner?.label} · Owner: {workspace.owner.label}{/if}</p>
						</div>
						<div class="text-right text-sm">
							<p class="font-semibold text-slate-900 dark:text-white">{usd(workspace.projectedEconomics?.projectedMonthlyCostUsd)}/mo</p>
							<p class="text-xs text-slate-500">{workspace.approvedModel?.modelName ?? "No approved model"}</p>
						</div>
					</div>
					<div class="grid gap-2 text-xs text-slate-600 sm:grid-cols-3 dark:text-slate-400">
						<p>Profile: {workspace.workloadProfile?.name ?? "Not configured"}</p>
						<p>Observed: {usd(workspace.observedTestRunEconomics?.observedTestRunCostUsd, 6)}</p>
						<p>Guardrail: {workspace.effectiveGuardrail ? `${workspace.effectiveGuardrail.scope} · ${workspace.effectiveGuardrail.preferredStrategy}` : "None"}</p>
					</div>
					{#if workspace.optimizationAlternatives.length}
						<div class="rounded-md bg-slate-50 p-3 dark:bg-gray-900">
							<p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Requirement-compatible alternatives</p>
							<div class="mt-2 flex flex-wrap gap-2">
								{#each workspace.optimizationAlternatives as alternative}
									<span class="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-gray-700 dark:bg-gray-800">
										{alternative.modelName} · {usd(alternative.projectedMonthlyCostUsd)}/mo
									</span>
								{/each}
							</div>
						</div>
					{/if}
				</article>
			{/each}
		</div>
	</section>

	<div class="grid gap-6 lg:grid-cols-2">
		<section class="card">
			<div class="card-header"><h2 class="font-semibold text-slate-900 dark:text-white">Overlap signals</h2></div>
			<div class="card-body space-y-3">
				{#if !loading && (data?.consolidationSignals.length ?? 0) === 0}
					<p class="text-sm text-slate-500">No cross-workspace overlap detected.</p>
				{/if}
				{#each data?.consolidationSignals ?? [] as signal}
					<div class="rounded-lg border border-slate-200 p-3 dark:border-gray-700">
						<p class="text-sm font-medium text-slate-800 dark:text-slate-200">{signal.message}</p>
						<p class="mt-1 text-xs text-slate-500">{signal.disclaimer}</p>
					</div>
				{/each}
			</div>
		</section>

		{#if guardrailsEnabled}<section class="card">
			<div class="card-header"><h2 class="font-semibold text-slate-900 dark:text-white">Cost guardrails</h2></div>
			<div class="card-body space-y-4">
				{#each policies as policy}
					<div class="flex items-center justify-between gap-3 text-sm">
						<span class="capitalize text-slate-700 dark:text-slate-300">{policy.scope} · {policy.preferredStrategy.replace("_", " ")}</span>
						<span class="text-slate-500">{usd(policy.maxProjectedMonthlyUsd)}/mo · {usd(policy.maxCostPerRequestUsd, 6)}/request</span>
					</div>
				{/each}
				{#if canManage}
					<form class="space-y-3 border-t border-slate-200 pt-4 dark:border-gray-700" onsubmit={(event) => { event.preventDefault(); void saveGuardrail(); }}>
						<div class="grid gap-3 sm:grid-cols-2">
							<label class="text-sm">Scope
								<select class="form-input mt-1 w-full" bind:value={scope}>
									<option value="organization">Organization</option>
									<option value="team">Team</option>
									<option value="workspace">Workspace</option>
								</select>
							</label>
							{#if scope === "team"}
								<label class="text-sm">Team
									<select class="form-input mt-1 w-full" bind:value={selectedTeamId} required>
										<option value="">Select team</option>
										{#each teams as team}<option value={team.id}>{team.name}</option>{/each}
									</select>
								</label>
							{:else if scope === "workspace"}
								<label class="text-sm">Workspace
									<select class="form-input mt-1 w-full" bind:value={selectedWorkspaceId} required>
										<option value="">Select workspace</option>
										{#each scopedWorkspaces as workspace}<option value={workspace.workspaceId}>{workspace.workspaceName}</option>{/each}
									</select>
								</label>
							{/if}
							<label class="text-sm">Max projected monthly USD
								<input class="form-input mt-1 w-full" type="number" min="0" step="0.01" bind:value={maxMonthly} />
							</label>
							<label class="text-sm">Max per request USD
								<input class="form-input mt-1 w-full" type="number" min="0" step="0.000001" bind:value={maxPerRequest} />
							</label>
							<label class="text-sm">Preferred strategy
								<select class="form-input mt-1 w-full" bind:value={preferredStrategy}>
									<option value="balanced">Balanced</option>
									<option value="lowest_cost">Lowest cost</option>
									<option value="highest_quality">Highest quality</option>
								</select>
							</label>
						</div>
						<p class="text-xs text-slate-500">Selections that exceed a limit show a warning and require an audited override reason.</p>
						<button class="btn btn--primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save guardrail"}</button>
					</form>
				{/if}
			</div>
		</section>{/if}
	</div>
</div>
