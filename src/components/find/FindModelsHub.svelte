<script lang="ts">
	import ScenarioPicker from "./ScenarioPicker.svelte";
	import WorkspaceFlowExplainer from "./WorkspaceFlowExplainer.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces, ensureWorkspaceForScenario } from "../../lib/find/workspace-api";
	import { getWorkspaceProgress, getWorkspaceResumeUrl, progressStageClass } from "../../lib/find";
	import type { EvaluationScenarioSummary, ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let startingScenario = $state(false);
	let startError = $state<string | null>(null);

	const inProgressWorkspaces = $derived(
		workspaces.filter((w) => {
			const stage = getWorkspaceProgress(w).stage;
			return stage !== "saved" && stage !== "monitoring";
		}),
	);

	async function load() {
		loading = true;
		error = null;
		try {
			workspaces = await listWorkspaces(orgId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspaces";
		} finally {
			loading = false;
		}
	}

	async function onScenarioSelected(scenario: EvaluationScenarioSummary) {
		startingScenario = true;
		startError = null;
		try {
			const { workspace } = await ensureWorkspaceForScenario(orgId, scenario);
			window.location.href = FIND_ROUTES.candidates(workspace._id);
		} catch (err) {
			startError = err instanceof Error ? err.message : "Failed to start scenario";
			startingScenario = false;
		}
	}

	$effect(() => {
		load();
	});
</script>

<div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="mb-6">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Find models</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
			Pick an application scenario, shortlist candidates, then optionally prove the best fits on your golden
			dataset — all in one workspace per scenario.
		</p>
	</div>

	<div class="mb-6">
		<WorkspaceFlowExplainer />
	</div>

	{#if error}
		<div class="card p-6 text-center">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
		</div>
	{:else}
		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
			<section class="space-y-4">
				<div class="card p-5">
					<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Resume a scenario</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
						Each row is a scenario workspace — your shortlist, evaluations, and saved model stay together.
					</p>
					{#if loading}
						<div class="space-y-2">
							{#each Array(3) as _}
								<div class="h-12 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
							{/each}
						</div>
					{:else if inProgressWorkspaces.length === 0}
						<div
							class="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 p-4 text-center"
						>
							<p class="text-sm text-slate-600 dark:text-slate-400">
								No in-progress workspaces. Choose a scenario on the right to start.
							</p>
						</div>
					{:else}
						<ul class="space-y-2 max-h-80 overflow-y-auto">
							{#each inProgressWorkspaces.slice(0, 8) as workspace (workspace._id)}
								{@const progress = getWorkspaceProgress(workspace)}
								<li>
									<a
										href={getWorkspaceResumeUrl(workspace)}
										class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800/50 transition-colors"
									>
										<div class="min-w-0">
											<span class="text-sm font-medium text-slate-900 dark:text-white truncate block">
												{workspace.name}
											</span>
											<span class="text-xs text-slate-500 dark:text-slate-400">
												{#if workspace.shortlistedModelIds?.length}
													{workspace.shortlistedModelIds.length} shortlisted
												{:else}
													No shortlist yet
												{/if}
												{#if workspace.lastEvaluationId}
													· evaluation started
												{/if}
											</span>
										</div>
										<span class="badge text-xs shrink-0 {progressStageClass(progress.stage)}">
											{progress.label}
										</span>
									</a>
								</li>
							{/each}
						</ul>
						{#if workspaces.length > 8}
							<a
								href={FIND_ROUTES.myScenarios}
								class="text-xs text-primary mt-3 inline-block hover:underline"
							>
								View all in My scenarios →
							</a>
						{/if}
					{/if}
				</div>

				<a href={FIND_ROUTES.myScenarios} class="btn btn--ghost text-sm w-full justify-center">
					Manage all scenario workspaces
				</a>
			</section>

			<section class="card p-5">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Start a new scenario</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
					Select a catalog scenario to create a workspace and see matching models.
				</p>
				{#if startError}
					<div class="mb-4 rounded-md border border-danger/30 bg-danger/5 p-3">
						<p class="text-sm text-danger">{startError}</p>
					</div>
				{/if}
				{#if startingScenario}
					<div class="py-8 text-center">
						<p class="text-sm text-slate-600 dark:text-slate-400">Creating your scenario workspace…</p>
					</div>
				{:else}
					<ScenarioPicker {orgId} compact onselect={onScenarioSelected} />
				{/if}
			</section>
		</div>
	{/if}
</div>
