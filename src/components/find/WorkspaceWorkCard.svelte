<script lang="ts">
	import type { Snippet } from "svelte";
	import { formatWorkspaceRelativeTime } from "../../lib/find/workspace-home";

	let {
		title, href, actionLabel, statusLabel, statusClass, updatedAt, metadata,
		menuOpen = false, menu, children, runs,
	}: {
		title: string;
		href: string;
		actionLabel: string;
		statusLabel: string;
		statusClass: string;
		updatedAt?: string;
		metadata: string[];
		menuOpen?: boolean;
		menu?: Snippet;
		children?: Snippet;
		runs?: Snippet;
	} = $props();

	const updatedLabel = $derived(updatedAt ? formatWorkspaceRelativeTime(updatedAt) : "");
</script>

<article class="relative rounded-xl border border-slate-200 bg-white dark:border-gray-700 dark:bg-gray-900 {menuOpen ? 'z-20' : ''}">
	<header class="flex items-start gap-3 px-4 pt-4 sm:px-5">
		<div class="min-w-0 flex-1">
			<h3 class="text-base font-semibold leading-snug">
				<a {href} class="line-clamp-2 break-words hover:text-primary hover:underline" title={title}>{title}</a>
			</h3>
			<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
				<span class="badge {statusClass}">{statusLabel}</span>
				{#if updatedLabel}<time datetime={updatedAt}>Updated {updatedLabel}</time>{/if}
			</div>
		</div>
		{#if menu}{@render menu()}{/if}
	</header>
	{#if children}<div class="space-y-2 px-4 pt-3 sm:px-5">{@render children()}</div>{/if}
	<footer class="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-200 px-4 py-3 dark:border-gray-700 sm:px-5">
		<ul class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300" aria-label="Item details">
			{#each metadata as fact, index}
				<li class="min-w-0 break-words">
					{#if index > 0}<span class="mr-1.5" aria-hidden="true">·</span>{/if}{fact}
				</li>
			{/each}
		</ul>
		<a {href} class="btn btn--secondary text-xs" aria-label={`${actionLabel}: ${title}`}>{actionLabel}</a>
	</footer>
	{#if runs}{@render runs()}{/if}
</article>
