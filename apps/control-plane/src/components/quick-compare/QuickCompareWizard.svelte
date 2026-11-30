<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import BenchmarkModelShortlistEditor from "../find/BenchmarkModelShortlistEditor.svelte";
	import CaseFileInput, { type AttachedFile } from "../datasets/CaseFileInput.svelte";
	import { modelReadsImages } from "../../lib/model-image-input";
	import ExampleDrawer from "../examples/ExampleDrawer.svelte";
	import QuickComparePromptSelect from "./QuickComparePromptSelect.svelte";
	import { SCORING_CATEGORIES } from "../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
	import { quickComparePromptDraftKey } from "../../lib/find/quick-compare-prompt-return";
	import { FIND_ROUTES, type PresetMatchResult, type ScenarioWorkspace } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		createQuickCompare,
		fetchQuickCompareEstimateByCount,
	} from "../../lib/quick-compare-api";
	import { deriveQuickCompareCategory } from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-category-from-filters";
	import { getPromptVersion } from "../../lib/prompt-template-api";
	import { renderPromptTemplate, templateSlots } from "../../lib/prompt-template-render";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunQuickCompare?: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		canRunQuickCompare = false,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let capabilityFilters = $state<string[]>([]);
	let prompt = $state("");
	let matchName = $state("");
	let context = $state("");
	let attachment = $state<AttachedFile | null>(null);
	let attachmentNote = $state<string | null>(null);
	let templateId = $state<string | null>(null);
	let templateName = $state<string | null>(null);
	/** Version the template text came from. Starts as the workspace pin. */
	let templateVersion = $state<number | null>(null);
	let slotValues = $state<Record<string, string>>({});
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

	const quickCompareCategory = $derived(deriveQuickCompareCategory(capabilityFilters));
	const liveAllowed = $derived(quickCompareCategory.liveAllowed);
	const matchDrafted = $derived(
		matchName.trim().length > 0 || prompt.trim().length > 0 || context.trim().length > 0 || selectedModelIds.size > 0,
	);

	const slots = $derived(templateSlots(prompt));
	const pinned = $derived(workspace?.pinnedPrompt ?? null);
	const usesPin = $derived(Boolean(pinned && templateId === pinned.templateId && templateVersion === pinned.version));

	/** Attaching a file keeps only selected models that read images, and says what was dropped. */
	function setAttachment(file: AttachedFile | null) {
		attachment = file;
		attachmentNote = null;
		if (!file) return;
		const dropped = allModels.filter((model) => selectedModelIds.has(model._id) && !modelReadsImages({ capabilities: model.capabilities }));
		if (dropped.length === 0) return;
		const next = new Set(selectedModelIds);
		for (const model of dropped) next.delete(model._id);
		selectedModelIds = next;
		attachmentNote = `Removed ${dropped.map((model) => model.displayName ?? model.identifier).join(", ")}: ${dropped.length === 1 ? "it can't" : "they can't"} read images.`;
	}

	async function loadWorkspace() {
		const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
		workspace = ws;
		// Start from the pinned prompt, unless a draft or an example already filled the form.
		if (!ws.pinnedPrompt || prompt.trim() || templateId) return;
		try {
			const version = await getPromptVersion(orgId, ws.pinnedPrompt.templateId, ws.pinnedPrompt.version);
			if (prompt.trim() || templateId) return;
			prompt = version.body;
			baseline = version.body;
			templateId = version.templateId;
			templateName = version.name;
			templateVersion = version.version;
		} catch {
			/* The pin can't be read (deleted or no access): start blank; the Prompt stage shows why. */
		}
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
			const est = await fetchQuickCompareEstimateByCount(orgId, count);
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
			!confirm("Discard this Quick Compare? The prompt and selected models will be removed.")
		) {
			return;
		}
		try {
			sessionStorage.removeItem(quickComparePromptDraftKey(workspaceId));
		} catch {
			/* storage unavailable */
		}
		window.location.href = FIND_ROUTES.workspaceQuickCompare(workspaceId);
	}

	async function applyExample(example: {
		prompt: string;
		context?: string;
		categoryId: string;
		inferenceIds: string[];
	}) {
		if (
			matchDrafted &&
			!confirm("Replace this Quick Compare with the example? The prompt and selected models will change.")
		) {
			return;
		}
		prompt = example.prompt;
		context = example.context ?? "";
		templateId = null;
		templateName = null;
		templateVersion = null;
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
		if (!canRunQuickCompare || !liveAllowed || submitting) return;
		if (step !== "models") {
			step = "models";
			return;
		}
		if (!prompt.trim()) {
			step = "prompt";
			error = "Enter a prompt to run.";
			return;
		}
		const emptySlots = slots.filter((slot) => !slotValues[slot]?.trim());
		if (emptySlots.length > 0) {
			step = "prompt";
			error = `Fill ${emptySlots.map((slot) => `{{${slot}}}`).join(", ")} before running.`;
			return;
		}
		const variables = Object.fromEntries(slots.map((slot) => [slot, slotValues[slot]]));
		const { ids, unresolved } = selectedInferenceIds();
		if (estimate?.modelCount === selectedModelIds.size && !estimate.sufficient) {
			error = "This Quick Compare needs more credits than are available.";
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
			const trial = await createQuickCompare(orgId, {
				presetId: workspaceId,
				categoryId: quickCompareCategory.categoryId,
				name: matchName.trim() || undefined,
				prompt: slots.length > 0 ? renderPromptTemplate(prompt, variables) : prompt,
				...(templateId ? { promptTemplateId: templateId } : {}),
				...(templateId && templateVersion ? { promptTemplateVersion: templateVersion } : {}),
				...(slots.length > 0 ? { promptVariables: variables } : {}),
				context: context.trim() || undefined,
				...(attachment ? { attachmentFileId: attachment.fileId } : {}),
				inferenceIds: ids,
				teamId: activeTeamId,
			});
			try {
				sessionStorage.removeItem(quickComparePromptDraftKey(workspaceId));
			} catch {
				/* storage unavailable */
			}
			window.location.href = FIND_ROUTES.workspaceQuickCompareDetail(workspaceId, trial._id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start Quick Compare";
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
				<h2 class="page-title">New Quick Compare</h2>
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
			canRun={canRunQuickCompare}
			open={examplesOpen}
			onclose={() => (examplesOpen = false)}
			onapply={(example) => {
				void applyExample(example);
			}}
		/>

		<form {onsubmit}>
			<BenchmarkModelShortlistEditor
				{orgId}
				activeTeamId={activeTeamId ?? ""}
				{allModels}
				loading={modelsLoading}
				shortlistedIds={selectedModelIds}
				showRangeFilters
				requireImageInput={attachment !== null}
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
				selectionHint="Click a model to add or remove it from this Quick Compare."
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
								{#if usesPin}
									<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
										From the workspace's pinned prompt, {templateName} v{templateVersion}. Editing the text here records this
										Quick Compare as edited.
									</p>
								{:else if workspace && !pinned}
									<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
										This workspace has no pinned prompt, so this run won't be tied to a prompt version.
										<a class="font-medium text-primary hover:underline" href={FIND_ROUTES.workspacePrompt(workspaceId)}>Pin a prompt</a>
									</p>
								{/if}
							</div>
						</section>
						{#if slots.length > 0}
							<section class="card" aria-labelledby="prompt-slots-title">
								<div class="card-body space-y-3">
									<div>
										<h3 id="prompt-slots-title" class="text-sm font-semibold text-slate-900 dark:text-white">Fill the prompt's slots</h3>
										<p class="text-xs text-slate-500 dark:text-slate-400">
											Benchmarks fill these from each dataset case. For this comparison, enter one example.
										</p>
									</div>
									{#each slots as slot (slot)}
										<div>
											<label class="form-label" for="slot-{slot}">{`{{${slot}}}`}</label>
											<textarea
												id="slot-{slot}"
												rows="2"
												class="form-input mt-1 resize-y"
												value={slotValues[slot] ?? ""}
												oninput={(event) => (slotValues = { ...slotValues, [slot]: event.currentTarget.value })}
											></textarea>
										</div>
									{/each}
								</div>
							</section>
						{/if}
						<details class="card p-4" open={Boolean(templateId)}>
							<summary class="font-medium">Use saved prompt</summary>
							<div class="mt-3">
								<QuickComparePromptSelect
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
										templateVersion = item.version ?? null;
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
						<div class="card p-4">
							<CaseFileInput
								{orgId}
								teamId={activeTeamId}
								value={attachment}
								onchange={setAttachment}
								hint="Ask about it in the prompt, e.g. “What is the total on this receipt?”. Only models that read images are offered."
							/>
							{#if attachmentNote}<p role="status" class="mt-2 text-xs text-slate-600 dark:text-slate-300">{attachmentNote}</p>{/if}
						</div>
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
							<label class="form-label" for="match-name">Quick Compare name (optional)</label>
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
					{#if !canRunQuickCompare}
						<p class="text-xs text-amber-600">You don't have permission to run a Quick Compare.</p>
					{/if}
					{#if error}
						<p class="text-sm text-red-600" role="alert">{error}</p>
					{/if}
					<button
						type="submit"
						class="btn btn--primary text-sm w-full"
						disabled={!canRunQuickCompare ||
							!liveAllowed ||
							(estimate?.modelCount === selectedModelIds.size && !estimate.sufficient) ||
							submitting ||
							!prompt.trim() ||
							selectedModelIds.size === 0}
					>
						{submitting ? "Starting…" : "Run Quick Compare"}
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
						href={FIND_ROUTES.workspaceQuickCompare(workspaceId)}
						class="btn btn--secondary text-sm w-full"
					>
						Cancel
					</a>
				{/snippet}
			</BenchmarkModelShortlistEditor>
		</form>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
