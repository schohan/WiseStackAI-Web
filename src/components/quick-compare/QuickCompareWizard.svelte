<script lang="ts">
	import { onMount, untrack } from "svelte";
	import { z } from "zod";
	import FindModelsProjectLayout from "../find/FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "../find/ProjectTabPanel.svelte";
	import BenchmarkModelShortlistEditor from "../find/BenchmarkModelShortlistEditor.svelte";
	import type { AttachedFile } from "../datasets/CaseFileInput.svelte";
	import AttachmentsInput from "./AttachmentsInput.svelte";
	import { DEFAULT_ATTACHMENT_LIMITS, type AttachmentLimits } from "../../lib/quick-compare-rules";
	import { modelReadsImages } from "../../lib/model-image-input";
	import ExampleDrawer from "../examples/ExampleDrawer.svelte";
	import QuickComparePromptSelect from "./QuickComparePromptSelect.svelte";
	import QuickCompareScenarioChips from "./QuickCompareScenarioChips.svelte";
	import { listBenchmarkScenarios } from "../../lib/find/scenario-api";
	import type { BenchmarkScenarioSummary } from "../../lib/find/types";
	import { SCORING_CATEGORIES } from "../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
	import { quickComparePromptDraftKey } from "../../lib/find/quick-compare-prompt-return";
	import { FIND_ROUTES, type ProjectMatchResult, type Project } from "../../lib/find";
	import { fetchProject } from "../../lib/find/project-api";
	import { createProjectCreationDraft } from "../../lib/find/project-creation-draft";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		createQuickCompare,
		fetchQuickCompare,
		fetchQuickCompareEstimateByCount,
		listProjectQuickCompares,
	} from "../../lib/quick-compare-api";
	import { deriveQuickCompareCategory } from "../../lib/features/quick-compare/workflows/quick-compare/quick-compare-category-from-filters";
	import { getPromptVersion } from "../../lib/prompt-template-api";
	import { renderPromptTemplate, templateSlots } from "../../lib/prompt-template-render";

	interface Props {
		userId: string;
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunQuickCompare?: boolean;
		/** Most files, and total size, one comparison may attach (system configuration). */
		attachmentLimits?: AttachmentLimits;
		/** Render inside the project home (an empty project), without the page layout. */
		embedded?: boolean;
		/**
		 * Start from an earlier comparison (its prompt, context, files and scenario) with these models
		 * selected. The new model watch's "Compare" link sets it.
		 */
		prefill?: { fromId: string; inferenceIds: string[] };
	}

	let {
		userId,
		orgId,
		projectId,
		activeTeamId,
		activeTeamName,
		canRunQuickCompare = false,
		attachmentLimits = DEFAULT_ATTACHMENT_LIMITS,
		embedded = false,
		prefill,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let capabilityFilters = $state<string[]>([]);
	let prompt = $state("");
	let matchName = $state("");
	let context = $state("");
	let attachments = $state<AttachedFile[]>([]);
	let attachmentNote = $state<string | null>(null);
	/** What a prefill copied, shown above the form. */
	let prefillNote = $state<string | null>(null);
	let templateId = $state<string | null>(null);
	let templateName = $state<string | null>(null);
	/** Version the template text came from. Starts as the project pin. */
	let templateVersion = $state<number | null>(null);
	let slotValues = $state<Record<string, string>>({});
	let baseline = $state<string | null>(null);
	let allModels = $state<RegistryModelForMatch[]>([]);
	let selectedModelIds = $state<Set<string>>(new Set());
	let extraInferenceByCatalogId = $state<Map<string, string>>(new Map());
	let modelsLoading = $state(false);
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
	let draftReady = $state(false);
	let draftClosed = $state(false);
	let draftSaved = $state<boolean | null>(null);
	let hasEditedPrompt = $state(false);
	let scenarios = $state<BenchmarkScenarioSummary[]>([]);
	/** Scenarios this project's comparisons used, newest first. */
	let recentScenarioIds = $state<string[]>([]);
	/** Null is General: no task filter. */
	let scenarioId = $state<string | null>(null);
	/** Set once the person picks a scenario, so the project default no longer applies. */
	let scenarioChosen = $state(false);

	const draftSchema = z.object({
		prompt: z.string(),
		hasEditedPrompt: z.boolean(),
		matchName: z.string(),
		context: z.string(),
		attachments: z
			.array(z.object({ fileId: z.string(), name: z.string(), mimeType: z.string(), sizeBytes: z.number().optional() }))
			.default([]),
		templateId: z.string().nullable(),
		templateName: z.string().nullable(),
		templateVersion: z.number().nullable(),
		baseline: z.string().nullable(),
		slotValues: z.record(z.string(), z.string()),
		selectedModelIds: z.array(z.string()),
		extraInference: z.array(z.tuple([z.string(), z.string()])),
		capabilityFilters: z.array(z.string()),
		scenarioId: z.string().nullable().optional(),
		scenarioChosen: z.boolean().optional(),
	});
	const draft = $derived(createProjectCreationDraft(
		"quick-compare", { userId, orgId, projectId, teamId: activeTeamId }, draftSchema,
	));

	let modelsPromise: Promise<void> | null = null;

	const quickCompareCategory = $derived(deriveQuickCompareCategory(capabilityFilters));
	const liveAllowed = $derived(quickCompareCategory.liveAllowed);
	const matchDrafted = $derived(
		hasEditedPrompt || matchName.length > 0 || context.length > 0 || attachments.length > 0 ||
		Object.values(slotValues).some(Boolean) || selectedModelIds.size > 0 || capabilityFilters.length > 0 || scenarioChosen,
	);

	const scenario = $derived(scenarios.find((item) => item.id === scenarioId) ?? null);

	function selectScenario(id: string | null) {
		scenarioId = id;
		scenarioChosen = true;
	}

	/** Scenario ids in the order the project's comparisons last used them. */
	async function loadRecentScenarios() {
		const matches = await listProjectQuickCompares(orgId, projectId);
		recentScenarioIds = [...new Set(matches.flatMap((match) => (match.scenarioId ? [match.scenarioId] : [])))];
		// Start from the scenario this project used last, unless a draft already chose one.
		if (!scenarioChosen && matches.length > 0) scenarioId = matches[0].scenarioId ?? null;
	}

	const slots = $derived(templateSlots(prompt));
	const pinned = $derived(project?.pinnedPrompt ?? null);
	const usesPin = $derived(Boolean(pinned && templateId === pinned.templateId && templateVersion === pinned.version));

	/** Attaching files keeps only selected models that read images, and says what was dropped. */
	function setAttachments(files: AttachedFile[]) {
		attachments = files;
		attachmentNote = null;
		if (files.length === 0) return;
		const dropped = allModels.filter((model) => selectedModelIds.has(model._id) && !modelReadsImages(model));
		if (dropped.length === 0) return;
		const next = new Set(selectedModelIds);
		for (const model of dropped) next.delete(model._id);
		selectedModelIds = next;
		attachmentNote = `Removed ${dropped.map((model) => model.displayName ?? model.identifier).join(", ")}: ${dropped.length === 1 ? "it can't" : "they can't"} read images.`;
	}

	async function loadProject() {
		const { project: ws } = await fetchProject(orgId, projectId);
		project = ws;
		// Start from the pinned prompt, unless a draft or an example already filled the form.
		if (!ws.pinnedPrompt || hasEditedPrompt || templateId) return;
		try {
			const version = await getPromptVersion(orgId, ws.pinnedPrompt.templateId, ws.pinnedPrompt.version);
			if (hasEditedPrompt || templateId) return;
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

	onMount(() => {
		const saved = draft.read();
		if (saved) {
			({
				prompt, hasEditedPrompt, matchName, context, attachments, templateId,
				templateName, templateVersion, baseline, slotValues, capabilityFilters,
			} = saved);
			if (saved.scenarioChosen) {
				scenarioId = saved.scenarioId ?? null;
				scenarioChosen = true;
			}
			selectedModelIds = new Set(saved.selectedModelIds);
			extraInferenceByCatalogId = new Map(saved.extraInference);
			capabilitySeed = { token: ++capabilitySeedToken, filters: saved.capabilityFilters };
		}
		draftReady = true;
		if (prefill) void applyPrefill(prefill, Boolean(saved));
		void loadProject().catch(() => { /* Keep editing when project details cannot load. */ });
		void ensureModels().catch(() => { /* ensureModels displays the error. */ });
		listBenchmarkScenarios(orgId)
			.then((list) => (scenarios = list))
			.catch(() => (scenarios = []));
		void loadRecentScenarios().catch(() => { /* General stays selected. */ });
	});

	$effect(() => {
		if (!draftReady || draftClosed) return;
		if (!matchDrafted) {
			if (untrack(() => draftSaved) !== null) draft.clear();
			draftSaved = null;
			return;
		}
		draftSaved = draft.save({
			prompt, hasEditedPrompt, matchName, context, attachments, templateId,
			templateName, templateVersion, baseline, slotValues, capabilityFilters, scenarioId, scenarioChosen,
			selectedModelIds: [...selectedModelIds],
			extraInference: [...extraInferenceByCatalogId].filter(([id]) => selectedModelIds.has(id)),
		});
	});

	$effect(() => {
		const count = selectedModelIds.size;
		if (!draftReady || count === 0) return;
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

	function handleCollectionRowsChange(rows: ProjectMatchResult[]) {
		const next = new Map(extraInferenceByCatalogId);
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
			!confirm("Discard this comparison? The prompt and selected models will be removed.")
		) {
			return;
		}
		clearDraft();
		if (embedded) window.location.reload();
		else window.location.href = FIND_ROUTES.projectQuickCompare(projectId);
	}

	function clearDraft() {
		draftClosed = true;
		draft.clear();
		try {
			sessionStorage.removeItem(quickComparePromptDraftKey(projectId));
		} catch {
			/* The saved-prompt handoff may be unavailable. */
		}
	}

	async function applyExample(example: {
		prompt: string;
		context?: string;
		categoryId: string;
		inferenceIds: string[];
	}, ask = matchDrafted, question = "Replace this comparison with the example? The prompt and selected models will change."): Promise<boolean> {
		if (ask && !confirm(question)) return false;
		prompt = example.prompt;
		hasEditedPrompt = true;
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
			return false;
		}
		const ids = new Set<string>();
		let missing = 0;
		for (const inferenceId of example.inferenceIds) {
			const model = allModels.find((item) => item.identifier === inferenceId);
			if (model) ids.add(model._id);
			else missing += 1;
		}
		selectedModelIds = ids;
		if (missing > 0) {
			error = "Some models from this example are no longer in the registry. Review the selection before running.";
		}
		return true;
	}

	/** Copies an earlier comparison into the form with the given models selected. Nothing runs. */
	async function applyPrefill(source: { fromId: string; inferenceIds: string[] }, hadDraft: boolean) {
		let from;
		try {
			from = await fetchQuickCompare(orgId, source.fromId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the comparison to copy";
			return;
		}
		const applied = await applyExample(
			{ prompt: from.prompt, context: from.context, categoryId: from.categoryId, inferenceIds: source.inferenceIds },
			// Only a draft saved before this page opened is worth asking about; a pinned prompt or a
			// recommended selection isn't.
			hadDraft,
			"Replace your draft with the comparison to copy? The prompt and selected models will change.",
		);
		if (!applied) return;
		attachments = (from.attachments ?? []).map((file) => ({ ...file }));
		if (from.scenarioId) selectScenario(from.scenarioId);
		const label = from.choice?.name ?? from.name ?? "an earlier comparison";
		prefillNote = `Copied from "${label}" with ${source.inferenceIds.length} models selected. Check the selection, then run it.`;
	}

	/** The first empty slot, when the prompt has any. */
	const emptySlot = $derived(slots.find((slot) => !slotValues[slot]?.trim()) ?? null);

	/**
	 * Why "Run comparison" can't start yet, or null. The button stays enabled for prompt and model
	 * problems, so pressing it focuses the field to fix; this sentence sits next to it.
	 */
	const runBlocker = $derived.by(() => {
		if (!canRunQuickCompare) return "You don't have permission to compare models.";
		if (!prompt.trim()) return "Write a prompt to compare.";
		const emptySlots = slots.filter((slot) => !slotValues[slot]?.trim());
		if (emptySlots.length > 0) return `Fill ${emptySlots.map((slot) => `{{${slot}}}`).join(", ")}.`;
		if (selectedModelIds.size === 0) return "Choose at least one model.";
		if (!liveAllowed) return "Choose a capability supported by live runs, such as Chat or Text-to-text.";
		if (estimate?.modelCount === selectedModelIds.size && !estimate.sufficient) return "This comparison needs more credits than are available.";
		return null;
	});

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!draftReady || submitting || modelsLoading) return;
		if (runBlocker) {
			// The sentence next to the button names the problem; move focus to the field that fixes it.
			if (!prompt.trim()) document.getElementById("trial-prompt")?.focus();
			else if (emptySlot) document.getElementById(`slot-${emptySlot}`)?.focus();
			else if (selectedModelIds.size === 0) document.getElementById("quick-compare-models-heading")?.focus();
			return;
		}
		const variables = Object.fromEntries(slots.map((slot) => [slot, slotValues[slot]]));
		const { ids, unresolved } = selectedInferenceIds();
		if (ids.length === 0) {
			error = "Choose at least one model.";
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
				projectId: projectId,
				scenarioId,
				categoryId: quickCompareCategory.categoryId,
				name: matchName.trim() || undefined,
				prompt: slots.length > 0 ? renderPromptTemplate(prompt, variables) : prompt,
				...(templateId ? { promptTemplateId: templateId } : {}),
				...(templateId && templateVersion ? { promptTemplateVersion: templateVersion } : {}),
				...(slots.length > 0 ? { promptVariables: variables } : {}),
				context: context.trim() || undefined,
				...(attachments.length > 0 ? { attachmentFileIds: attachments.map((file) => file.fileId) } : {}),
				inferenceIds: ids,
				teamId: activeTeamId,
			});
			clearDraft();
			window.location.href = FIND_ROUTES.projectQuickCompareDetail(projectId, trial._id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start the comparison";
			submitting = false;
		}
	}
</script>

{#snippet composer()}
	<header class="page-header mb-6">
		<div class="min-w-0 flex-1">
			<h2 class="page-title">{embedded ? "Compare models on your prompt" : "Compare models"}</h2>
			<p class="page-lede">Send one prompt, with any files, to several models and read their answers side by side. Then choose the best model.</p>
		</div>
		<button type="button" class="btn text-sm shrink-0" onclick={() => (examplesOpen = true)}>Examples</button>
	</header>
	{#if prefillNote}
		<p role="status" class="mb-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">{prefillNote}</p>
	{/if}
	<ExampleDrawer
		kind="model-match"
		{orgId}
		{projectId}
		teamId={activeTeamId}
		canRun={canRunQuickCompare}
		open={examplesOpen}
		onclose={() => (examplesOpen = false)}
		onapply={(example) => {
			void applyExample(example);
		}}
	/>

	<form {onsubmit} inert={!draftReady}>
		<BenchmarkModelShortlistEditor
			{orgId}
			activeTeamId={activeTeamId ?? ""}
			{allModels}
			loading={modelsLoading}
			shortlistedIds={selectedModelIds}
			showRangeFilters
			requireImageInput={attachments.length > 0}
			layout="workflow"
			quickCompareCreation
			onAdd={addModel}
			onRemove={removeModel}
			onClear={clearModelSelection}
			onMergeSelection={mergeModelSelection}
			onExtraRowsChange={handleCollectionRowsChange}
			{capabilitySeed}
			initialDiscovery={scenario?.discovery ?? null}
			projectCompliance={project?.compliance ?? null}
			onCapabilityFiltersChange={(filters) => {
				capabilityFilters = filters;
			}}
		>
			{#snippet leading()}
				<div class="page-stack">
					<section class="card" aria-label="Scenario">
						<div class="card-body">
							<QuickCompareScenarioChips
								{scenarios}
								recentIds={recentScenarioIds}
								selectedId={scenarioId}
								onselect={selectScenario}
								disabled={submitting}
							/>
						</div>
					</section>
					<details class="card p-4" open={Boolean(templateId)}>
						<summary class="font-medium">Use saved prompt</summary>
						<div class="mt-3">
							<QuickComparePromptSelect
								{orgId}
								{projectId}
								disabled={submitting}
								text={prompt}
								{templateId}
								{templateName}
								{baseline}
								onapply={(item) => {
									prompt = item.body;
									hasEditedPrompt = true;
									templateId = item.id;
									templateName = item.name;
									templateVersion = item.version ?? null;
									baseline = item.body;
								}}
								onclear={() => {
									templateId = null;
									templateName = null;
									templateVersion = null;
									baseline = null;
									hasEditedPrompt = true;
								}}
								ondraft={(body) => {
									prompt = body;
									hasEditedPrompt = true;
								}}
							/>
						</div>
					</details>
					<section class="card" aria-label="Prompt text">
						<div class="card-body">
							<label class="form-label" for="trial-prompt">Prompt</label>
							<textarea
								id="trial-prompt"
								bind:value={prompt}
								oninput={() => { hasEditedPrompt = true; error = null; }}
								rows="5"
								class="form-input mt-1.5 resize-y"
								placeholder="Ask the models something representative of your scenario."
							></textarea>
							{#if usesPin}
								<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
									From the project's default prompt, {templateName} v{templateVersion}. Editing the text here records this
									comparison as edited.
								</p>
							{:else if project && !pinned}
								<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
									This project has no default prompt, so this run won't be tied to a prompt version.
									<a class="font-medium text-primary hover:underline" href={FIND_ROUTES.projectPrompts(projectId)}>Set a default prompt</a>
								</p>
							{/if}
							<div class="mt-4">
								<AttachmentsInput
									{orgId}
									teamId={activeTeamId}
									value={attachments}
									limits={attachmentLimits}
									onchange={setAttachments}
									disabled={submitting}
									hint="Images or PDF pages. Attaching files shows only models that read images."
								/>
								{#if attachmentNote}<p role="status" class="mt-2 text-xs text-slate-600 dark:text-slate-300">{attachmentNote}</p>{/if}
							</div>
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
					<details class="card p-4" open={Boolean(context || matchName)}>
						<summary class="font-medium">Optional settings</summary>
						<div class="mt-3 space-y-4">
							<div>
								<label class="form-label" for="trial-context">Context (optional)</label>
								<textarea
									id="trial-context"
									bind:value={context}
									rows="3"
									class="form-input mt-1.5 resize-y"
									placeholder="System or retrieved context to include with the prompt."
								></textarea>
							</div>
							<div>
								<label class="form-label" for="match-name">Comparison name (optional)</label>
								<input id="match-name" class="form-input mt-1 w-full" maxlength="100" bind:value={matchName} placeholder="e.g. Support ticket routing" />
							</div>
							<p class="text-sm text-slate-600 dark:text-slate-400">
								Cost projections use the project’s base workload.
								<a class="font-medium text-primary hover:underline" href={FIND_ROUTES.projectSettings(projectId)}>Edit workload</a>
							</p>
						</div>
					</details>
				</div>
			{/snippet}

			{#snippet asideFooter()}
				<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
					<div class="min-w-0 space-y-1">
						<p class="text-sm font-medium" role="status">
							{selectedModelIds.size} {selectedModelIds.size === 1 ? "model" : "models"} selected
							{#if selectedModelIds.size > 0 && estimate?.modelCount === selectedModelIds.size}
								<span class="font-normal text-slate-600 dark:text-slate-400">
									· {estimate.creditsEstimated} credits · balance {estimate.balance}
								</span>
								{#if !estimate.sufficient}
									<span class="text-danger"> · insufficient credits</span>
								{/if}
							{/if}
						</p>
						{#if draftSaved !== null}
							<p class="text-xs text-slate-600 dark:text-slate-400" role="status">
								{draftSaved ? "Draft saved in this browser" : "Draft could not be saved in this browser"}
							</p>
						{/if}
					</div>
					<div class="ml-auto flex flex-wrap items-center justify-end gap-2">
						{#if matchDrafted}
							<button type="button" class="btn btn--ghost text-sm" disabled={submitting} onclick={discardMatchDraft}>
								Discard draft
							</button>
						{:else if !embedded}
							<a href={FIND_ROUTES.projectQuickCompare(projectId)} class="btn btn--ghost text-sm">Cancel</a>
						{/if}
						<button aria-busy={submitting} type="submit" class="btn btn--primary text-sm"
							disabled={!draftReady || !canRunQuickCompare || modelsLoading || submitting}>
							{submitting ? "Starting…" : "Run comparison"}
						</button>
					</div>
				</div>
				{#if error}
					<p class="mt-2 text-sm text-danger" role="alert">{error}</p>
				{:else if runBlocker}
					<p class="mt-2 text-sm text-slate-600 dark:text-slate-400" role="status">{runBlocker}</p>
				{/if}
			{/snippet}
		</BenchmarkModelShortlistEditor>
	</form>
{/snippet}

{#if embedded}
	{@render composer()}
{:else}
	<FindModelsProjectLayout
		{orgId}
		{projectId}
		{activeTeamId}
		{activeTeamName}
		projectName={project?.name}
		projectDescription={project?.description}
	>
		<ProjectTabPanel>
			{@render composer()}
		</ProjectTabPanel>
	</FindModelsProjectLayout>
{/if}
