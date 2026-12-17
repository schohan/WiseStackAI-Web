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
	<!-- One line that scrolls sideways on narrow screens; the baseline is an inset shadow so scrolling cannot clip it. -->
	<nav class="flex min-w-0 gap-x-1 overflow-x-auto [scrollbar-width:none] shadow-[inset_0_-1px_0_var(--color-slate-200)] dark:shadow-[inset_0_-1px_0_var(--color-gray-700)]" aria-label="Project">
		{#each tabs as tab (tab.id)}
			{@const isCurrent = currentSection === tab.id}
			{#if tab.available || isCurrent}
				<a
					href={tab.href}
					aria-current={isCurrent ? (subTabs.length === 0 ? "page" : "true") : undefined}
					class="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 text-sm font-medium {tab.id === 'settings' ? 'ml-auto' : ''} {isCurrent
						? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300'
						: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
				>
					{tab.label}
					{#if tab.badge}<span class="rounded-full border border-slate-300 px-1.5 py-px text-[10px] font-medium leading-none text-slate-500 dark:border-gray-600 dark:text-slate-400">{tab.badge}</span>{/if}
				</a>
			{:else}
				<span
					class="inline-flex min-h-11 shrink-0 cursor-not-allowed items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2 {tab.id === 'settings' ? 'ml-auto' : ''} text-sm font-medium text-slate-400 dark:text-slate-500"
					title={tab.reason}
					aria-label="{tab.label}: not available. {tab.reason ?? ''}"
				>
					{tab.label}
				</span>
			{/if}
		{/each}
		{#if actions && subTabs.length === 0}
			<div class="ml-2 flex shrink-0 items-center pb-2">{@render actions()}</div>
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
