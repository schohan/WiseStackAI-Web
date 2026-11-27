<script lang="ts">
	import type { Snippet } from "svelte";
	import { formatWorkspaceRelativeTime } from "../../lib/find/workspace-home";

	let {
		title, href, actionHref = href, actionLabel, statusLabel, statusClass, updatedAt, metadata,
		menuOpen = false, menu, children, runs,
	}: {
		title: string;
		href: string;
		actionHref?: string;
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

<article class="card relative {menuOpen ? 'z-20' : ''}">
	<header class="card-body flex items-start gap-3 pb-0">
		<div class="min-w-0 flex-1">
			<h3 class="text-base font-semibold leading-snug">
				<a {href} class="line-clamp-2 break-words hover:text-primary hover:underline" title={title}>{title}</a>
			</h3>
			<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 card-meta">
				<span class="badge {statusClass}">{statusLabel}</span>
				{#if updatedLabel}<time datetime={updatedAt}>Updated {updatedLabel}</time>{/if}
			</div>
		</div>
		{#if menu}{@render menu()}{/if}
	</header>
	{#if children}<div class="card-body space-y-2 pt-3 pb-0">{@render children()}</div>{/if}
	<footer class="card-footer mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 max-sm:grid-cols-1 max-sm:justify-items-start">
		<ul class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 card-meta" aria-label="Item details">
			{#each metadata as fact, index}
				<li class="min-w-0 break-words">
					{#if index > 0}<span class="mr-1.5" aria-hidden="true">·</span>{/if}{fact}
				</li>
			{/each}
		</ul>
		<a href={actionHref} class="btn btn--secondary btn--sm" aria-label={`${actionLabel}: ${title}`}>{actionLabel}</a>
	</footer>
	{#if runs}{@render runs()}{/if}
</article>
