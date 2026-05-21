<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { getWorkspaceProgress, getWorkspaceResumeUrl, progressStageClass } from "../../lib/find";
	import type { ScenarioWorkspace } from "../../lib/find";

	type WorkspaceFilter = "in_progress" | "all" | "saved";

	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let filter = $state<WorkspaceFilter>("in_progress");

	const filteredWorkspaces = $derived(
		workspaces.filter((w) => {
			const stage = getWorkspaceProgress(w).stage;
			if (filter === "in_progress") {
				return stage !== "saved" && stage !== "monitoring";
			}
			if (filter === "saved") {
				return stage === "saved" || stage === "monitoring";
			}
			return true;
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

	$effect(() => {
		load();
	});

	function filterButtonClass(active: boolean): string {
		return `px-3 py-1.5 text-xs font-medium rounded-full transition-colors ${
			active
				? "bg-primary text-white"
				: "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700"
		}`;
	}
</script>

<div class="card p-5">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
		<div>
			<h2 class="text-base font-semibold text-slate-900 dark:text-white">Your workspaces</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
				Shortlists, evaluations, and saved models for each application scenario.
			</p>
		</div>
		<a href={FIND_ROUTES.hubTab("catalog")} class="btn btn--primary text-sm shrink-0">
			Start new scenario
		</a>
	</div>

	<div class="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Workspace filters">
		<button type="button" class={filterButtonClass(filter === "in_progress")} onclick={() => (filter = "in_progress")}>
			In progress
		</button>
		<button type="button" class={filterButtonClass(filter === "all")} onclick={() => (filter = "all")}>
			All
		</button>
		<button type="button" class={filterButtonClass(filter === "saved")} onclick={() => (filter = "saved")}>
			Saved & monitoring
		</button>
	</div>

	{#if error}
		<p class="text-sm text-danger mb-3">{error}</p>
		<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
	{:else if loading}
		<div class="space-y-2">
			{#each Array(4) as _}
				<div class="h-14 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			{/each}
		</div>
	{:else if filteredWorkspaces.length === 0}
		<div class="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 p-6 text-center">
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
				{#if filter === "in_progress"}
					No in-progress workspaces.
				{:else if filter === "saved"}
					No saved models yet. Complete an evaluation and promote a winner.
				{:else}
					No workspaces yet.
				{/if}
			</p>
			<a href={FIND_ROUTES.hubTab("catalog")} class="btn btn--secondary text-sm">Browse scenario catalog</a>
		</div>
	{:else}
		<ul class="space-y-2">
			{#each filteredWorkspaces as workspace (workspace._id)}
				{@const progress = getWorkspaceProgress(workspace)}
				<li>
					<a
						href={getWorkspaceResumeUrl(workspace)}
						class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-gray-700 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50 transition-colors"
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
									· evaluation run
								{/if}
								{#if workspace.validatedSelection}
									· saved model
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
	{/if}
</div>
