<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "../find/WorkspaceSubNav.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		createTrial,
		fetchTrialEstimate,
		fetchTrialPreview,
		type TrialPreviewModel,
	} from "../../lib/trial-api";
	import { LIVE_RUN_CATEGORY_IDS } from "../../lib/modules/model-trials/live-run-categories";
	import { SCORING_CATEGORIES } from "../../lib/modules/model-scoring/model-scoring.schema";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunTrials?: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		canRunTrials = false,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let categoryId = $state("text-generation");
	let prompt = $state("");
	let context = $state("");
	let models = $state<TrialPreviewModel[]>([]);
	let warning = $state<string | null>(null);
	let estimate = $state<{
		modelCount: number;
		creditsEstimated: number;
		balance: number;
		sufficient: boolean;
	} | null>(null);
	let loadingPreview = $state(false);
	let submitting = $state(false);
	let error = $state<string | null>(null);

	const liveAllowed = $derived(
		(LIVE_RUN_CATEGORY_IDS as readonly string[]).includes(categoryId),
	);

	async function loadWorkspace() {
		const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
		workspace = ws;
	}

	async function loadPreview() {
		loadingPreview = true;
		error = null;
		try {
			const [preview, est] = await Promise.all([
				fetchTrialPreview(orgId, categoryId),
				fetchTrialEstimate(orgId, categoryId).catch(() => null),
			]);
			models = preview.models;
			warning = preview.warning;
			estimate = est;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load preview";
			models = [];
		} finally {
			loadingPreview = false;
		}
	}

	$effect(() => {
		void loadWorkspace();
	});

	$effect(() => {
		void categoryId;
		void loadPreview();
	});

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!canRunTrials || !liveAllowed) return;
		submitting = true;
		error = null;
		try {
			const trial = await createTrial(orgId, {
				presetId: workspaceId,
				categoryId,
				prompt,
				context: context.trim() || undefined,
				teamId: activeTeamId,
			});
			window.location.href = FIND_ROUTES.workspaceTrialDetail(workspaceId, trial._id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start trial";
			submitting = false;
		}
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
>
	<WorkspaceSubNav {workspaceId} {orgId} activeTab="trials" showTrials={true} />
	<WorkspaceTabPanel>
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">New trial</h2>
		<p class="text-sm text-slate-500 mb-6">
			One prompt, auto-picked top models, live (mock) outputs. Dataset scoring stays on Evaluations.
		</p>

		<form class="space-y-5 max-w-3xl" {onsubmit}>
			<div>
				<label class="block text-sm font-medium mb-1" for="trial-category">Category</label>
				<select
					id="trial-category"
					bind:value={categoryId}
					class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
				>
					{#each SCORING_CATEGORIES as cat}
						<option value={cat.id}>
							{cat.label}{(LIVE_RUN_CATEGORY_IDS as readonly string[]).includes(cat.id)
								? ""
								: " (ranking only)"}
						</option>
					{/each}
				</select>
				{#if !liveAllowed}
					<p class="mt-1 text-xs text-amber-600">
						Live runs are chat/text only in V1. Pick a text-capable category to run.
					</p>
				{/if}
			</div>

			<div>
				<label class="block text-sm font-medium mb-1" for="trial-prompt">Prompt</label>
				<textarea
					id="trial-prompt"
					bind:value={prompt}
					required
					rows="4"
					class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
					placeholder="Ask the models something representative of your scenario."
				></textarea>
			</div>

			<div>
				<label class="block text-sm font-medium mb-1" for="trial-context">Context (optional)</label>
				<textarea
					id="trial-context"
					bind:value={context}
					rows="3"
					class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
					placeholder="System or retrieved context to include with the prompt."
				></textarea>
			</div>

			<div class="rounded-lg border border-slate-200 dark:border-gray-700 p-4">
				<h3 class="text-sm font-semibold mb-2">Top models</h3>
				{#if loadingPreview}
					<p class="text-sm text-slate-500">Loading ranked models…</p>
				{:else if models.length === 0}
					<p class="text-sm text-slate-500">{warning ?? "No models match this category."}</p>
				{:else}
					<ol class="text-sm space-y-1">
						{#each models as model}
							<li class="flex justify-between gap-3">
								<span>{model.rank}. {model.displayName}</span>
								<span class="text-slate-500">{model.finalScore.toFixed(1)}</span>
							</li>
						{/each}
					</ol>
					{#if warning}
						<p class="mt-2 text-xs text-amber-600">{warning}</p>
					{/if}
				{/if}
				{#if estimate}
					<p class="mt-3 text-xs text-slate-500">
						{estimate.creditsEstimated} credits · balance {estimate.balance}
						{#if !estimate.sufficient}
							<span class="text-red-600"> (insufficient)</span>
						{/if}
					</p>
				{/if}
			</div>

			{#if error}
				<p class="text-sm text-red-600">{error}</p>
			{/if}

			<div class="flex gap-3">
				<button
					type="submit"
					class="btn btn--primary text-sm"
					disabled={!canRunTrials || !liveAllowed || submitting || models.length === 0}
				>
					{submitting ? "Starting…" : "Run trial"}
				</button>
				<a href={FIND_ROUTES.workspaceTrials(workspaceId)} class="btn text-sm">Cancel</a>
			</div>
		</form>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
