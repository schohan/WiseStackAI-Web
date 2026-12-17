<script lang="ts">
	import {
		FIND_ROUTES,
		formatBenchmarkCount,
		isArchivedProject,
		projectHasDriftMonitoring,
		type Project,
		type ProjectBenchmark,
	} from "../../lib/find";

	interface Props {
		projects: Project[];
		/** Project whose page is open: highlighted. */
		activeProjectId?: string | null;
		benchmarksByProject?: Record<string, ProjectBenchmark[]>;
	}

	let { projects, activeProjectId = null, benchmarksByProject = {} }: Props = $props();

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

	/**
	 * "2 benchmarks · Drift · Updated 3h ago". With no benchmarks only the time shows: the list does not
	 * load Quick Compares, so "No benchmarks yet" would mislead on a project that has some.
	 */
	function listSummary(project: Project): string {
		const benchmarks = benchmarksByProject[project._id] ?? [];
		const parts = benchmarks.length > 0 ? [formatBenchmarkCount(benchmarks.length)] : [];
		if (projectHasDriftMonitoring(benchmarks)) parts.push("Drift");
		parts.push(`Updated ${timeAgo(project.updatedAt)}`);
		return parts.join(" · ");
	}
</script>

<ul class="-mx-1 divide-y divide-slate-100 dark:divide-gray-800">
	{#each projects as project (project._id)}
		{@const active = project._id === activeProjectId}
		<li class="group relative flex items-start gap-1 rounded-lg pl-2 pr-1 hover:bg-slate-50 dark:hover:bg-gray-800/60 {active ? 'bg-brand-50 dark:bg-brand-950/30' : ''}">
			<div class="min-w-0 flex-1 py-1.5">
				<!-- The name link covers the row; the settings link sits above it. -->
				<a
					href={FIND_ROUTES.project(project._id)}
					class="block truncate text-sm font-medium text-slate-900 after:absolute after:inset-0 after:content-[''] hover:text-brand-700 dark:text-white dark:hover:text-brand-300 {active ? 'text-brand-700 dark:text-brand-300' : ''}"
					aria-current={active ? "true" : undefined}
				>
					{project.name}
				</a>
				{#if project.description}
					<p class="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{project.description}</p>
				{/if}
				<p class="truncate text-xs text-slate-400 dark:text-slate-500">{listSummary(project)}</p>
			</div>
			{#if isArchivedProject(project)}
				<span class="mt-2 badge shrink-0 text-xs">Archived</span>
			{/if}
			<a
				href={FIND_ROUTES.projectSettings(project._id)}
				class="relative z-10 mt-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-opacity hover:bg-slate-100 hover:text-slate-700 focus-visible:opacity-100 dark:hover:bg-gray-800 dark:hover:text-slate-200 lg:opacity-0 lg:group-hover:opacity-100"
				aria-label="Settings for {project.name}"
			>
				<svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
					/>
				</svg>
			</a>
		</li>
	{/each}
</ul>
