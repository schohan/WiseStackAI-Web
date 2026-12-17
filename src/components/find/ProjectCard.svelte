<script lang="ts">
	import { FIND_ROUTES, type Project } from "../../lib/find";
	import type { ProjectCardTone, ProjectCardView } from "../../lib/find/project-card";
	import { formatProjectRelativeTime } from "../../lib/find/project-home";

	let { project, view }: { project: Project; view: ProjectCardView } = $props();

	const toneClass: Record<ProjectCardTone, string> = {
		neutral: "badge--neutral",
		info: "badge--info",
		warning: "badge--warning",
		success: "badge--success",
	};

	function initials(text: string): string {
		const words = text.trim().split(/[\s@._-]+/).filter(Boolean);
		return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "?";
	}

	const updated = $derived(formatProjectRelativeTime(view.lastActivityAt));
	const done = $derived(view.progress.nextLabel === null);
</script>

<!-- The name link covers the card; the next-step and settings links sit above it. -->
<article
	class="group relative flex flex-col rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-brand-700"
>
	<header class="flex items-start gap-3">
		<span
			class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-sm font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
			aria-hidden="true"
		>
			{initials(project.name)}
		</span>
		<div class="min-w-0 flex-1">
			<h3 class="text-base font-semibold leading-snug text-slate-900 dark:text-white">
				<a
					href={FIND_ROUTES.project(project._id)}
					class="line-clamp-1 wrap-anywhere after:absolute after:inset-0 after:rounded-xl after:content-[''] group-hover:text-brand-700 dark:group-hover:text-brand-300"
				>
					{project.name}
				</a>
			</h3>
			<p class="mt-0.5 line-clamp-2 min-h-10 text-sm text-slate-600 dark:text-slate-400">
				{project.description?.trim() || "No description yet."}
			</p>
		</div>
		<span class="badge {toneClass[view.status.tone]} shrink-0">{view.status.label}</span>
	</header>

	<div class="mt-5">
		<div class="flex items-baseline justify-between gap-3 text-sm">
			{#if done}
				<span class="font-medium text-slate-900 dark:text-white">All steps done</span>
			{:else if view.progress.nextHref}
				<a
					href={view.progress.nextHref}
					class="relative z-10 min-w-0 truncate text-slate-700 hover:text-brand-700 hover:underline dark:text-slate-300 dark:hover:text-brand-300"
				>
					<span class="text-slate-500 dark:text-slate-400">Next:</span> {view.progress.nextLabel}
				</a>
			{:else}
				<span class="min-w-0 truncate text-slate-700 dark:text-slate-300">
					<span class="text-slate-500 dark:text-slate-400">Next:</span> {view.progress.nextLabel}
				</span>
			{/if}
			<span class="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
				{view.progress.completed} of {view.progress.total}
			</span>
		</div>
		<div
			class="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800"
			role="progressbar"
			aria-label="Workflow progress"
			aria-valuemin={0}
			aria-valuemax={view.progress.total}
			aria-valuenow={view.progress.completed}
		>
			<div
				class="h-full rounded-full {done ? 'bg-emerald-500' : 'bg-brand-600 dark:bg-brand-500'}"
				style="width: {view.progress.percent}%"
			></div>
		</div>
	</div>

	<dl class="mt-5 grid grid-cols-2 gap-3 text-sm">
		<div class="rounded-lg bg-slate-50 px-3 py-2 dark:bg-gray-800/60">
			<dt class="text-xs text-slate-500 dark:text-slate-400">Quick Compares</dt>
			<dd class="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">{view.quickCompareCount}</dd>
		</div>
		<div class="rounded-lg bg-slate-50 px-3 py-2 dark:bg-gray-800/60">
			<dt class="text-xs text-slate-500 dark:text-slate-400">Benchmarks</dt>
			<dd class="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">{view.benchmarkCount}</dd>
		</div>
	</dl>

	{#if view.approvedModel || view.runningCount > 0}
		<ul class="mt-3 space-y-1 text-sm">
			{#if view.approvedModel}
				<li class="flex items-center gap-2 text-slate-700 dark:text-slate-300">
					<svg class="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
					</svg>
					<span class="min-w-0 truncate">
						Approved: <span class="font-medium text-slate-900 dark:text-white">{view.approvedModel}</span>{view.driftWatchOn ? " · drift watch on" : ""}
					</span>
				</li>
			{/if}
			{#if view.runningCount > 0}
				<li class="flex items-center gap-2 text-slate-700 dark:text-slate-300">
					<span class="relative flex size-2 shrink-0 items-center justify-center" aria-hidden="true">
						<span class="absolute size-2 animate-ping rounded-full bg-brand-400 opacity-60 motion-reduce:animate-none"></span>
						<span class="size-2 rounded-full bg-brand-500"></span>
					</span>
					{view.runningCount} running now
				</li>
			{/if}
		</ul>
	{/if}

	<!-- Pushes the footer to the bottom so cards in a row line up. -->
	<div class="flex-1"></div>
	<footer class="mt-5 flex items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-gray-800 dark:text-slate-400">
		{#if view.ownerLabel}
			<span
				class="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600 dark:bg-gray-800 dark:text-slate-300"
				aria-hidden="true"
			>
				{initials(view.ownerLabel)}
			</span>
			<span class="min-w-0 truncate"><span class="sr-only">Owner: </span>{view.ownerLabel}</span>
		{/if}
		{#if updated}
			<span class="ml-auto shrink-0">Updated {updated}</span>
		{/if}
		<a
			href={FIND_ROUTES.projectSettings(project._id)}
			class="relative z-10 -my-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-gray-800 dark:hover:text-slate-200 {updated ? '' : 'ml-auto'}"
			aria-label="Settings for {project.name}"
		>
			<svg class="size-4" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24" aria-hidden="true">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10.3 4.3c.4-1.7 3-1.7 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 0 0 1 2.5c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 0 0-2.6 1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.5-1c-1.6.9-3.4-.9-2.5-2.4a1.7 1.7 0 0 0-1-2.6c-1.7-.4-1.7-3 0-3.4a1.7 1.7 0 0 0 1-2.5c-.9-1.6.9-3.3 2.5-2.4a1.7 1.7 0 0 0 2.5-1.1z" />
				<path stroke-linecap="round" stroke-linejoin="round" d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
			</svg>
		</a>
	</footer>
</article>
