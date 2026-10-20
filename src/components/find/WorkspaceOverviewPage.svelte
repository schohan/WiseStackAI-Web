<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import {
		FIND_ROUTES,
		datasetsHref,
		startEvaluationHref,
	} from "../../lib/find";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		fetchModelMatcherAccess,
		listWorkspaceModelMatchers,
		type ModelMatcherAccess,
		type ModelMatcherRecord,
	} from "../../lib/model-matcher-api";
	import { fetchPromptAccess, type PromptAccess } from "../../lib/prompt-template-api";
	import { appendQueryParam } from "../../lib/navigation/return-to";
	import {
		buildWorkspaceHomeActivity,
		datasetsUsedByWorkspace,
		formatWorkspaceRelativeTime,
		type WorkspaceHomeActivity,
		type WorkspaceHomeDataset,
	} from "../../lib/find/workspace-home";
	import type { ScenarioWorkspace, WorkspaceEvaluation } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let matches = $state<ModelMatcherRecord[]>([]);
	let datasets = $state<WorkspaceHomeDataset[]>([]);
	let matcherAccess = $state<ModelMatcherAccess>({
		enabled: false,
		canRead: false,
		canRun: false,
	});
	let promptAccess = $state<PromptAccess>({ canRead: false, canCreate: false });
	let loading = $state(true);
	let error = $state<string | null>(null);

	const showMatcher = $derived(matcherAccess.enabled && matcherAccess.canRead);
	const canStartMatch = $derived(matcherAccess.enabled && matcherAccess.canRun);
	const canReadPrompts = $derived(promptAccess.canRead);
	const startCardCount = $derived(1 + (canStartMatch ? 1 : 0) + (canReadPrompts ? 1 : 0));
	const startGridClass = $derived(
		startCardCount >= 3 ? "sm:grid-cols-2 lg:grid-cols-3" : startCardCount === 2 ? "sm:grid-cols-2" : "",
	);
	const activity = $derived(
		buildWorkspaceHomeActivity(workspaceId, evaluations, showMatcher ? matches : []),
	);
	const hasWork = $derived(evaluations.length > 0 || (showMatcher && matches.length > 0));
	const usedDatasets = $derived(
		datasetsUsedByWorkspace(workspaceId, evaluations, datasets),
	);
	const datasetsHomeHref = $derived(datasetsHref(FIND_ROUTES.workspace(workspaceId)));
	const createDatasetHref = $derived(appendQueryParam(datasetsHomeHref, "view", "upload"));

	function datasetHref(datasetId: string): string {
		return appendQueryParam(datasetsHomeHref, "datasetId", datasetId);
	}

	async function loadDatasets(): Promise<WorkspaceHomeDataset[]> {
		const res = await fetch(`/api/orgs/${orgId}/datasets`);
		if (!res.ok) return [];
		const data = (await res.json()) as { datasets?: WorkspaceHomeDataset[] };
		return data.datasets ?? [];
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals, access, prompts] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceEvaluations(orgId, workspaceId),
				fetchModelMatcherAccess(orgId),
				fetchPromptAccess(orgId).catch(() => ({ canRead: false, canCreate: false })),
			]);
			workspace = ws;
			evaluations = evals;
			matcherAccess = access;
			promptAccess = prompts;
			const [matchList, datasetList] = await Promise.all([
				access.enabled && access.canRead
					? listWorkspaceModelMatchers(orgId, workspaceId).catch(() => [])
					: Promise.resolve([]),
				loadDatasets(),
			]);
			matches = matchList;
			datasets = datasetList;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void workspaceId;
		void load();
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	onWorkspaceNameChange={onWorkspaceNameChange}
	chrome="overview"
>
	{#snippet headerActions()}
		{#if !loading && !error && workspace}
			<div class="flex flex-wrap items-center gap-2">
				{#if canReadPrompts}
					<a
						href={FIND_ROUTES.workspacePrompts(workspaceId)}
						class="btn btn--secondary text-sm whitespace-nowrap"
					>
						Manage prompts
					</a>
				{/if}
				{#if canStartMatch}
					<a
						href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)}
						class="btn btn--secondary text-sm whitespace-nowrap"
					>
						New match
					</a>
				{/if}
				<a
					href={startEvaluationHref(workspaceId)}
					class="btn btn--primary text-sm whitespace-nowrap"
				>
					New evaluation
				</a>
			</div>
		{/if}
	{/snippet}

	{#if loading}
		<p class="text-sm text-slate-500">Loading workspace…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
	{:else if workspace}
		<WorkspaceTabPanel>
			{#if !hasWork}
				<section
					class="grid gap-4 {startGridClass}"
					aria-label="Start here"
				>
					{#if canStartMatch}
						<a
							href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)}
							class="block rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 hover:border-brand-300 dark:hover:border-brand-700"
						>
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Find Best Model</h2>
							<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
								Run one prompt on the models you pick and keep the winner.
							</p>
						</a>
					{/if}
					<a
						href={startEvaluationHref(workspaceId)}
						class="block rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 hover:border-brand-300 dark:hover:border-brand-700"
					>
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Evaluate on a dataset</h2>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
							Compare models against labeled examples for this scenario. Evaluations need a dataset.
						</p>
					</a>
					{#if canReadPrompts}
						<a
							href={FIND_ROUTES.workspacePrompts(workspaceId)}
							class="block rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 hover:border-brand-300 dark:hover:border-brand-700"
						>
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Prompts</h2>
							<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
								Create and manage reusable prompts for this workspace.
							</p>
						</a>
					{/if}
				</section>
			{:else}
				<section aria-label="Recent activity">
					<div class="flex items-start justify-between gap-3">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Recent</h2>
						<div class="flex items-center gap-3 shrink-0">
							{#if showMatcher}
								<a
									href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
									class="text-xs font-medium text-primary hover:underline"
								>
									Model Matcher
								</a>
							{/if}
							<a
								href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
								class="text-xs font-medium text-primary hover:underline"
							>
								Evaluations
							</a>
							{#if canReadPrompts}
								<a
									href={FIND_ROUTES.workspacePrompts(workspaceId)}
									class="text-xs font-medium text-primary hover:underline"
								>
									Prompts
								</a>
							{/if}
						</div>
					</div>

					{#if activity.inProgress.length > 0}
						<p class="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">In progress</p>
						<ul class="mt-2 divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
							{#each activity.inProgress as item (item.id)}
								<li>
									{@render activityRow(item)}
								</li>
							{/each}
						</ul>
					{/if}

					{#if activity.recent.length > 0}
						<ul class="mt-3 divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
							{#each activity.recent as item (item.id)}
								<li>
									{@render activityRow(item)}
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/if}

			{#if usedDatasets.length > 0}
				<section class="mt-8" aria-label="Datasets used here">
					<div class="flex items-start justify-between gap-3">
						<div>
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Datasets used here</h2>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								Labeled examples this scenario evaluates against. Manage them in Datasets.
							</p>
						</div>
						<a href={createDatasetHref} class="text-xs font-medium text-primary hover:underline shrink-0">
							Create dataset
						</a>
					</div>
					<ul class="mt-3 divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
						{#each usedDatasets as dataset (dataset._id)}
							<li>
								<a
									href={datasetHref(dataset._id)}
									class="block px-4 py-3 text-sm font-medium text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-gray-800/50"
								>
									{dataset.name}
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</WorkspaceTabPanel>
	{/if}
</FindModelsWorkspaceLayout>

{#snippet activityRow(item: WorkspaceHomeActivity)}
	{@const when = formatWorkspaceRelativeTime(item.at)}
	<a
		href={item.href}
		class="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50"
		aria-label="{item.kindLabel}: {item.name}"
	>
		<span class="badge {item.statusClass} text-xs shrink-0">{item.statusLabel}</span>
		<span class="min-w-0 flex-1">
			<span class="block truncate text-sm font-medium text-slate-900 dark:text-white">{item.name}</span>
			<span class="block text-xs text-slate-500 dark:text-slate-400">{item.kindLabel}</span>
		</span>
		{#if when}
			<time class="shrink-0 text-xs text-slate-400 dark:text-slate-500" datetime={item.at}>{when}</time>
		{/if}
	</a>
{/snippet}
