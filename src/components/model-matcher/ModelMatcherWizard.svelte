<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import EvaluationModelShortlistEditor from "../find/EvaluationModelShortlistEditor.svelte";
	import MatcherPromptSelect from "./MatcherPromptSelect.svelte";
	import { matcherPromptDraftKey } from "../../lib/find/matcher-prompt-return";
	import { FIND_ROUTES, type PresetMatchResult, type ScenarioWorkspace } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		createModelMatcher,
		fetchModelMatcherEstimateByCount,
		fetchModelMatcherPreview,
	} from "../../lib/model-matcher-api";
	import { deriveMatcherCategory } from "../../lib/modules/model-matcher/matcher-category-from-filters";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunModelMatcher?: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		canRunModelMatcher = false,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let capabilityFilters = $state<string[]>([]);
	let prompt = $state("");
	let context = $state("");
	let templateId = $state<string | null>(null);
	let templateName = $state<string | null>(null);
	let baseline = $state<string | null>(null);
	let allModels = $state<RegistryModelForMatch[]>([]);
	let selectedModelIds = $state<Set<string>>(new Set());
	let extraInferenceByCatalogId = $state<Map<string, string>>(new Map());
	let modelsLoading = $state(false);
	let loadingPreview = $state(false);
	let warning = $state<string | null>(null);
	let estimate = $state<{
		modelCount: number;
		creditsEstimated: number;
		balance: number;
		sufficient: boolean;
	} | null>(null);
	let submitting = $state(false);
	let error = $state<string | null>(null);

	let modelsPromise: Promise<void> | null = null;
	let previewEpoch = 0;
	let touchGeneration = 0;

	const matcherCategory = $derived(deriveMatcherCategory(capabilityFilters));
	const liveAllowed = $derived(matcherCategory.liveAllowed);

	const catalogIdByInferenceId = $derived(
		new Map(allModels.map((model) => [model.identifier, model._id])),
	);

	async function loadWorkspace() {
		const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
		workspace = ws;
	}

	function ensureModels(): Promise<void> {
		if (!modelsPromise) {
			modelsLoading = true;
			modelsPromise = fetchActiveInferenceModelsForSelection()
				.then((models) => {
					allModels = models;
				})
				.catch((err) => {
					modelsPromise = null;
					error = err instanceof Error ? err.message : "Failed to load models";
					throw err;
				})
				.finally(() => {
					modelsLoading = false;
				});
		}
		return modelsPromise;
	}

	function touchSelection() {
		touchGeneration += 1;
	}

	async function applyCategorySelection(category: string, epoch: number, touchAtStart: number) {
		loadingPreview = true;
		try {
			await ensureModels();
			if (epoch !== previewEpoch || touchGeneration !== touchAtStart) return;
			const preview = await fetchModelMatcherPreview(orgId, category);
			if (epoch !== previewEpoch || touchGeneration !== touchAtStart) return;
			const ids: string[] = [];
			for (const model of preview.models) {
				const catalogId = catalogIdByInferenceId.get(model.inferenceId);
				if (catalogId) ids.push(catalogId);
			}
			selectedModelIds = new Set(ids);
			const unmatched = preview.models.length - ids.length;
			if (unmatched > 0) {
				warning = `${unmatched} top-ranked model${unmatched === 1 ? "" : "s"} could not be preselected because they are not linked to a catalog model.`;
			} else {
				warning = preview.warning;
			}
		} catch (err) {
			if (epoch !== previewEpoch || touchGeneration !== touchAtStart) return;
			error = err instanceof Error ? err.message : "Failed to load models";
			selectedModelIds = new Set();
		} finally {
			if (epoch === previewEpoch) loadingPreview = false;
		}
	}

	async function loadEstimate(count: number) {
		try {
			const est = await fetchModelMatcherEstimateByCount(orgId, count);
			if (count !== selectedModelIds.size) return;
			estimate = est;
		} catch {
			if (count === selectedModelIds.size) estimate = null;
		}
	}

	$effect(() => {
		void loadWorkspace();
	});

	let initialPreselectStarted = false;

	$effect(() => {
		if (initialPreselectStarted) return;
		initialPreselectStarted = true;
		const epoch = ++previewEpoch;
		touchGeneration += 1;
		const touchAtStart = touchGeneration;
		void applyCategorySelection("text-generation", epoch, touchAtStart);
	});

	$effect(() => {
		const count = selectedModelIds.size;
		void loadEstimate(count);
	});

	function addModel(modelId: string) {
		touchSelection();
		const next = new Set(selectedModelIds);
		next.add(modelId);
		selectedModelIds = next;
	}

	function removeModel(modelId: string) {
		touchSelection();
		const next = new Set(selectedModelIds);
		next.delete(modelId);
		selectedModelIds = next;
	}

	function clearModelSelection() {
		touchSelection();
		selectedModelIds = new Set();
	}

	function mergeModelSelection(modelIds: string[]) {
		touchSelection();
		const next = new Set(selectedModelIds);
		for (const id of modelIds) next.add(id);
		selectedModelIds = next;
	}

	function handleCollectionRowsChange(rows: PresetMatchResult[]) {
		const next = new Map<string, string>();
		for (const row of rows) {
			if (row.inferenceId) next.set(row.modelId, row.inferenceId);
		}
		extraInferenceByCatalogId = next;
	}

	function selectedInferenceIds(): { ids: string[]; unresolved: number } {
		const ids: string[] = [];
		let unresolved = 0;
		for (const catalogId of selectedModelIds) {
			const fromCatalog = allModels.find((model) => model._id === catalogId)?.identifier;
			const inferenceId = fromCatalog ?? extraInferenceByCatalogId.get(catalogId);
			if (!inferenceId) unresolved += 1;
			else ids.push(inferenceId);
		}
		return { ids, unresolved };
	}

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!canRunModelMatcher || !liveAllowed || loadingPreview) return;
		const { ids, unresolved } = selectedInferenceIds();
		if (ids.length === 0) {
			error = "Select at least one model.";
			return;
		}
		if (unresolved > 0) {
			error =
				"Some selected models are not linked to an active inference model. Remove them before running.";
			return;
		}
		submitting = true;
		error = null;
		try {
			const trial = await createModelMatcher(orgId, {
				presetId: workspaceId,
				categoryId: matcherCategory.categoryId,
				prompt,
				...(templateId ? { promptTemplateId: templateId } : {}),
				context: context.trim() || undefined,
				inferenceIds: ids,
				teamId: activeTeamId,
			});
			try {
				sessionStorage.removeItem(matcherPromptDraftKey(workspaceId));
			} catch {
				/* storage unavailable */
			}
			window.location.href = FIND_ROUTES.workspaceModelMatcherDetail(workspaceId, trial._id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start match";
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
	<WorkspaceTabPanel>
		<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">New match</h2>
		<p class="text-sm text-slate-500 mb-6">
			One prompt, the models you select, live outputs. Cost projections use this workspace's base workload planning scenario.
			<a class="text-primary hover:underline" href={FIND_ROUTES.workspaceSettings(workspaceId)}>Edit workload</a>.
		</p>

		<form class="space-y-5" {onsubmit}>
			<div class="max-w-3xl">
				<label class="block text-sm font-medium mb-1" for="trial-prompt">Prompt</label>
				<MatcherPromptSelect
					{orgId}
					{workspaceId}
					disabled={submitting}
					text={prompt}
					{templateId}
					{templateName}
					{baseline}
					onapply={(item) => {
						prompt = item.body;
						templateId = item.id;
						templateName = item.name;
						baseline = item.body;
					}}
					onclear={() => {
						templateId = null;
						templateName = null;
						baseline = null;
					}}
					ondraft={(body) => {
						prompt = body;
					}}
				/>
				<textarea
					id="trial-prompt"
					bind:value={prompt}
					required
					rows="4"
					class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
					placeholder="Ask the models something representative of your scenario."
				></textarea>
			</div>

			<div class="max-w-3xl">
				<label class="block text-sm font-medium mb-1" for="trial-context">Context (optional)</label>
				<textarea
					id="trial-context"
					bind:value={context}
					rows="3"
					class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
					placeholder="System or retrieved context to include with the prompt."
				></textarea>
			</div>

			<EvaluationModelShortlistEditor
				{orgId}
				activeTeamId={activeTeamId ?? ""}
				{allModels}
				loading={modelsLoading}
				shortlistedIds={selectedModelIds}
				showRangeFilters
				onAdd={addModel}
				onRemove={removeModel}
				onClear={clearModelSelection}
				onMergeSelection={mergeModelSelection}
				onExtraRowsChange={handleCollectionRowsChange}
				onCapabilityFiltersChange={(filters) => {
					capabilityFilters = filters;
				}}
				selectionHint="Click a model to add or remove it from this match."
			/>

			{#if warning}
				<p class="text-xs text-amber-600">{warning}</p>
			{/if}
			{#if estimate}
				<p class="text-xs text-slate-500">
					{estimate.creditsEstimated} credits · balance {estimate.balance}
					{#if !estimate.sufficient}
						<span class="text-red-600"> (insufficient)</span>
					{/if}
				</p>
			{/if}

			{#if error}
				<p class="text-sm text-red-600">{error}</p>
			{/if}
			{#if !liveAllowed}
				<p class="text-xs text-amber-600">
					Live runs are chat/text only in V1. Pick a text-capable category to run.
				</p>
			{/if}

			<div class="flex gap-3">
				<button
					type="submit"
					class="btn btn--primary text-sm"
					disabled={!canRunModelMatcher ||
						!liveAllowed ||
						submitting ||
						loadingPreview ||
						selectedModelIds.size === 0}
				>
					{submitting ? "Starting…" : "Run match"}
				</button>
				<a href={FIND_ROUTES.workspaceModelMatcher(workspaceId)} class="btn text-sm">Cancel</a>
			</div>
		</form>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
