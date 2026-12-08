<script lang="ts">
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import ProjectWorkList from "./ProjectWorkList.svelte";
	import ProjectActivityRow from "./ProjectActivityRow.svelte";
	import ProjectStageBar from "./ProjectStageBar.svelte";
	import NextStepChecklist from "./NextStepChecklist.svelte";
	import { buildProjectChecklist } from "../../lib/find/project-checklist";
	import { isArchivedProject } from "../../lib/find/project-stats";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { fetchProject } from "../../lib/find/project-api";
	import {
		FIND_ROUTES,
		startBenchmarkHref,
		type Project,
		type ProjectBenchmark,
	} from "../../lib/find";
	import {
		listProjectQuickCompares,
		type QuickCompareRecord,
	} from "../../lib/quick-compare-api";
	import {
		listProjectWorkItems,
		groupProjectWorkByScenario,
	} from "../../lib/find/project-home";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showBenchmarks: boolean;
		showQuickCompare: boolean;
		canRunBenchmarks: boolean;
		canRunQuickCompare: boolean;
	}

	let {
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		showBenchmarks,
		showQuickCompare,
		canRunBenchmarks,
		canRunQuickCompare,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let benchmarks = $state<ProjectBenchmark[]>([]);
	let matches = $state<QuickCompareRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	const items = $derived(listProjectWorkItems(projectId, benchmarks, matches));
	const groups = $derived(groupProjectWorkByScenario(items, benchmarks));
	const archived = $derived(project ? isArchivedProject(project) : false);
	const hasPinnedPrompt = $derived(project ? Boolean(project.pinnedPrompt) : undefined);
	const checklist = $derived(buildProjectChecklist(projectId, benchmarks, matches, { hasPinnedPrompt }));
	const showChecklist = $derived(showBenchmarks && Boolean(project) && !loading && !error);
	const canCreate = $derived(Boolean(project) && !loading && !error && !archived);
	// Journey order: a Quick Compare builds the shortlist, a benchmark scores it.
	const options = $derived([
		{
			label: "New Quick Compare",
			description: "Run one prompt across models to build a shortlist.",
			href: FIND_ROUTES.projectQuickCompareNew(projectId),
			available: showQuickCompare && canRunQuickCompare,
		},
		{
			label: "New benchmark",
			description: "Score models on a labeled dataset.",
			href: startBenchmarkHref(projectId),
			available: showBenchmarks && canRunBenchmarks,
		},
	].filter((option) => option.available));
	/** One primary action: the checklist's next step, when this user can take it. */
	const nextStep = $derived.by(() => {
		const next = showChecklist ? checklist.next : null;
		if (!next?.href || !next.ctaLabel) return null;
		// The Prompt stage explains its own permissions, so pinning is always offered as the next step.
		if (next.id === "shortlist" && !(showQuickCompare && canRunQuickCompare)) return null;
		if (next.id !== "shortlist" && next.id !== "prompt" && !canRunBenchmarks) return null;
		return { label: next.ctaLabel, href: next.href };
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ project: ws }, evals, matchRows] = await Promise.all([
				fetchProject(orgId, projectId),
				showBenchmarks ? listProjectBenchmarks(orgId, projectId) : Promise.resolve([]),
				showQuickCompare ? listProjectQuickCompares(orgId, projectId) : Promise.resolve([]),
			]);
			project = ws;
			benchmarks = evals;
			matches = matchRows;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load project";
			project = null;
			benchmarks = [];
			matches = [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		orgId;
		projectId;
		void load();
	});

	function onProjectNameChange(name: string) {
		if (project) project = { ...project, name };
	}
</script>

{#snippet createActions()}
	{#if canCreate && nextStep}
		<div class="flex items-center gap-2">
			{#if options.length > 0}
				<button type="button" class="btn btn--ghost text-sm" popovertarget="project-create-options">
					New…
				</button>
				{@render createMenu()}
			{/if}
			<a href={nextStep.href} class="btn btn--primary text-sm">Next step: {nextStep.label}</a>
		</div>
	{:else if canCreate && options.length === 2}
		<button type="button" class="btn btn--primary text-sm" popovertarget="project-create-options">
			+ Create
		</button>
		{@render createMenu()}
	{:else if canCreate && options.length === 1}
		<a href={options[0].href} class="btn btn--primary text-sm">{options[0].label}</a>
	{/if}
{/snippet}

{#snippet createMenu()}
	<div
		id="project-create-options"
		popover
		class="create-options fixed m-0 w-80 max-w-[calc(100%-2rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900"
		aria-label="Creation options"
	>
		{#each options as option (option.href)}
			<a href={option.href} class="block rounded-md px-3 py-2 hover:bg-slate-100 dark:hover:bg-gray-800">
				<span class="block text-sm font-semibold text-slate-900 dark:text-white">{option.label}</span>
				<span class="block text-sm text-slate-600 dark:text-slate-300">{option.description}</span>
			</a>
		{/each}
	</div>
{/snippet}

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name}
	projectDescription={project?.description}
	chrome="overview"
	onProjectNameChange={onProjectNameChange}
>
	<ProjectStageBar {orgId} {projectId} current="overview" {showBenchmarks} {showQuickCompare} {benchmarks} quickCompares={matches} {hasPinnedPrompt} actions={createActions} />
	<ProjectTabPanel>
		{#if project?.owner}
			<p class="mb-3 text-sm text-slate-600 dark:text-slate-300">
				Owner: <span class="font-medium text-slate-900 dark:text-white">{project.owner.name ?? project.owner.email}</span>
				· <a class="link" href={`${FIND_ROUTES.projectSettings(projectId)}#owner`}>Manage owner</a>
			</p>
		{/if}
		{#if showChecklist}
			<NextStepChecklist {checklist} readOnly={archived || !canRunBenchmarks} />
		{/if}
		<ProjectWorkList title="All work" {loading} {error} onRetry={load} empty={items.length === 0} emptyTitle="No work yet">
			{#snippet emptyAction()}
				{#if canCreate && options.length > 0}
					<div class="flex flex-wrap justify-center gap-3">
						{#each options as option (option.href)}
							<a href={option.href} class="rounded-lg border border-slate-200 px-4 py-3 text-left hover:border-brand-500 dark:border-gray-700">
								<span class="block text-sm font-semibold text-brand-700 dark:text-brand-300">{option.label}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-300">{option.description}</span>
							</a>
						{/each}
					</div>
				{/if}
			{/snippet}
			<div class="space-y-6">
				{#each groups as group (group.scenarioId ?? "")}
					<section aria-labelledby="scenario-{group.scenarioId ?? 'general'}">
						<div class="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
							<h3 id="scenario-{group.scenarioId ?? 'general'}" class="text-sm font-semibold text-slate-900 dark:text-white">
								{group.label}
							</h3>
							{#if group.approved}
								<a class="text-sm text-slate-600 hover:underline dark:text-slate-300" href={FIND_ROUTES.projectBenchmarkDetail(projectId, group.approved.benchmarkId)}>
									Approved: <span class="font-medium text-slate-900 dark:text-white">{group.approved.modelName}</span> · {group.approved.tierLabel}
								</a>
							{:else if group.scenarioId}
								<span class="text-sm text-slate-500 dark:text-slate-400">No approved model yet</span>
							{/if}
						</div>
						<ul aria-label="{group.label} work, most recently updated first" class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900">
							{#each group.items as item (item.id)}
								<ProjectActivityRow {item} />
							{/each}
						</ul>
					</section>
				{/each}
			</div>
		</ProjectWorkList>
	</ProjectTabPanel>
</FindModelsProjectLayout>

<style>
	.create-options {
		inset: 50% auto auto 50%;
		translate: -50% -50%;
	}

	@supports (position-area: bottom span-left) {
		.create-options {
			inset: auto;
			position-area: bottom span-left;
			position-try-fallbacks: flip-block, flip-inline;
			justify-self: end;
			margin-block-start: 0.25rem;
			translate: none;
		}
	}
</style>
