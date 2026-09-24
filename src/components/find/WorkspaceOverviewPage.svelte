<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import {
		FIND_ROUTES,
		datasetsHref,
		startEvaluationHref,
		toWorkspaceEvaluationViewModel,
	} from "../../lib/find";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		fetchModelMatcherAccess,
		listWorkspaceModelMatchers,
		type ModelMatcherAccess,
		type ModelMatcherRecord,
	} from "../../lib/model-matcher-api";
	import { appendQueryParam } from "../../lib/navigation/return-to";
	import {
		championModelLabel,
		championTierLabel,
		datasetsUsedByWorkspace,
		latestChampion,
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
	let loading = $state(true);
	let error = $state<string | null>(null);

	const showMatcher = $derived(matcherAccess.enabled && matcherAccess.canRead);
	const champion = $derived(latestChampion(evaluations));
	const latestEvaluation = $derived(
		[...evaluations].sort(
			(a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
		)[0] ?? null,
	);
	const latestEvaluationView = $derived(
		latestEvaluation
			? toWorkspaceEvaluationViewModel(workspaceId, latestEvaluation)
			: null,
	);
	const latestMatch = $derived(
		[...matches].sort(
			(a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
		)[0] ?? null,
	);
	const usedDatasets = $derived(
		datasetsUsedByWorkspace(workspaceId, evaluations, datasets),
	);
	const datasetsHomeHref = $derived(datasetsHref(FIND_ROUTES.workspace(workspaceId)));
	const createDatasetHref = $derived(appendQueryParam(datasetsHomeHref, "view", "upload"));

	function datasetHref(datasetId: string): string {
		return appendQueryParam(datasetsHomeHref, "datasetId", datasetId);
	}

	function winnerLabel(match: ModelMatcherRecord): string | null {
		if (!match.winnerInferenceId) return null;
		const model = match.models.find(
			(entry) => entry.inferenceId === match.winnerInferenceId,
		);
		return model?.displayName ?? match.winnerInferenceId;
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
			const [{ workspace: ws }, evals, access] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceEvaluations(orgId, workspaceId),
				fetchModelMatcherAccess(orgId),
			]);
			workspace = ws;
			evaluations = evals;
			matcherAccess = access;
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
	{#if loading}
		<p class="text-sm text-slate-500">Loading workspace…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
	{:else if workspace}
		<WorkspaceTabPanel>
			<section aria-label="Current model">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Current model</h2>
				{#if champion?.championSelection}
					{@const modelName = championModelLabel(champion)}
					{@const tier = championTierLabel(champion.championSelection.tier)}
					<a
						href={FIND_ROUTES.workspaceEvaluationDetail(workspaceId, champion._id)}
						class="mt-3 block rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 hover:border-brand-300 dark:hover:border-brand-700"
					>
						<p class="text-lg font-semibold text-slate-900 dark:text-white">
							{modelName ?? tier}
						</p>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
							{#if modelName}
								{tier}
								<span aria-hidden="true"> · </span>
							{/if}
							{champion.name}
						</p>
					</a>
				{:else}
					<div class="mt-3 rounded-xl border border-dashed border-slate-200 dark:border-gray-700 p-4">
						<p class="text-sm text-slate-600 dark:text-slate-300">
							No model chosen yet. Run an evaluation and save the model you want to use.
						</p>
						<a href={startEvaluationHref(workspaceId)} class="mt-3 inline-flex btn btn--primary text-sm">
							New evaluation
						</a>
					</div>
				{/if}
			</section>

			<section class="mt-8 grid gap-4 {showMatcher ? 'lg:grid-cols-2' : ''}" aria-label="Latest activity">
				{#if showMatcher}
					<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4">
						<div class="flex items-start justify-between gap-3">
							<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Model Matcher</h2>
							<a
								href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
								class="text-xs font-medium text-primary hover:underline shrink-0"
							>
								View all
							</a>
						</div>
						{#if latestMatch}
							<a
								href={FIND_ROUTES.workspaceModelMatcherDetail(workspaceId, latestMatch._id)}
								class="mt-3 block"
							>
								<p class="text-sm font-medium text-slate-900 dark:text-white line-clamp-2">
									{latestMatch.prompt}
								</p>
								<p class="mt-1 text-xs text-slate-500 dark:text-slate-400 capitalize">
									{latestMatch.status}
									{#if winnerLabel(latestMatch)}
										<span aria-hidden="true"> · </span>
										Winner: {winnerLabel(latestMatch)}
									{/if}
								</p>
							</a>
						{:else}
							<p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
								No matches yet. Run a prompt against ranked models to build a shortlist.
							</p>
							{#if matcherAccess.canRun}
								<a
									href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)}
									class="mt-3 inline-flex btn btn--secondary text-sm"
								>
									New match
								</a>
							{/if}
						{/if}
					</div>
				{/if}

				<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4">
					<div class="flex items-start justify-between gap-3">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Evaluations</h2>
						<a
							href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
							class="text-xs font-medium text-primary hover:underline shrink-0"
						>
							View all
						</a>
					</div>
					{#if latestEvaluationView}
						<a href={latestEvaluationView.primaryActionHref} class="mt-3 block">
							<p class="text-sm font-medium text-slate-900 dark:text-white">
								{latestEvaluationView.evaluation.name}
							</p>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								{latestEvaluationView.statusLabel}
								<span aria-hidden="true"> · </span>
								{latestEvaluationView.primaryActionLabel}
							</p>
						</a>
					{:else}
						<p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
							No evaluations yet. Compare models on a dataset for this scenario.
						</p>
						<a href={startEvaluationHref(workspaceId)} class="mt-3 inline-flex btn btn--secondary text-sm">
							New evaluation
						</a>
					{/if}
				</div>
			</section>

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
				{#if usedDatasets.length === 0}
					<p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
						No datasets used in this workspace yet.
					</p>
				{:else}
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
				{/if}
			</section>
		</WorkspaceTabPanel>
	{/if}
</FindModelsWorkspaceLayout>
