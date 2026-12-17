<script lang="ts">
	import type { Snippet } from "svelte";
	import { buildProjectTabs, projectSubTabs, sectionOfPage } from "../../lib/find/project-tabs";
	import { loadProjectTabCounts } from "../../lib/find/project-tab-counts";
	import type { ProjectTabCounts } from "../../lib/find/project-tab-views";
	import type { ProjectDetailTab, ProjectSection } from "../../lib/find/routes";

	interface Props {
		/** Loads the counts beside the tabs when given. */
		orgId?: string;
		projectId: string;
		current: ProjectDetailTab;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		/** Fresher counts the page already holds; they win over the loaded ones. */
		counts?: ProjectTabCounts;
		/** Page actions, shown at the end of the tab row (or the sub-tab row when there is one). */
		actions?: Snippet;
	}

	let { orgId, projectId, current, showQuickCompare, showBenchmarks, counts, actions }: Props = $props();

	const tabs = $derived(buildProjectTabs(projectId, { quickCompare: showQuickCompare, benchmarks: showBenchmarks }));
	const currentSection = $derived(sectionOfPage(current));
	const subTabs = $derived(projectSubTabs(projectId, current));

	let loaded = $state<ProjectTabCounts>({});
	$effect(() => {
		if (!orgId) return;
		let cancelled = false;
		void loadProjectTabCounts(orgId, projectId, { quickCompare: showQuickCompare, benchmarks: showBenchmarks })
			.then((next) => { if (!cancelled) loaded = next; })
			.catch(() => { /* Tabs work without counts. */ });
		return () => { cancelled = true; };
	});
	const shown = $derived({ ...loaded, ...counts });

	/** The count beside a tab, and whether it marks things that need a look. */
	function countFor(section: ProjectSection): { value: number; alert: boolean } | null {
		if (section === "comparisons" && shown.comparisons) return { value: shown.comparisons, alert: false };
		if (section === "watches" && shown.watchAlerts) return { value: shown.watchAlerts, alert: true };
		if (section === "watches" && shown.watches) return { value: shown.watches, alert: false };
		if (section === "benchmarks" && shown.benchmarks) return { value: shown.benchmarks, alert: true };
		return null;
	}

	const countLabel = (section: ProjectSection, alert: boolean) =>
		section === "comparisons" ? "comparisons" : section === "watches" ? (alert ? "need a look" : "on") : "need attention";
</script>

<div class="mb-5">
	<nav class="tab-list min-w-0" aria-label="Project">
		{#each tabs as tab (tab.id)}
			{@const isCurrent = currentSection === tab.id}
			{@const count = countFor(tab.id)}
			{#if tab.available || isCurrent}
				<a
					href={tab.href}
					aria-current={isCurrent ? (subTabs.length === 0 ? "page" : "true") : undefined}
					class="tab px-2 {tab.id === 'settings' ? 'ml-auto' : ''}"
				>
					{tab.label}
					{#if count}
						<span class="tab-count {count.alert ? 'tab-count--alert' : ''}" aria-label="{count.value} {countLabel(tab.id, count.alert)}">{count.value}</span>
					{/if}
					{#if tab.badge}<span class="rounded-full border border-slate-300 px-1.5 py-px text-[10px] font-medium leading-none text-slate-500 dark:border-gray-600 dark:text-slate-400">{tab.badge}</span>{/if}
				</a>
			{:else}
				<span
					class="tab cursor-not-allowed px-2 text-slate-400 hover:text-slate-400 dark:text-slate-500 dark:hover:text-slate-500 {tab.id === 'settings' ? 'ml-auto' : ''}"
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
			<nav class="segmented" aria-label="{tabs.find((tab) => tab.id === currentSection)?.label ?? 'Section'} pages">
				{#each subTabs as sub (sub.id)}
					<a href={sub.href} aria-current={current === sub.id ? "page" : undefined} class="segmented-item no-underline">{sub.label}</a>
				{/each}
			</nav>
			{#if actions}{@render actions()}{/if}
		</div>
	{/if}
</div>
