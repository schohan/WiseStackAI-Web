<script lang="ts">
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import WorkspaceWorkList from "./WorkspaceWorkList.svelte";
	import WorkspaceActivityRow from "./WorkspaceActivityRow.svelte";
	import WorkspaceStageBar from "./WorkspaceStageBar.svelte";
	import NextStepChecklist from "./NextStepChecklist.svelte";
	import { buildWorkspaceChecklist } from "../../lib/find/workspace-checklist";
	import { isArchivedWorkspace } from "../../lib/find/workspace-stats";
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import { listWorkspaceBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		FIND_ROUTES,
		startBenchmarkHref,
		type ScenarioWorkspace,
		type WorkspaceBenchmark,
	} from "../../lib/find";
	import {
		listWorkspaceQuickCompares,
		type QuickCompareRecord,
	} from "../../lib/quick-compare-api";
	import {
		listWorkspaceWorkItems,
	} from "../../lib/find/workspace-home";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showBenchmarks: boolean;
		showQuickCompare: boolean;
		canRunBenchmarks: boolean;
		canRunQuickCompare: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		showBenchmarks,
		showQuickCompare,
		canRunBenchmarks,
		canRunQuickCompare,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let benchmarks = $state<WorkspaceBenchmark[]>([]);
	let matches = $state<QuickCompareRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	const items = $derived(listWorkspaceWorkItems(workspaceId, benchmarks, matches));
	const archived = $derived(workspace ? isArchivedWorkspace(workspace) : false);
	const hasPinnedPrompt = $derived(workspace ? Boolean(workspace.pinnedPrompt) : undefined);
	const checklist = $derived(buildWorkspaceChecklist(workspaceId, benchmarks, matches, { hasPinnedPrompt }));
	const showChecklist = $derived(showBenchmarks && Boolean(workspace) && !loading && !error);
	const canCreate = $derived(Boolean(workspace) && !loading && !error && !archived);
	// Journey order: a Quick Compare builds the shortlist, a benchmark scores it.
	const options = $derived([
		{
			label: "New Quick Compare",
			description: "Run one prompt across models to build a shortlist.",
			href: FIND_ROUTES.workspaceQuickCompareNew(workspaceId),
			available: showQuickCompare && canRunQuickCompare,
		},
		{
			label: "New benchmark",
			description: "Score models on a labeled dataset.",
			href: startBenchmarkHref(workspaceId),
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
			const [{ workspace: ws }, evals, matchRows] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				showBenchmarks ? listWorkspaceBenchmarks(orgId, workspaceId) : Promise.resolve([]),
				showQuickCompare ? listWorkspaceQuickCompares(orgId, workspaceId) : Promise.resolve([]),
			]);
			workspace = ws;
			benchmarks = evals;
			matches = matchRows;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
			benchmarks = [];
			matches = [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		orgId;
		workspaceId;
		void load();
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

{#snippet createActions()}
	{#if canCreate && nextStep}
		<div class="flex items-center gap-2">
			{#if options.length > 0}
				<button type="button" class="btn btn--ghost text-sm" popovertarget="workspace-create-options">
					New…
				</button>
				{@render createMenu()}
			{/if}
			<a href={nextStep.href} class="btn btn--primary text-sm">Next step: {nextStep.label}</a>
		</div>
	{:else if canCreate && options.length === 2}
		<button type="button" class="btn btn--primary text-sm" popovertarget="workspace-create-options">
			+ Create
		</button>
		{@render createMenu()}
	{:else if canCreate && options.length === 1}
		<a href={options[0].href} class="btn btn--primary text-sm">{options[0].label}</a>
	{/if}
{/snippet}

{#snippet createMenu()}
	<div
		id="workspace-create-options"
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

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	chrome="overview"
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	<WorkspaceStageBar {orgId} {workspaceId} current="overview" {showBenchmarks} {showQuickCompare} {benchmarks} quickCompares={matches} {hasPinnedPrompt} actions={createActions} />
	<WorkspaceTabPanel>
		{#if workspace?.owner}
			<p class="mb-3 text-sm text-slate-600 dark:text-slate-300">
				Owner: <span class="font-medium text-slate-900 dark:text-white">{workspace.owner.name ?? workspace.owner.email}</span>
				· <a class="link" href={FIND_ROUTES.workspaceSettings(workspaceId)}>Transfer</a>
			</p>
		{/if}
		{#if showChecklist}
			<NextStepChecklist {checklist} readOnly={archived || !canRunBenchmarks} />
		{/if}
		<WorkspaceWorkList title="All work" {loading} {error} onRetry={load} empty={items.length === 0} emptyTitle="No work yet">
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
			<ul aria-label="Work, most recently updated first" class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900">
				{#each items as item (item.id)}
					<WorkspaceActivityRow {item} />
				{/each}
			</ul>
		</WorkspaceWorkList>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>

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
