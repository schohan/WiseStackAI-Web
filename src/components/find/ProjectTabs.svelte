<script lang="ts">
	import type { Snippet } from "svelte";
	import { buildProjectTabs, projectSubTabs, sectionOfPage } from "../../lib/find/project-tabs";
	import type { ProjectDetailTab } from "../../lib/find/routes";

	interface Props {
		projectId: string;
		current: ProjectDetailTab;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		/** Page actions, shown at the end of the tab row (or the sub-tab row when there is one). */
		actions?: Snippet;
	}

	let { projectId, current, showQuickCompare, showBenchmarks, actions }: Props = $props();

	const tabs = $derived(buildProjectTabs(projectId, { quickCompare: showQuickCompare, benchmarks: showBenchmarks }));
	const currentSection = $derived(sectionOfPage(current));
	const subTabs = $derived(projectSubTabs(projectId, current));
</script>

<div class="mb-5">
	<nav class="flex min-w-0 flex-wrap gap-x-1 border-b border-slate-200 dark:border-gray-700" aria-label="Project">
		{#each tabs as tab (tab.id)}
			{@const isCurrent = currentSection === tab.id}
			{#if tab.available || isCurrent}
				<a
					href={tab.href}
					aria-current={isCurrent ? (subTabs.length === 0 ? "page" : "true") : undefined}
					class="-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-2 text-sm font-medium {isCurrent
						? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300'
						: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
				>
					{tab.label}
					{#if tab.badge}<span class="badge badge--neutral text-[10px]">{tab.badge}</span>{/if}
				</a>
			{:else}
				<span
					class="-mb-px inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 border-b-2 border-transparent px-2 text-sm font-medium text-slate-400 dark:text-slate-500"
					title={tab.reason}
					aria-label="{tab.label}: not available. {tab.reason ?? ''}"
				>
					{tab.label}
				</span>
			{/if}
		{/each}
		{#if actions && subTabs.length === 0}
			<div class="ml-auto flex items-center pb-2">{@render actions()}</div>
		{/if}
	</nav>
	{#if subTabs.length > 0}
		<div class="mt-3 flex flex-wrap items-center justify-between gap-3">
			<nav class="flex flex-wrap gap-1" aria-label="{tabs.find((tab) => tab.id === currentSection)?.label ?? 'Section'} pages">
				{#each subTabs as sub (sub.id)}
					<a
						href={sub.href}
						aria-current={current === sub.id ? "page" : undefined}
						class="inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium {current === sub.id
							? 'bg-slate-100 text-slate-900 dark:bg-gray-800 dark:text-white'
							: 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-gray-800/60 dark:hover:text-white'}"
					>
						{sub.label}
					</a>
				{/each}
			</nav>
			{#if actions}{@render actions()}{/if}
		</div>
	{/if}
</div>
