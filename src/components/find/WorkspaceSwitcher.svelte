<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { getWorkspaceProgress, getWorkspaceResumeUrl, progressStageClass } from "../../lib/find";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
		activeWorkspaceId?: string;
		activeTeamId?: string;
	}

	let { orgId, activeWorkspaceId, activeTeamId }: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let loading = $state(true);

	async function load() {
		if (!activeTeamId) {
			workspaces = [];
			loading = false;
			return;
		}
		loading = true;
		try {
			workspaces = await listWorkspaces(orgId, activeTeamId);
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

<aside class="space-y-3" aria-label="Your workspaces">
	<div class="flex items-center justify-between gap-2">
		<h2 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
			Workspaces
		</h2>
		<a
			href={FIND_ROUTES.new}
			class="text-xs font-medium text-primary hover:underline shrink-0"
		>
			+ New
		</a>
	</div>

	{#if loading}
		<div class="space-y-2">
			{#each Array(4) as _}
				<div class="h-10 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			{/each}
		</div>
	{:else if workspaces.length === 0}
		<p class="text-xs text-slate-500 dark:text-slate-400 px-1">
			No workspaces yet. <a href={FIND_ROUTES.new} class="text-primary hover:underline">Start one</a>.
		</p>
	{:else}
		<ul class="space-y-1 max-h-[min(24rem,50vh)] overflow-y-auto -mx-1 px-1">
			{#each workspaces as workspace (workspace._id)}
				{@const progress = getWorkspaceProgress(workspace)}
				{@const isActive = workspace._id === activeWorkspaceId}
				<li>
					<a
						href={getWorkspaceResumeUrl(workspace)}
						class="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors
							{isActive
							? 'bg-primary/10 border border-primary/30 dark:bg-primary/15'
							: 'hover:bg-slate-50 dark:hover:bg-gray-800/60 border border-transparent'}"
						aria-current={isActive ? "page" : undefined}
					>
						<span class="text-sm font-medium text-slate-900 dark:text-white truncate min-w-0">
							{workspace.name}
						</span>
						<span class="badge text-[10px] shrink-0 {progressStageClass(progress.stage)}">
							{progress.label}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	<a
		href={FIND_ROUTES.hubWithFilter("all")}
		class="block text-xs text-slate-500 dark:text-slate-400 hover:text-primary pt-1"
	>
		View all workspaces →
	</a>
</aside>
