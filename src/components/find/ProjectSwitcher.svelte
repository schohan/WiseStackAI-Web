<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listProjects } from "../../lib/find/project-api";
	import { loadBenchmarksByProject } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		formatBenchmarkCount,
		formatProjectCardSummary,
		getProjectResumeUrl,
		type Project,
		type ProjectBenchmark,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		activeProjectId?: string;
		activeTeamId?: string;
		/** Display name for the current project (header trigger label). */
		activeProjectName?: string;
		/** `sidebar` fills the project column. `toolbar` is the compact header control. */
		variant?: "sidebar" | "toolbar";
	}

	let {
		orgId,
		activeProjectId,
		activeTeamId,
		activeProjectName,
		variant = "toolbar",
	}: Props = $props();

	let projects = $state<Project[]>([]);
	let benchmarksByProject = $state<Record<string, ProjectBenchmark[]>>({});
	let loading = $state(true);
	let open = $state(false);

	const activeProject = $derived(
		projects.find((w) => w._id === activeProjectId) ?? null,
	);

	const triggerLabel = $derived(
		activeProjectName ?? activeProject?.name ?? "Switch project",
	);

	async function load() {
		if (!activeTeamId) {
			projects = [];
			loading = false;
			return;
		}
		loading = true;
		try {
			const [ws, evals] = await Promise.all([
				listProjects(orgId, activeTeamId),
				loadBenchmarksByProject(orgId, activeTeamId),
			]);
			projects = ws;
			benchmarksByProject = evals;
		} catch {
			projects = [];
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
		const root = document.getElementById("project-switcher-menu");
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

<div id="project-switcher-menu" class="relative shrink-0">
	<button
		type="button"
		class={variant === "sidebar"
			? "inline-flex w-full max-w-none items-center justify-between gap-2 rounded-md px-1 py-1.5 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:text-white dark:hover:bg-gray-800"
			: "inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-gray-600 dark:bg-gray-800 dark:text-slate-200 dark:hover:bg-gray-700 max-w-[14rem] sm:max-w-[18rem]"}
		onclick={toggleOpen}
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-label="Switch project, {triggerLabel}"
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
			aria-label="Projects"
		>
			<div class="p-2 border-b border-slate-100 dark:border-gray-800 flex items-center justify-between gap-2">
				<span class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
					Projects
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
				{:else if projects.length === 0}
					<p class="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
						No projects yet.
						<a href={FIND_ROUTES.new} class="text-primary hover:underline" onclick={close}>Create one</a>
					</p>
				{:else}
					{#each projects as project (project._id)}
						{@const evs = benchmarksByProject[project._id] ?? []}
						{@const isActive = project._id === activeProjectId}
						<a
							href={getProjectResumeUrl(project, evs)}
							class="flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors
								{isActive
								? 'bg-primary/10 text-slate-900 dark:text-white'
								: 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-gray-800'}"
							role="option"
							aria-selected={isActive}
							onclick={close}
						>
							<div class="min-w-0 flex-1">
								<span class="font-medium truncate block">{project.name}</span>
								<span class="text-[10px] text-slate-500 dark:text-slate-400 truncate block">
									{formatProjectCardSummary(project, evs)}
								</span>
							</div>
							<span class="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
								{formatBenchmarkCount(evs.length)}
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
					View all projects →
				</a>
			</div>
		</div>
	{/if}
</div>
