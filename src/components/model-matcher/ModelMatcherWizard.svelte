<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import EvaluationModelShortlistEditor from "../find/EvaluationModelShortlistEditor.svelte";
	import ExampleDrawer from "../examples/ExampleDrawer.svelte";
	import MatcherPromptSelect from "./MatcherPromptSelect.svelte";
	import { SCORING_CATEGORIES } from "../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
	import { matcherPromptDraftKey } from "../../lib/find/matcher-prompt-return";
	import { FIND_ROUTES, type PresetMatchResult, type ScenarioWorkspace } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		createModelMatcher,
		fetchModelMatcherEstimateByCount,
	} from "../../lib/model-matcher-api";
	import { deriveMatcherCategory } from "../../lib/features/model-matcher/workflows/matcher/matcher-category-from-filters";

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
	let matchName = $state("");
	let context = $state("");
	let templateId = $state<string | null>(null);
	let templateName = $state<string | null>(null);
	let baseline = $state<string | null>(null);
	let allModels = $state<RegistryModelForMatch[]>([]);
	let selectedModelIds = $state<Set<string>>(new Set());
	let extraInferenceByCatalogId = $state<Map<string, string>>(new Map());
	let modelsLoading = $state(false);
	let step = $state<"prompt" | "models">("prompt");
	let estimate = $state<{
		modelCount: number;
		creditsEstimated: number;
		balance: number;
		sufficient: boolean;
	} | null>(null);
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let examplesOpen = $state(false);
	let capabilitySeed = $state<{ token: number; filters: string[] } | null>(null);
	let capabilitySeedToken = 0;

	let modelsPromise: Promise<void> | null = null;

	const matcherCategory = $derived(deriveMatcherCategory(capabilityFilters));
	const liveAllowed = $derived(matcherCategory.liveAllowed);
	const matchDrafted = $derived(
		matchName.trim().length > 0 || prompt.trim().length > 0 || context.trim().length > 0 || selectedModelIds.size > 0,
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
		void ensureModels();
	});

	$effect(() => {
		const count = selectedModelIds.size;
		void loadEstimate(count);
	});

	function addModel(modelId: string) {
		const next = new Set(selectedModelIds);
		next.add(modelId);
		selectedModelIds = next;
	}

	function removeModel(modelId: string) {
		const next = new Set(selectedModelIds);
		next.delete(modelId);
		selectedModelIds = next;
	}

	function clearModelSelection() {
		selectedModelIds = new Set();
	}

	function mergeModelSelection(modelIds: string[]) {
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

	function discardMatchDraft() {
		if (submitting) return;
		if (
			matchDrafted &&
			!confirm("Discard this match? The prompt and selected models will be removed.")
		) {
			return;
		}
		try {
			sessionStorage.removeItem(matcherPromptDraftKey(workspaceId));
		} catch {
			/* storage unavailable */
		}
		window.location.href = FIND_ROUTES.workspaceModelMatcher(workspaceId);
	}

	async function applyExample(example: {
		prompt: string;
		context?: string;
		categoryId: string;
		inferenceIds: string[];
	}) {
		if (
			matchDrafted &&
			!confirm("Replace this match with the example? The prompt and selected models will change.")
		) {
			return;
		}
		prompt = example.prompt;
		context = example.context ?? "";
		templateId = null;
		templateName = null;
		baseline = null;
		const category = SCORING_CATEGORIES.find((item) => item.id === example.categoryId);
		capabilitySeed = {
			token: ++capabilitySeedToken,
			filters: category ? [...category.capabilities] : [],
		};
		error = null;
		try {
			await ensureModels();
		} catch {
			return;
		}
		const ids = new Set<string>();
		let missing = 0;
		for (const inferenceId of example.inferenceIds) {
			const model = allModels.find((item) => item.identifier === inferenceId);
			if (model) ids.add(model._id);
			else missing += 1;
		}
		selectedModelIds = ids;
		step = "prompt";
		if (missing > 0) {
			error = "Some models from this example are no longer in the registry. Review the selection before running.";
		}
	}

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!canRunModelMatcher || !liveAllowed || submitting) return;
		if (step !== "models") {
			step = "models";
			return;
		}
		if (!prompt.trim()) {
			step = "prompt";
			error = "Enter a prompt to run.";
			return;
		}
		const { ids, unresolved } = selectedInferenceIds();
		if (estimate?.modelCount === selectedModelIds.size && !estimate.sufficient) {
			error = "This match needs more credits than are available.";
			return;
		}
		if (ids.length === 0) {
			step = "models";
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
				name: matchName.trim() || undefined,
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
		<header class="page-header mb-6">
			<div class="min-w-0 flex-1">
				<h2 class="page-title">New match</h2>
				<p class="page-lede">
					Write a prompt, choose models, then run them together. Cost projections use this workspace's base workload.
					<a class="font-medium text-primary hover:underline" href={FIND_ROUTES.workspaceSettings(workspaceId)}>Edit workload</a>.
				</p>
			</div>
			<button type="button" class="btn text-sm shrink-0" onclick={() => (examplesOpen = true)}>
				Examples
			</button>
		</header>
		<ExampleDrawer
			kind="model-match"
			{orgId}
			{workspaceId}
			teamId={activeTeamId}
			canRun={canRunModelMatcher}
			open={examplesOpen}
			onclose={() => (examplesOpen = false)}
			onapply={(example) => {
				void applyExample(example);
			}}
		/>

		<form {onsubmit}>
			<EvaluationModelShortlistEditor
				{orgId}
				activeTeamId={activeTeamId ?? ""}
				{allModels}
				loading={modelsLoading}
				shortlistedIds={selectedModelIds}
				showRangeFilters
				layout="workflow"
				hidePromptSelection
				runControlsWithSelection
				{step}
				onStepChange={(next) => {
					step = next;
					error = null;
				}}
				onAdd={addModel}
				onRemove={removeModel}
				onClear={clearModelSelection}
				onMergeSelection={mergeModelSelection}
				onExtraRowsChange={handleCollectionRowsChange}
				{capabilitySeed}
				onCapabilityFiltersChange={(filters) => {
					capabilityFilters = filters;
				}}
				selectionHint="Click a model to add or remove it from this match."
				promptDetail={prompt.trim() ? "Prompt ready" : "Write what each model will answer"}
				modelsDetail={selectedModelIds.size === 0
					? "Choose models, then run"
					: `${selectedModelIds.size} selected`}
				promptPreview={prompt}
			>
				{#snippet leading()}
					<div class="page-stack">

						<section class="card" aria-label="Prompt text">
							<div class="card-body">
								<label class="form-label" for="trial-prompt">Prompt</label>
								<textarea
									id="trial-prompt"
									bind:value={prompt}
									rows="5"
									class="form-input mt-1.5 resize-y"
									placeholder="Ask the models something representative of your scenario."
								></textarea>
							</div>
						</section>
						<details class="card p-4" open={Boolean(templateId)}>
							<summary class="font-medium">Use saved prompt</summary>
							<div class="mt-3">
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
							</div>
						</details>
						<details class="card p-4" open={Boolean(context)}>
							<summary class="font-medium">Add context</summary>
							<div class="mt-3">
								<label class="form-label" for="trial-context">Context (optional)</label>
								<textarea
									id="trial-context"
									bind:value={context}
									rows="3"
									class="form-input mt-1.5 resize-y"
									placeholder="System or retrieved context to include with the prompt."
								></textarea>
							</div>
						</details>
						<div class="card p-4">
							<label class="form-label" for="match-name">Match name (optional)</label>
							<input id="match-name" class="form-input mt-1 w-full" maxlength="100" bind:value={matchName} placeholder="e.g. Support ticket routing" />
						</div>
					</div>
				{/snippet}

				{#snippet asideFooter()}
					{#if !prompt.trim()}
						<p class="text-xs text-slate-500">Enter a prompt, then choose the models to compare.</p>
					{:else if selectedModelIds.size === 0}
						<p class="text-xs text-slate-500">Select at least one model to run this prompt.</p>
					{:else if estimate}
						<p class="text-xs text-slate-500">
							{estimate.creditsEstimated} credits · balance {estimate.balance}
							{#if !estimate.sufficient}
								<span class="text-red-600"> · not enough credits</span>
							{/if}
						</p>
					{/if}
					{#if !liveAllowed}
						<p class="text-xs text-amber-600">
							Live runs are chat and text only. Choose a text-capable category to run.
						</p>
					{/if}
					{#if !canRunModelMatcher}
						<p class="text-xs text-amber-600">You don't have permission to run a match.</p>
					{/if}
					{#if error}
						<p class="text-sm text-red-600" role="alert">{error}</p>
					{/if}
					<button
						type="submit"
						class="btn btn--primary text-sm w-full"
						disabled={!canRunModelMatcher ||
							!liveAllowed ||
							(estimate?.modelCount === selectedModelIds.size && !estimate.sufficient) ||
							submitting ||
							!prompt.trim() ||
							selectedModelIds.size === 0}
					>
						{submitting ? "Starting…" : "Run match"}
					</button>
					{#if matchDrafted}
						<button
							type="button"
							class="btn btn--danger text-sm w-full"
							disabled={submitting}
							onclick={discardMatchDraft}
						>
							Discard draft
						</button>
					{/if}
					<a
						href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
						class="btn btn--secondary text-sm w-full"
					>
						Cancel
					</a>
				{/snippet}
			</EvaluationModelShortlistEditor>
		</form>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
