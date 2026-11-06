<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import {
		FIND_ROUTES,
		datasetsHref,
		startEvaluationHref,
	} from "../../lib/find";
	import {
		fetchEvaluationsAccess,
		listWorkspaceEvaluations,
		type EvaluationsAccess,
	} from "../../lib/find/evaluation-api";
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
	let evaluationAccess = $state<EvaluationsAccess>({
		enabled: false,
		canRead: false,
		canRun: false,
	});
	let promptAccess = $state<PromptAccess>({ canRead: false, canCreate: false });
	let loading = $state(true);
	let error = $state<string | null>(null);

	const showMatcher = $derived(matcherAccess.enabled && matcherAccess.canRead);
	const canStartMatch = $derived(matcherAccess.enabled && matcherAccess.canRun);
	const showEvaluations = $derived(evaluationAccess.enabled && evaluationAccess.canRead);
	const canReadPrompts = $derived(promptAccess.canRead);
	const startCardCount = $derived(
		(showEvaluations ? 1 : 0) + (canStartMatch ? 1 : 0) + (canReadPrompts ? 1 : 0),
	);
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
			const [{ workspace: ws }, evalAccess, access, prompts] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				fetchEvaluationsAccess(orgId),
				fetchModelMatcherAccess(orgId),
				fetchPromptAccess(orgId).catch(() => ({ canRead: false, canCreate: false })),
			]);
			const evals =
				evalAccess.enabled && evalAccess.canRead
					? await listWorkspaceEvaluations(orgId, workspaceId)
					: [];
			workspace = ws;
			evaluations = evals;
			evaluationAccess = evalAccess;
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
				{#if showEvaluations}
					<a
						href={startEvaluationHref(workspaceId)}
						class="btn btn--primary text-sm whitespace-nowrap"
					>
						New evaluation
					</a>
				{/if}
			</div>
		{/if}
	{/snippet}

	{#if loading}
		<div class="card card-body">
			<p class="text-sm text-slate-500">Loading workspace…</p>
		</div>
	{:else if error}
		<div class="card card-body text-sm text-red-600 dark:text-red-400">{error}</div>
	{:else if workspace}
		<WorkspaceTabPanel>
			<div class="page-stack">
				{#if !hasWork}
					{#if startCardCount > 0}
					<section class="grid gap-4 {startGridClass}" aria-label="Start here">
						{#if canStartMatch}
							{@render startCard(
								FIND_ROUTES.workspaceModelMatcherNew(workspaceId),
								"Find Best Model",
								"Run one prompt on the models you pick and keep the winner.",
							)}
						{/if}
						{#if showEvaluations}
							{@render startCard(
								startEvaluationHref(workspaceId),
								"Evaluate on a dataset",
								"Compare models against labeled examples for this scenario. Evaluations need a dataset.",
							)}
						{/if}
						{#if canReadPrompts}
							{@render startCard(
								FIND_ROUTES.workspacePrompts(workspaceId),
								"Prompts",
								"Create and manage reusable prompts for this workspace.",
							)}
						{/if}
					</section>
					{/if}
				{:else}
					<section class="card overflow-hidden" aria-label="Recent activity">
						<div class="card-header flex flex-wrap items-center justify-between gap-3">
							<h2 class="card-title">Recent</h2>
							{@render sectionLinks()}
						</div>
						{#if activity.inProgress.length > 0}
							<h3 class="card-subhead">In progress</h3>
							{#each activity.inProgress as item (item.id)}
								{@render activityRow(item)}
							{/each}
						{/if}
						{#if activity.recent.length > 0}
							<div class={activity.inProgress.length > 0 ? "border-t border-slate-200 dark:border-gray-700" : ""}>
								{#each activity.recent as item (item.id)}
									{@render activityRow(item)}
								{/each}
							</div>
						{/if}
					</section>
				{/if}

				{#if usedDatasets.length > 0}
					<section class="card overflow-hidden" aria-label="Datasets used here">
						<div class="card-header flex flex-wrap items-start justify-between gap-3">
							<div class="min-w-0">
								<h2 class="card-title">Datasets used here</h2>
								<p class="card-lede">
									Labeled examples this scenario evaluates against. Manage them in Datasets.
								</p>
							</div>
							<a href={createDatasetHref} class="shrink-0 text-sm font-medium text-primary hover:underline">
								Create dataset
							</a>
						</div>
						{#each usedDatasets as dataset (dataset._id)}
							<a href={datasetHref(dataset._id)} class="list-row">
								<span class="data-row-title">{dataset.name}</span>
							</a>
						{/each}
					</section>
				{/if}
			</div>
		</WorkspaceTabPanel>
	{/if}
</FindModelsWorkspaceLayout>

{#snippet sectionLinks()}
	<div class="flex flex-wrap items-center gap-x-4 gap-y-1">
		{#if showMatcher}
			<a
				href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
				class="text-sm font-medium text-primary hover:underline"
			>
				Model Matcher
			</a>
		{/if}
		{#if showEvaluations}
			<a
				href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
				class="text-sm font-medium text-primary hover:underline"
			>
				Evaluations
			</a>
		{/if}
		{#if canReadPrompts}
			<a
				href={FIND_ROUTES.workspacePrompts(workspaceId)}
				class="text-sm font-medium text-primary hover:underline"
			>
				Prompts
			</a>
		{/if}
	</div>
{/snippet}

{#snippet startCard(href: string, title: string, body: string)}
	<a
		{href}
		class="card block p-5 no-underline hover:border-brand-300 dark:hover:border-brand-700"
	>
		<h2 class="card-title">{title}</h2>
		<p class="page-lede">{body}</p>
	</a>
{/snippet}

{#snippet activityRow(item: WorkspaceHomeActivity)}
	{@const when = formatWorkspaceRelativeTime(item.at)}
	<a
		href={item.href}
		class="list-row"
		aria-label="{item.kindLabel}: {item.name}"
	>
		<span class="badge {item.statusClass} shrink-0 text-xs">{item.statusLabel}</span>
		<span class="min-w-0 flex-1">
			<span class="data-row-title block">{item.name}</span>
			<span class="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{item.kindLabel}</span>
		</span>
		{#if when}
			<time class="shrink-0 text-xs text-slate-500 dark:text-slate-400" datetime={item.at}>{when}</time>
		{/if}
	</a>
{/snippet}
