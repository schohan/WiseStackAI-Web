<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listProjects } from "../../lib/find/project-api";
	import { loadBenchmarksByProject } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		formatBenchmarkCount,
		getProjectResumeUrl,
		isArchivedProject,
		sortProjectsForList,
		type Project,
		type ProjectBenchmark,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		activeTeamId: string;
		/** Max projects to show in the strip. */
		limit?: number;
		/** Lighter layout for embedding in dashboard-style pages. */
		embedded?: boolean;
	}

	let { orgId, activeTeamId, limit = 3, embedded = false }: Props = $props();

	const sectionClass = $derived(
		embedded ? "" : "mt-8 pt-6 border-t border-slate-200 dark:border-gray-800",
	);

	let projects = $state<Project[]>([]);
	let benchmarksByProject = $state<Record<string, ProjectBenchmark[]>>({});
	let loading = $state(true);

	const recentlyUpdated = $derived(
		sortProjectsForList(
			projects.filter((w) => !isArchivedProject(w)),
			"recent",
		).slice(0, limit),
	);

	async function load() {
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
{:else if recentlyUpdated.length > 0}
	<section class={sectionClass} aria-label="Recently updated projects">
		<div class="flex flex-wrap items-center justify-between gap-2 mb-3">
			<h2 class="text-sm font-medium text-slate-900 dark:text-white">
				{embedded ? "Recent projects" : "Recently updated"}
			</h2>
			<a
				href={FIND_ROUTES.hub}
				class="text-xs font-medium text-primary hover:underline"
			>
				View all projects
			</a>
		</div>
		<ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each recentlyUpdated as project (project._id)}
				{@const evs = benchmarksByProject[project._id] ?? []}
				<li>
					<a
						href={getProjectResumeUrl(project, evs)}
						class="flex flex-col gap-1 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 px-3 py-3 hover:border-primary/40 hover:bg-primary/2 transition-colors"
					>
						<div class="flex items-center justify-between gap-2 min-w-0">
							<span class="text-sm font-medium text-slate-900 dark:text-white truncate min-w-0">
								{project.name}
							</span>
							<span class="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
								{formatBenchmarkCount(evs.length)}
							</span>
						</div>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
