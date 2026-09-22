<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "../find/WorkspaceSubNav.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { listWorkspaceTrials, type TrialRecord } from "../../lib/trial-api";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunTrials?: boolean;
		showTrials?: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		canRunTrials = false,
		showTrials = true,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let trials = $state<TrialRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, list] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceTrials(orgId, workspaceId),
			]);
			workspace = ws;
			trials = list;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load trials";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
>
	{#if !loading && workspace}
		<WorkspaceSubNav {workspaceId} {orgId} activeTab="trials" {showTrials} />
	{/if}

	<WorkspaceTabPanel>
		{#if loading}
			<p class="text-sm text-slate-500">Loading…</p>
		{:else if error}
			<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
		{:else}
			<div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-4">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Trials</h2>
					<p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
						Bake off a prompt against the top ranked models in a category.
					</p>
				</div>
				{#if canRunTrials}
					<a
						href={FIND_ROUTES.workspaceTrialNew(workspaceId)}
						class="btn btn--primary text-sm shrink-0"
					>
						New trial
					</a>
				{/if}
			</div>

			{#if trials.length === 0}
				<div
					class="rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-10 text-center"
				>
					<p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
						Run a prompt against the current top 10 scored models. Pick a winner and add it to an
						evaluation shortlist.
					</p>
				</div>
			{:else}
				<ul class="space-y-3">
					{#each trials as trial (trial._id)}
						<li
							class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4"
						>
							<div class="flex flex-wrap items-start justify-between gap-3">
								<div class="min-w-0">
									<a
										href={FIND_ROUTES.workspaceTrialDetail(workspaceId, trial._id)}
										class="font-medium text-slate-900 dark:text-white hover:text-brand-600"
									>
										{trial.prompt.slice(0, 80)}{trial.prompt.length > 80 ? "…" : ""}
									</a>
									<p class="mt-1 text-xs text-slate-500">
										{trial.categoryId} · {trial.models.length} models · {trial.status}
									</p>
								</div>
								<span class="text-xs font-medium uppercase tracking-wide text-slate-500">
									{trial.status}
								</span>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
