<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { getWorkspaceProgress, getWorkspaceResumeUrl, progressStageClass } from "../../lib/find";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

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

	$effect(() => {
		load();
	});
</script>

<div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="mb-6">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Find models</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
			Choose an application scenario, review matching models, then optionally evaluate on your golden dataset.
		</p>
	</div>

	{#if error}
		<div class="card p-6 text-center">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
		</div>
	{:else}
		<div class="grid gap-6 lg:grid-cols-2">
			<section class="card p-5">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Start fresh</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
					Pick a catalog scenario to filter the model registry for your use case.
				</p>
				<a href={FIND_ROUTES.new} class="btn btn--primary">Start new scenario</a>
			</section>

			<section class="card p-5">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Resume a scenario</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
					Continue where you left off on an in-progress workspace.
				</p>
				{#if loading}
					<div class="space-y-2">
						{#each Array(3) as _}
							<div class="h-12 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
						{/each}
					</div>
				{:else if workspaces.length === 0}
					<p class="text-sm text-slate-500 dark:text-slate-400">No saved scenarios yet.</p>
				{:else}
					<ul class="space-y-2 max-h-64 overflow-y-auto">
						{#each workspaces.slice(0, 8) as workspace (workspace._id)}
							{@const progress = getWorkspaceProgress(workspace)}
							<li>
								<a
									href={getWorkspaceResumeUrl(workspace)}
									class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800/50 transition-colors"
								>
									<span class="text-sm font-medium text-slate-900 dark:text-white truncate">
										{workspace.name}
									</span>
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
			</section>
		</div>
	{/if}
</div>
