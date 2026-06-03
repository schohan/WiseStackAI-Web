<script lang="ts">
	import WorkspaceStatusRail from "./WorkspaceStatusRail.svelte";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		formatWorkspaceCardSummary,
		getWorkspaceProgress,
		getWorkspaceResumeUrl,
		progressStageClass,
		type ScenarioWorkspace,
	} from "../../lib/find";
	import { requirementChipsFrom } from "../../lib/find/workspace-requirements";

	interface Props {
		orgId: string;
		workspaceId: string;
	}

	let { orgId, workspaceId }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const progress = $derived(workspace ? getWorkspaceProgress(workspace) : null);
	const chips = $derived(workspace ? requirementChipsFrom(workspace.requirements) : []);
	const resumeUrl = $derived(workspace ? getWorkspaceResumeUrl(workspace) : "#");

	async function load() {
		loading = true;
		error = null;
		try {
			const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
			workspace = ws;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void workspaceId;
		void load();
	});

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

	function continueLabel(stage: string | undefined): string {
		switch (stage) {
			case "discovering":
				return "Select models";
			case "models_selected":
				return "Run evaluation";
			case "evaluated":
				return "View results";
			case "saved":
			case "monitoring":
				return "View saved model";
			default:
				return "Continue";
		}
	}
</script>

<div class="card overflow-hidden">
	{#if loading}
		<div class="space-y-3 p-5">
			<div class="h-6 w-1/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-4 w-2/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-16 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
		</div>
	{:else if error}
		<div class="p-5">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
		</div>
	{:else if workspace && progress}
		<a
			href={resumeUrl}
			class="group block p-5 transition-colors hover:bg-slate-50 dark:hover:bg-gray-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset"
		>
			<div class="flex items-start justify-between gap-4">
				<div class="min-w-0 flex-1">
					<h2
						class="text-lg font-semibold text-slate-900 dark:text-white transition-colors group-hover:text-brand-700 dark:group-hover:text-brand-300"
					>
						{workspace.name}
					</h2>
					{#if workspace.description}
						<p class="text-sm text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-3">
							{workspace.description}
						</p>
					{/if}
					<div class="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2.5">
						<span class="badge text-xs {progressStageClass(progress.stage)}">
							{progress.label}
						</span>
						<span class="text-xs text-slate-500 dark:text-slate-400">
							{formatWorkspaceCardSummary(workspace)}
						</span>
						<span class="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
							· Updated {timeAgo(workspace.updatedAt)}
						</span>
					</div>
					{#if chips.length > 0}
						<div class="flex flex-wrap items-center gap-2 mt-3">
							{#each chips as chip (chip.key)}
								<span
									class="badge text-xs {chip.className ??
										'bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300'}"
								>
									{chip.label}
								</span>
							{/each}
						</div>
					{/if}
				</div>
				<span
					class="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand-600 dark:text-brand-400 mt-0.5 transition-all group-hover:gap-1.5"
					aria-hidden="true"
				>
					{continueLabel(progress.stage)}
					<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
					</svg>
				</span>
			</div>
		</a>
	{/if}
</div>
