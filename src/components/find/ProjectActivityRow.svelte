<script lang="ts">
	import { formatProjectRelativeTime, type ProjectHomeActivity } from "../../lib/find/project-home";
	import { scenarioLabel } from "../../lib/find/scenario-label";

	/** `showScenario` names the scenario on lists that are not already grouped by it. */
	let { item, showScenario = false }: { item: ProjectHomeActivity; showScenario?: boolean } = $props();
	const updated = $derived(formatProjectRelativeTime(item.at));
	const rowHref = $derived(item.detailHref ?? item.href);
	const metaLine = $derived(
		[
			item.kindLabel,
			showScenario ? scenarioLabel(item.scenarioId) : null,
			updated,
			item.bestMatchName ? `Preferred: ${item.bestMatchName}` : null,
		]
			.filter(Boolean)
			.join(" · "),
	);
	/** A separate button only when the next step goes somewhere other than the row itself. */
	const separateAction = $derived(Boolean(item.actionLabel) && item.href !== rowHref);
</script>

<!-- The title link stretches over the whole row; the separate action sits above it. -->
<li class="relative flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800/60">
	<span
		class="flex size-8 shrink-0 items-center justify-center rounded-lg {item.kind === 'match'
			? 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
			: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'}"
		aria-hidden="true"
	>
		{#if item.kind === "match"}
			<svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" d="M7 4v16M7 4 4 7m3-3 3 3m7 13V4m0 16-3-3m3 3 3-3" />
			</svg>
		{:else}
			<svg class="size-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" d="M4 20h16M7 16V10m5 6V6m5 10v-4" />
			</svg>
		{/if}
	</span>
	<div class="min-w-0 flex-1">
		<a
			href={rowHref}
			class="line-clamp-1 wrap-anywhere text-sm font-semibold text-slate-900 after:absolute after:inset-0 after:content-[''] hover:text-primary dark:text-white"
			title={item.name}
		>
			<span class="sr-only">{item.kindLabel}: </span>{item.name}
		</a>
		<p class="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-400">
			<span class="badge {item.statusClass} mr-1.5 align-middle">{item.statusLabel}</span>
			<span class="align-middle">{metaLine}</span>
			{#if item.attentionLabel}<span class="ml-1.5 align-middle text-amber-700 dark:text-amber-300">{item.attentionLabel}</span>{/if}
		</p>
	</div>
	{#if separateAction}
		<a
			href={item.href}
			aria-label={`${item.actionLabel}: ${item.name}`}
			class="btn btn--secondary btn--sm relative z-10 shrink-0 whitespace-nowrap"
		>{item.actionLabel}</a>
	{:else}
		<svg class="size-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
		</svg>
	{/if}
</li>
