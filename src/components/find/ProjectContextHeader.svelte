<script lang="ts">
	import {
		summarizeProjectBenchmarks,
		type Project,
		type ProjectBenchmark,
	} from "../../lib/find";

	interface Props {
		project: Project;
		benchmarks?: ProjectBenchmark[];
		scenarioTitle?: string;
		subtitle?: string;
		/** When true, omit large title — shell breadcrumb carries project name. */
		compact?: boolean;
	}

	let {
		project,
		benchmarks = [],
		scenarioTitle,
		subtitle,
		compact = false,
	}: Props = $props();

	const displayName = $derived(scenarioTitle ?? project.name);
	const stats = $derived(summarizeProjectBenchmarks(benchmarks));
</script>

<header class="{compact ? 'mb-4' : 'mb-6'}">
	<div
		class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 {compact
			? 'px-4 py-3'
			: 'p-5'}"
	>
	<div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
		<div class="min-w-0">
			{#if !compact}
				<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
					Project
				</p>
				<h2 class="text-xl font-semibold text-slate-900 dark:text-white">{displayName}</h2>
			{:else}
				<p class="text-sm font-medium text-slate-900 dark:text-white">{displayName}</p>
			{/if}
			{#if subtitle}
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">{subtitle}</p>
			{:else if project.description}
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
					{project.description}
				</p>
			{/if}
			{#if benchmarks.length > 0}
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
					{benchmarks.length} benchmark{benchmarks.length === 1 ? "" : "s"} in this project
				</p>
			{/if}
		</div>

		{#if benchmarks.length > 0}
			<div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:justify-end">
				<div class="rounded-lg bg-slate-50 dark:bg-gray-950/40 px-3 py-2">
					<p class="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">Active</p>
					<p class="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
						{stats.drafts + stats.running}
					</p>
				</div>
				<div class="rounded-lg bg-slate-50 dark:bg-gray-950/40 px-3 py-2">
					<p class="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">Results</p>
					<p class="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
						{stats.completed}
					</p>
				</div>
				<div class="rounded-lg bg-slate-50 dark:bg-gray-950/40 px-3 py-2">
					<p class="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">Saved</p>
					<p class="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
						{stats.approvedModels}
					</p>
				</div>
				<div class="rounded-lg bg-slate-50 dark:bg-gray-950/40 px-3 py-2">
					<p class="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">Drift</p>
					<p class="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
						{stats.monitored}
					</p>
				</div>
			</div>
		{/if}
	</div>
	</div>
</header>
