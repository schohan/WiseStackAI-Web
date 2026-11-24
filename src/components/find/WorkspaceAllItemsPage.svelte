<script lang="ts">
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import WorkspaceWorkList from "./WorkspaceWorkList.svelte";
	import WorkspaceWorkNav from "./WorkspaceWorkNav.svelte";
	import { isArchivedWorkspace } from "../../lib/find/workspace-stats";
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		FIND_ROUTES,
		startEvaluationHref,
		type ScenarioWorkspace,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import {
		listWorkspaceModelMatchers,
		type ModelMatcherRecord,
	} from "../../lib/model-matcher-api";
	import {
		formatWorkspaceRelativeTime,
		listWorkspaceWorkItems,
		type WorkspaceHomeActivity,
	} from "../../lib/find/workspace-home";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showEvaluations: boolean;
		showMatcher: boolean;
		canRunEvaluations: boolean;
		canRunModelMatcher: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		showEvaluations,
		showMatcher,
		canRunEvaluations,
		canRunModelMatcher,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let matches = $state<ModelMatcherRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	const items = $derived(listWorkspaceWorkItems(workspaceId, evaluations, matches));
	const archived = $derived(workspace ? isArchivedWorkspace(workspace) : false);
	const canCreate = $derived(Boolean(workspace) && !loading && !error && !archived);
	const options = $derived([
		{
			label: "New evaluation",
			description: "Compare models on a labeled dataset.",
			href: startEvaluationHref(workspaceId),
			available: showEvaluations && canRunEvaluations,
		},
		{
			label: "New match",
			description: "Compare model responses to a prompt.",
			href: FIND_ROUTES.workspaceModelMatcherNew(workspaceId),
			available: showMatcher && canRunModelMatcher,
		},
	].filter((option) => option.available));

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals, matchRows] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				showEvaluations ? listWorkspaceEvaluations(orgId, workspaceId) : Promise.resolve([]),
				showMatcher ? listWorkspaceModelMatchers(orgId, workspaceId) : Promise.resolve([]),
			]);
			workspace = ws;
			evaluations = evals;
			matches = matchRows;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
			evaluations = [];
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
	{#if canCreate && options.length === 2}
		<button type="button" class="btn btn--primary text-sm" popovertarget="workspace-create-options">
			+ Create
		</button>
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
	{:else if canCreate && options.length === 1}
		<a href={options[0].href} class="btn btn--primary text-sm">{options[0].label}</a>
	{/if}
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
	<WorkspaceWorkNav {workspaceId} current="all" {showEvaluations} {showMatcher} actions={createActions} />
	<WorkspaceTabPanel>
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
					{@const updated = formatWorkspaceRelativeTime(item.at)}
					<li>
						<a href={item.href} class="grid min-h-11 grid-cols-[repeat(3,minmax(0,auto))] items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-slate-50 focus-visible:outline focus-visible:-outline-offset-2 dark:hover:bg-gray-800 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_8rem]">
							<div class="col-span-3 min-w-0 sm:col-span-1">
								<span class="line-clamp-2 break-words text-sm font-semibold" title={item.name}>{item.name}</span>
								{#if item.bestMatchName}
									<span class="mt-0.5 block truncate text-xs text-emerald-700 dark:text-emerald-300" title={item.bestMatchName}>
										<span class="font-semibold">Best Match</span> · {item.bestMatchName}
									</span>
								{:else if item.attentionLabel}
									<span class="mt-0.5 block text-xs text-amber-700 dark:text-amber-300">{item.attentionLabel}</span>
								{/if}
							</div>
							<span class="text-xs text-slate-600 dark:text-slate-300">{item.kindLabel}</span>
							<span class="badge w-fit text-xs {item.statusClass}">{item.statusLabel}</span>
							{#if updated}
								<time datetime={item.at} class="text-xs text-slate-600 dark:text-slate-300">Updated {updated}</time>
							{/if}
						</a>
					</li>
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
