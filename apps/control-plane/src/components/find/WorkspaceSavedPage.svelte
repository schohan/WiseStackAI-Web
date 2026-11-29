<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { listWorkspaceBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import type { ScenarioWorkspace, WorkspaceBenchmark } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let benchmarks = $state<WorkspaceBenchmark[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const withApprovedModel = $derived(
		benchmarks.filter((e) => e.approvedModel),
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceBenchmarks(orgId, workspaceId),
			]);
			workspace = ws;
			benchmarks = evals;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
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
>
	{#if loading}
		<p class="text-sm text-slate-500">Loading…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600">{error}</div>
	{:else if workspace}
		<section class="card p-6 mt-4">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">
				ApprovedModel models (per benchmark)
			</h2>
			{#if withApprovedModel.length === 0}
				<p class="text-sm text-slate-500">
					No approved model yet. Complete a benchmark and submit a recommendation.
				</p>
			{:else}
				<ul class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each withApprovedModel as ev (ev._id)}
						<li class="py-3 flex justify-between gap-3">
							<div>
								<p class="text-sm font-medium">{ev.name}</p>
								<p class="text-xs text-slate-500">
									{ev.approvedModel?.tier} · {ev.approvedModel?.modelId}
								</p>
							</div>
							<a
								href={FIND_ROUTES.workspaceBenchmarkResults(workspaceId, ev._id)}
								class="text-xs text-primary"
							>
								Results
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</FindModelsWorkspaceLayout>
