<script lang="ts">
	import { FIND_ROUTES, type Project } from "../../lib/find";
	import type { ProjectCardTone, ProjectCardView } from "../../lib/find/project-card";
	import { formatProjectRelativeTime } from "../../lib/find/project-home";
	import { TONE_BADGE } from "../../lib/find/project-tab-views";

	/**
	 * One project on the Projects page: its state, the one thing it needs next (linked to the tab
	 * where it is done), what it holds, and who owns it. The name link covers the card.
	 */
	let { project, view }: { project: Project; view: ProjectCardView } = $props();

	const STATUS: Record<ProjectCardTone, string> = {
		neutral: "badge--neutral",
		info: "badge--info",
		warning: "badge--warning",
		success: "badge--success",
	};

	const updated = $derived(formatProjectRelativeTime(view.lastActivityAt));
	const description = $derived(project.description?.trim() ?? "");
</script>

<article class="card group relative flex flex-col p-5 transition-colors hover:border-brand-300 dark:hover:border-brand-700">
	<header class="flex items-start justify-between gap-3">
		<h3 class="min-w-0 text-base font-semibold leading-snug text-ink">
			<a
				href={FIND_ROUTES.project(project._id)}
				class="line-clamp-2 wrap-anywhere after:absolute after:inset-0 after:rounded-card after:content-[''] group-hover:text-brand-700 dark:group-hover:text-brand-300"
			>
				{project.name}
			</a>
		</h3>
		<span class="badge {STATUS[view.status.tone]} shrink-0">{view.status.label}</span>
	</header>
	{#if description}
		<p class="mt-1 line-clamp-2 text-sm text-ink-muted">{description}</p>
	{/if}

	{#if view.next}
		<a href={view.next.href} class="badge {TONE_BADGE[view.next.tone]} relative z-10 mt-3 self-start no-underline hover:underline">
			{view.next.label} <span aria-hidden="true">→</span>
		</a>
	{/if}

	{#if view.facts.length > 0}
		<p class="mt-3 text-sm text-ink-muted">{view.facts.join(" · ")}</p>
	{/if}
	{#if view.approvedModel}
		<p class="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-ink-muted">
			<svg class="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
				<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
			</svg>
			<span class="min-w-0 truncate">Approved: <span class="font-medium text-ink">{view.approvedModel}</span></span>
		</p>
	{/if}

	<!-- Pushes the footer to the bottom so cards in a row line up. -->
	<div class="flex-1"></div>
	<footer class="mt-4 flex items-center gap-2 border-t border-line pt-3 text-xs text-ink-subtle">
		{#if view.ownerLabel}
			<span class="min-w-0 truncate"><span class="sr-only">Owner: </span>{view.ownerLabel}</span>
		{/if}
		{#if updated}
			<span class="shrink-0">· {updated}</span>
		{/if}
		<a
			href={FIND_ROUTES.projectSettings(project._id)}
			class="relative z-10 ml-auto shrink-0 rounded px-1.5 py-0.5 font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
			aria-label="Settings for {project.name}"
		>
			Settings
		</a>
	</footer>
</article>
