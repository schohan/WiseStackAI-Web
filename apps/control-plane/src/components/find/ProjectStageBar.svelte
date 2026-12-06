<script lang="ts">
	import type { Snippet } from "svelte";
	import { buildProjectStages, type StageView } from "../../lib/find/project-stages";
	import { FIND_ROUTES, type ProjectDetailTab } from "../../lib/find/routes";
	import type { ProjectBenchmark } from "../../lib/find/types";
	import type { ChecklistMatch } from "../../lib/find/project-checklist";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { listProjectQuickCompares } from "../../lib/quick-compare-api";

	interface Props {
		orgId: string;
		projectId: string;
		current: ProjectDetailTab;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		/** Pass when the page already loaded them; otherwise the bar loads its own. */
		benchmarks?: ProjectBenchmark[];
		quickCompares?: ChecklistMatch[];
		/** Whether the project has a default prompt. Omit while unknown. */
		hasPinnedPrompt?: boolean;
		actions?: Snippet;
	}

	let {
		orgId,
		projectId,
		current,
		showQuickCompare,
		showBenchmarks,
		benchmarks,
		quickCompares,
		hasPinnedPrompt,
		actions,
	}: Props = $props();

	let loadedBenchmarks = $state<ProjectBenchmark[]>([]);
	let loadedQuickCompares = $state<ChecklistMatch[]>([]);

	$effect(() => {
		if (benchmarks && quickCompares) return;
		let cancelled = false;
		void Promise.all([
			!benchmarks && showBenchmarks
				? listProjectBenchmarks(orgId, projectId).catch(() => [])
				: Promise.resolve([]),
			!quickCompares && showQuickCompare
				? listProjectQuickCompares(orgId, projectId).catch(() => [])
				: Promise.resolve([]),
		]).then(([b, q]) => {
			if (cancelled) return;
			loadedBenchmarks = b;
			loadedQuickCompares = q;
		});
		return () => {
			cancelled = true;
		};
	});

	const stages = $derived(
		buildProjectStages(
			projectId,
			{ quickCompare: showQuickCompare, benchmarks: showBenchmarks },
			benchmarks ?? loadedBenchmarks,
			quickCompares ?? loadedQuickCompares,
			{ hasPinnedPrompt },
		),
	);

	function describe(stage: StageView): string {
		if (stage.state === "no-access") return `${stage.label}: not available. ${stage.reason ?? ""}`;
		if (stage.state === "locked") return `${stage.label}: locked. ${stage.reason ?? ""}`;
		if (stage.skipped) return `${stage.label}: skipped`;
		return stage.done ? `${stage.label}: done` : stage.label;
	}
</script>

<div class="mb-5">
	<nav class="flex min-w-0 flex-wrap gap-x-1 border-b border-slate-200 dark:border-gray-700" aria-label="Project stages">
		{#each stages as stage (stage.id)}
			{@const isCurrent = current === stage.id}
			{#if stage.state === "open" || isCurrent}
				<a
					href={stage.href}
					aria-current={isCurrent ? "page" : undefined}
					aria-label={describe(stage)}
					title={stage.state === "open" ? undefined : stage.reason}
					class="-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-2 text-sm font-medium {isCurrent
						? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300'
						: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
				>
					{@render marker(stage)}
					{stage.label}
				</a>
			{:else}
				<span
					class="-mb-px inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 border-b-2 border-transparent px-2 text-sm font-medium text-slate-400 dark:text-slate-500"
					title={stage.reason}
					aria-label={describe(stage)}
				>
					{@render marker(stage)}
					{stage.label}
				</span>
			{/if}
		{/each}
		<!-- Not a stage: the project's datasets, used by benchmarks at any point. -->
		<a
			href={FIND_ROUTES.projectDatasets(projectId)}
			aria-current={current === "datasets" ? "page" : undefined}
			class="-mb-px ml-auto inline-flex min-h-11 items-center border-b-2 px-2 text-sm font-medium {current === 'datasets'
				? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300'
				: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
		>
			Datasets
		</a>
	</nav>
	{#if actions}
		<div class="mt-3 flex justify-end">
			{@render actions()}
		</div>
	{/if}
</div>

{#snippet marker(stage: StageView)}
	{#if stage.state !== "open"}
		<svg class="size-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
		</svg>
	{:else if stage.skipped}
		<span class="flex size-4 items-center justify-center rounded-full border border-dashed border-slate-400 text-[10px] text-slate-500 dark:border-gray-500" aria-hidden="true" title="Skipped">–</span>
	{:else if stage.done}
		<span class="flex size-4 items-center justify-center rounded-full bg-brand-600 text-[10px] text-white" aria-hidden="true">✓</span>
	{:else if stage.number}
		<span class="flex size-4 items-center justify-center rounded-full border border-slate-300 text-[10px] text-slate-500 dark:border-gray-600" aria-hidden="true">{stage.number}</span>
	{/if}
{/snippet}
