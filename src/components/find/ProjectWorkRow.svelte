<script lang="ts" module>
	/** Columns on wide screens: item, outcome, stage, updated, menu. The head row uses the same. */
	export const WORK_ROW_COLUMNS = "lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(9rem,12rem)_5.5rem_2.25rem] lg:items-center lg:gap-x-4";
</script>

<script lang="ts">
	import type { Snippet } from "svelte";
	import { formatProjectRelativeTime } from "../../lib/find/project-home";
	import { TONE_BADGE, type Tone } from "../../lib/find/project-tab-views";

	/**
	 * One comparison or dataset test in a project's list: what it is, what it produced, how far it has
	 * come and what it waits for, and when it changed. The title opens the item; the menu holds the other actions.
	 */
	let {
		title,
		href,
		subtitle,
		status,
		outcome,
		outcomeDetail,
		stage,
		action,
		updatedAt,
		menuOpen = false,
		menu,
		extra,
	}: {
		title: string;
		href: string;
		/** One line under the title that tells similar items apart. */
		subtitle?: string;
		/** A badge for what the stage does not say, such as Archived. */
		status?: { label: string; class: string } | null;
		/** What the item produced: the chosen model, the results. */
		outcome?: string | null;
		outcomeDetail?: string | null;
		stage: { label: string; tone: Tone };
		/** What it waits for a person to do. */
		action?: { label: string; href: string } | null;
		updatedAt?: string;
		menuOpen?: boolean;
		menu?: Snippet;
		/** A line under the row: an error message or progress. */
		extra?: Snippet;
	} = $props();

	const updatedLabel = $derived(updatedAt ? formatProjectRelativeTime(updatedAt) : "");
</script>

{#snippet standing()}
	<span class="badge {TONE_BADGE[stage.tone]}">{stage.label}</span>
	{#if action}<a href={action.href} class="link">{action.label}<span class="sr-only">: {title}</span></a>{/if}
{/snippet}

<li class="relative px-4 py-3 sm:px-5 {menuOpen ? 'z-20' : ''}">
	<div class="flex items-start gap-3 {WORK_ROW_COLUMNS}">
		<div class="min-w-0 flex-1">
			<h3 class="text-sm font-semibold leading-snug">
				<a {href} class="line-clamp-2 break-words hover:text-primary hover:underline" {title}>{title}</a>
			</h3>
			{#if subtitle || status}
				<p class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
					{#if status}<span class="badge {status.class}">{status.label}</span>{/if}
					{#if subtitle}<span class="min-w-0 break-words">{subtitle}</span>{/if}
				</p>
			{/if}
			<!-- On narrow screens the other columns fold under the title. -->
			<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs lg:hidden">
				{@render standing()}
				{#if outcome}<span class="min-w-0 break-words text-ink-muted"><span class="font-medium text-ink">{outcome}</span>{#if outcomeDetail} · {outcomeDetail}{/if}</span>{/if}
				{#if updatedLabel}<time class="text-ink-subtle" datetime={updatedAt}>{updatedLabel}</time>{/if}
			</div>
		</div>
		<div class="hidden min-w-0 lg:block">
			{#if outcome}
				<p class="truncate text-sm font-medium text-ink" title={outcome}>{outcome}</p>
				{#if outcomeDetail}<p class="truncate text-xs text-ink-subtle" title={outcomeDetail}>{outcomeDetail}</p>{/if}
			{:else}
				<span class="text-xs text-ink-subtle">—</span>
			{/if}
		</div>
		<div class="hidden lg:block">
			<div class="flex flex-col items-start gap-1 text-xs">{@render standing()}</div>
		</div>
		<div class="hidden text-xs text-ink-subtle lg:block">
			{#if updatedLabel}<time datetime={updatedAt}>{updatedLabel}</time>{/if}
		</div>
		<div class="shrink-0 lg:justify-self-end">
			{#if menu}{@render menu()}{/if}
		</div>
	</div>
	{#if extra}<div class="mt-2">{@render extra()}</div>{/if}
</li>
