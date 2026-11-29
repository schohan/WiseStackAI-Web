<script lang="ts">
	import type { Snippet } from "svelte";
	import { FIND_ROUTES } from "../../lib/find";

	let { workspaceId, current, showBenchmarks, showQuickCompare, actions }: {
		workspaceId: string;
		current: "all" | "benchmarks" | "matches";
		showBenchmarks: boolean;
		showQuickCompare: boolean;
		actions?: Snippet;
	} = $props();

	const LOCKED_REASON = "You don't have access to this. Ask an org admin to turn it on for you.";

	// Journey order. A section the viewer cannot open stays visible, locked, with a reason.
	const sections = $derived([
		{ id: "all", label: "All work", href: FIND_ROUTES.workspace(workspaceId), locked: false },
		{ id: "matches", label: "Quick Compares", href: FIND_ROUTES.workspaceQuickCompare(workspaceId), locked: !showQuickCompare },
		{ id: "benchmarks", label: "Benchmarks", href: FIND_ROUTES.workspaceBenchmarks(workspaceId), locked: !showBenchmarks },
	]);
</script>

<div class="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 dark:border-gray-700">
	<nav class="flex flex-wrap gap-x-4" aria-label="Workspace work">
		{#each sections as section (section.id)}
			{#if section.locked}
				<span
					class="inline-flex min-h-11 cursor-not-allowed items-center gap-1 border-b-2 border-transparent px-1 text-sm font-medium text-slate-400 dark:text-slate-500"
					title={LOCKED_REASON}
				>
					<svg class="size-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
					</svg>
					{section.label}
					<span class="sr-only">(locked: {LOCKED_REASON})</span>
				</span>
			{:else}
				<a
					href={section.href}
					aria-current={current === section.id ? "page" : undefined}
					class="inline-flex min-h-11 items-center border-b-2 px-1 text-sm font-medium {current === section.id
						? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300'
						: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
				>{section.label}</a>
			{/if}
		{/each}
	</nav>
	{#if actions}
		<div class="ml-auto py-1">
			{@render actions()}
		</div>
	{/if}
</div>
