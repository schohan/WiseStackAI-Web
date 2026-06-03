<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { progressStageClass } from "../../lib/find";
	import type { WorkspaceProgressStage } from "../../lib/find";

	export interface RecentWorkspaceItem {
		id: string;
		name: string;
		updatedAt: string;
		stage: WorkspaceProgressStage;
		stageLabel: string;
		summary?: string;
	}

	interface Props {
		workspaces: RecentWorkspaceItem[];
		loading?: boolean;
	}

	let { workspaces, loading = false }: Props = $props();

	function timeAgo(iso: string): string {
		const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
		if (seconds < 60) return "just now";
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		const days = Math.floor(hours / 24);
		return `${days}d ago`;
	}

	function resumeUrl(item: RecentWorkspaceItem): string {
		if (item.stage === "saved" || item.stage === "monitoring") {
			return FIND_ROUTES.saved(item.id);
		}
		if (item.stage === "evaluated") {
			return FIND_ROUTES.workspace(item.id);
		}
		if (item.stage === "models_selected") {
			return FIND_ROUTES.evaluate(item.id);
		}
		return FIND_ROUTES.candidates(item.id);
	}
</script>

{#if loading}
	<section aria-label="Recently updated workspaces">
		<div class="h-4 w-48 bg-slate-100 dark:bg-gray-800 rounded animate-pulse mb-3"></div>
		<div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each Array(3) as _}
				<div class="h-16 bg-slate-100 dark:bg-gray-800 rounded-lg animate-pulse"></div>
			{/each}
		</div>
	</section>
{:else if workspaces.length > 0}
	<section aria-label="Recently updated workspaces">
		<div class="flex flex-wrap items-center justify-between gap-2 mb-3">
			<h2 class="text-sm font-medium text-slate-900 dark:text-white">
				Recently updated workspaces
			</h2>
			<a
				href={FIND_ROUTES.hubWithFilter("all")}
				class="text-xs font-medium text-brand-600 hover:text-brand-500"
			>
				View all
			</a>
		</div>
		<ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each workspaces as workspace (workspace.id)}
				<li>
					<a
						href={resumeUrl(workspace)}
						class="flex flex-col gap-1 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 px-3 py-3 hover:border-brand-500/40 hover:bg-brand-50/30 dark:hover:bg-brand-950/20 transition-colors"
					>
						<div class="flex items-center justify-between gap-2 min-w-0">
							<span class="text-sm font-medium text-slate-900 dark:text-white truncate">
								{workspace.name}
							</span>
							<span class="badge text-[10px] shrink-0 {progressStageClass(workspace.stage)}">
								{workspace.stageLabel}
							</span>
						</div>
						<span class="text-xs text-slate-500 dark:text-slate-400 truncate">
							{#if workspace.summary}{workspace.summary} · {/if}<span class="tabular-nums"
								>Updated {timeAgo(workspace.updatedAt)}</span
							>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
