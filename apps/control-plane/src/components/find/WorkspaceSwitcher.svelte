<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { loadEvaluationsByWorkspace } from "../../lib/features/evaluations/ui/evaluation-api";
	import {
		formatEvaluationCount,
		formatWorkspaceCardSummary,
		getWorkspaceResumeUrl,
		type ScenarioWorkspace,
		type WorkspaceEvaluation,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		activeWorkspaceId?: string;
		activeTeamId?: string;
		/** Display name for the current workspace (header trigger label). */
		activeWorkspaceName?: string;
		/** `sidebar` fills the workspace column. `toolbar` is the compact header control. */
		variant?: "sidebar" | "toolbar";
	}

	let {
		orgId,
		activeWorkspaceId,
		activeTeamId,
		activeWorkspaceName,
		variant = "toolbar",
	}: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let evaluationsByWorkspace = $state<Record<string, WorkspaceEvaluation[]>>({});
	let loading = $state(true);
	let open = $state(false);

	const activeWorkspace = $derived(
		workspaces.find((w) => w._id === activeWorkspaceId) ?? null,
	);

	const triggerLabel = $derived(
		activeWorkspaceName ?? activeWorkspace?.name ?? "Switch workspace",
	);

	async function load() {
		if (!activeTeamId) {
			workspaces = [];
			loading = false;
			return;
		}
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

	function toggleOpen() {
		open = !open;
	}

	function close() {
		open = false;
	}

	function handleDocumentClick(event: MouseEvent) {
		const target = event.target;
		if (!(target instanceof Node)) return;
		const root = document.getElementById("workspace-switcher-menu");
		if (root && !root.contains(target)) close();
	}

	$effect(() => {
		load();
	});

	$effect(() => {
		if (!open) return;
		document.addEventListener("click", handleDocumentClick);
		return () => document.removeEventListener("click", handleDocumentClick);
	});
</script>

<div id="workspace-switcher-menu" class="relative shrink-0">
	<button
		type="button"
		class={variant === "sidebar"
			? "inline-flex w-full max-w-none items-center justify-between gap-2 rounded-md px-1 py-1.5 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:text-white dark:hover:bg-gray-800"
			: "inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-gray-600 dark:bg-gray-800 dark:text-slate-200 dark:hover:bg-gray-700 max-w-[14rem] sm:max-w-[18rem]"}
		onclick={toggleOpen}
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-label="Switch workspace, {triggerLabel}"
		title={triggerLabel}
	>
		<span class={variant === "sidebar" ? "min-w-0 line-clamp-2" : "truncate min-w-0"}>{triggerLabel}</span>
		<svg
			class="w-4 h-4 shrink-0 text-slate-400 transition-transform {open ? 'rotate-180' : ''}"
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>

	{#if open}
		<div
			class="absolute top-full z-50 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900 {variant ===
			'sidebar'
				? 'left-0 w-72'
				: 'right-0 w-[min(20rem,calc(100vw-2rem))]'}"
			role="listbox"
			aria-label="Workspaces"
		>
			<div class="p-2 border-b border-slate-100 dark:border-gray-800 flex items-center justify-between gap-2">
				<span class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
					Workspaces
				</span>
				<a
					href={FIND_ROUTES.new}
					class="text-xs font-medium text-primary hover:underline px-1"
					onclick={close}
				>
					+ New
				</a>
			</div>

			<div class="max-h-64 overflow-y-auto py-1">
				{#if loading}
					{#each Array(3) as _}
						<div class="mx-2 my-1 h-9 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
					{/each}
				{:else if workspaces.length === 0}
					<p class="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
						No workspaces yet.
						<a href={FIND_ROUTES.new} class="text-primary hover:underline" onclick={close}>Create one</a>
					</p>
				{:else}
					{#each workspaces as workspace (workspace._id)}
						{@const evs = evaluationsByWorkspace[workspace._id] ?? []}
						{@const isActive = workspace._id === activeWorkspaceId}
						<a
							href={getWorkspaceResumeUrl(workspace, evs)}
							class="flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors
								{isActive
								? 'bg-primary/10 text-slate-900 dark:text-white'
								: 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-800'}"
							role="option"
							aria-selected={isActive}
							onclick={close}
						>
							<div class="min-w-0 flex-1">
								<span class="font-medium truncate block">{workspace.name}</span>
								<span class="text-[10px] text-slate-500 dark:text-slate-400 truncate block">
									{formatWorkspaceCardSummary(workspace, evs)}
								</span>
							</div>
							<span class="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
								{formatEvaluationCount(evs.length)}
							</span>
						</a>
					{/each}
				{/if}
			</div>

			<div class="border-t border-slate-100 dark:border-gray-800 p-2">
				<a
					href={FIND_ROUTES.hubWithFilter("all")}
					class="block rounded-md px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-gray-800"
					onclick={close}
				>
					View all workspaces →
				</a>
			</div>
		</div>
	{/if}
</div>
