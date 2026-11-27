<script lang="ts">
	import { formatWorkspaceRelativeTime, type WorkspaceHomeActivity } from "../../lib/find/workspace-home";

	let { item }: { item: WorkspaceHomeActivity } = $props();
	const updated = $derived(formatWorkspaceRelativeTime(item.at));
</script>

<li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
	<div class="min-w-0 flex-1 basis-48">
		<a href={item.detailHref ?? item.href} class="line-clamp-1 wrap-anywhere text-sm font-semibold hover:text-primary hover:underline" title={item.name}>{item.name}</a>
		<p class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
			<span>{item.kindLabel}</span>
			<span class="badge {item.statusClass}">{item.statusLabel}</span>
			{#if updated}<time datetime={item.at}>Updated {updated}</time>{/if}
			{#if item.attentionLabel}<span class="text-amber-700 dark:text-amber-300">{item.attentionLabel}</span>{/if}
			{#if item.bestMatchName}<span class="wrap-anywhere">Saved preference · {item.bestMatchName}</span>{/if}
		</p>
	</div>
	{#if item.actionLabel}
		<a href={item.href} aria-label={`${item.actionLabel}: ${item.name}`} class="btn btn--ghost btn--sm text-sm">{item.actionLabel}</a>
	{/if}
</li>
