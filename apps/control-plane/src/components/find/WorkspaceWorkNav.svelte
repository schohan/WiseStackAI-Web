<script lang="ts">
	import type { Snippet } from "svelte";
	import { FIND_ROUTES } from "../../lib/find";

	let { workspaceId, current, showEvaluations, showMatcher, actions }: {
		workspaceId: string;
		current: "all" | "evaluations" | "matches";
		showEvaluations: boolean;
		showMatcher: boolean;
		actions?: Snippet;
	} = $props();

	const sections = $derived([
		{ id: "all", label: "All work", href: FIND_ROUTES.workspace(workspaceId), visible: true },
		{ id: "evaluations", label: "Evaluations", href: FIND_ROUTES.workspaceEvaluations(workspaceId), visible: showEvaluations },
		{ id: "matches", label: "Matches", href: FIND_ROUTES.workspaceModelMatcher(workspaceId), visible: showMatcher },
	].filter((section) => section.visible));
</script>

<div class="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 dark:border-gray-700">
	<nav class="flex flex-wrap gap-x-4" aria-label="Workspace work">
		{#each sections as section (section.id)}
			<a
				href={section.href}
				aria-current={current === section.id ? "page" : undefined}
				class="inline-flex min-h-11 items-center border-b-2 px-1 text-sm font-medium {current === section.id
					? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300'
					: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
			>{section.label}</a>
		{/each}
	</nav>
	{#if actions}
		<div class="ml-auto py-1">
			{@render actions()}
		</div>
	{/if}
</div>
