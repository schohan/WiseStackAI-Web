<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { loadEvaluationsByWorkspace } from "../../lib/find/evaluation-api";
	import {
		formatWorkspaceCardSummary,
		getWorkspaceProgress,
		getWorkspaceResumeUrl,
		progressStageClass,
		workspaceMatchesFilter,
		type ScenarioWorkspace,
		type WorkspaceEvaluation,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		activeTeamId: string;
		/** Max workspaces to show in the strip. */
		limit?: number;
		/** Lighter layout for embedding in dashboard-style pages. */
		embedded?: boolean;
	}

	let { orgId, activeTeamId, limit = 3, embedded = false }: Props = $props();

	const sectionClass = $derived(
		embedded ? "" : "mt-8 pt-6 border-t border-slate-200 dark:border-gray-800",
	);

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let evaluationsByWorkspace = $state<Record<string, WorkspaceEvaluation[]>>({});
	let loading = $state(true);

	const inProgress = $derived(
		workspaces
			.filter((w) =>
				workspaceMatchesFilter(w, "in_progress", evaluationsByWorkspace[w._id] ?? []),
			)
			.slice(0, limit),
	);

	async function load() {
		loading = true;
		try {
			const [ws, evals] = await Promise.all([
				listWorkspaces(orgId, activeTeamId),
				loadEvaluationsByWorkspace(orgId, activeTeamId),
			]);
			workspaces = ws;
			evaluationsByWorkspace = evals;
		} catch {
			workspaces = [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
	});
</script>

{#if loading}
	<div class={sectionClass}>
		<div class="h-4 w-40 bg-slate-100 dark:bg-gray-800 rounded animate-pulse mb-3"></div>
		<div class="grid gap-2 sm:grid-cols-3">
			{#each Array(limit) as _}
				<div class="h-16 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
			{/each}
		</div>
	</div>
{:else if inProgress.length > 0}
	<section class={sectionClass} aria-label="Resume an in-progress workspace">
		<div class="flex flex-wrap items-center justify-between gap-2 mb-3">
			<h2 class="text-sm font-medium text-slate-900 dark:text-white">
				{embedded ? "Resume in progress" : "Or resume where you left off"}
			</h2>
			<a
				href={FIND_ROUTES.hub}
				class="text-xs font-medium text-primary hover:underline"
			>
				View all workspaces
			</a>
		</div>
		<ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each inProgress as workspace (workspace._id)}
				{@const evs = evaluationsByWorkspace[workspace._id] ?? []}
				{@const progress = getWorkspaceProgress(workspace, evs)}
				<li>
					<a
						href={getWorkspaceResumeUrl(workspace, evs)}
						class="flex flex-col gap-1 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 px-3 py-3 hover:border-primary/40 hover:bg-primary/2 transition-colors"
					>
						<div class="flex items-center justify-between gap-2 min-w-0">
							<span class="text-sm font-medium text-slate-900 dark:text-white truncate min-w-0">
								{workspace.name}
							</span>
							<span class="badge text-[10px] shrink-0 {progressStageClass(progress.stage)}">
								{progress.label}
							</span>
						</div>
						<span class="text-xs text-slate-500 dark:text-slate-400 truncate">
							{formatWorkspaceCardSummary(workspace, evs)}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
