<script lang="ts">
	import { onMount, tick, untrack } from "svelte";
	import CreditAction from "../shared/CreditAction.svelte";
	import { creditShortfallText, tightestLimitText } from "../../lib/features/billing/workflows/accounts/credit-limit-view";
	import { watchCreditBalance, type LiveCredits } from "../../lib/features/billing/workflows/accounts/credit-balance-events";
	import { z } from "zod";
	import FindModelsProjectLayout from "../find/FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "../find/ProjectTabPanel.svelte";
	import BenchmarkModelShortlistEditor from "../find/BenchmarkModelShortlistEditor.svelte";
	import type { AttachedFile } from "../datasets/CaseFileInput.svelte";
	import MustHavesLine from "./MustHavesLine.svelte";
	import AttachmentsInput from "./AttachmentsInput.svelte";
	import { DEFAULT_ATTACHMENT_LIMITS, type AttachmentLimits } from "../../lib/quick-compare-rules";
	import { modelReadsImages } from "../../lib/model-image-input";
	import ExampleDrawer from "../examples/ExampleDrawer.svelte";
	import QuickComparePromptSelect from "./QuickComparePromptSelect.svelte";
	import QuickCompareScenarioChips from "./QuickCompareScenarioChips.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import { canQuickCompareScenario, modelMakesImages, quickCompareScenarioCategory } from "../../lib/find/quick-compare-scenarios";
	import { listBenchmarkScenarios } from "../../lib/find/scenario-api";
	import type { BenchmarkScenarioSummary } from "../../lib/find/types";
	import { SCORING_CATEGORIES } from "../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
	import { quickComparePromptDraftKey } from "../../lib/find/quick-compare-prompt-return";
	import { FIND_ROUTES, type ProjectMatchResult, type Project } from "../../lib/find";
	import { fetchProject } from "../../lib/find/project-api";
	import { currentApprovalFor } from "../../lib/find/current-model";
	import { fetchWorkloadPlan } from "../../lib/find/workload-plan";
	import { STARTING_WORKLOAD } from "../../lib/find/workload-defaults";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { NO_MUST_HAVES, estimatedRequestUsd, hasMustHaves, type MustHaves } from "../../lib/must-haves";
	import type { ProjectBenchmark } from "../../lib/find/types";
	import { createProjectCreationDraft } from "../../lib/find/project-creation-draft";
	import { fetchActiveInferenceModelsForSelection } from "../../lib/find/inference-model-selection";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import type { SuggestedModel } from "../../lib/find/suggested-models";
	import {
		createQuickCompare,
		fetchQuickCompare,
		fetchQuickCompareEstimateByCount,
		fetchQuickComparePreview,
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
	/** The person picked or removed a model, so suggestions no longer replace the selection. */
	let modelsChosen = $state(false);
	/** Inference ids, best rated first. Null while loading. */
	let ranking = $state<string[] | null>(null);
	let suggestedIds = $state<string[] | null>(null);
	/** The project, the models and the last scenario have loaded or failed, so suggestions won't jump about. */
	let inputsReady = $state(false);
	/** "Add details": saved prompt, files, scenario, context and name. */
	let detailsOpen = $state(false);
	let extraInferenceByCatalogId = $state<Map<string, string>>(new Map());
	let modelsLoading = $state(false);
	let estimate = $state<{
		modelCount: number;
		creditsEstimated: number;
	} | null>(null);
	let credits = $state<LiveCredits | null>(null);
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let examplesOpen = $state(false);
	/** Run was pressed while something was missing, so the run bar says what. */
	let runTried = $state(false);
	let confirmOpen = $state(false);
	/** What the open dialog asks, and what to do on yes. */
	let confirmRequest = $state<{
		title: string;
		body: string;
		confirmLabel: string;
		tone?: "default" | "danger";
		run: () => void;
	} | null>(null);
	let capabilitySeed = $state<{ token: number; filters: string[] } | null>(null);
	let capabilitySeedToken = 0;
	let mustHaves = $state<MustHaves>(NO_MUST_HAVES);
	/** Tokens a request is estimated with, to suggest models under a cost limit. */
	let requestTokens = $state<{ inputTokensPerRequest: number; outputTokensPerRequest: number }>(STARTING_WORKLOAD);
	/** The project's approvals, for the scenario's current model. Empty when the viewer can't see them. */
	let approvals = $state<ProjectBenchmark[]>([]);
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
		mustHaves: z.object({ maxAvgLatencyMs: z.number().positive().nullable(), perRequestUsd: z.number().positive().nullable() }).optional(),
	});
	const draft = $derived(createProjectCreationDraft(
		"quick-compare", { userId, orgId, projectId, teamId: activeTeamId }, draftSchema,
	));

	/** Enough of the ranking to find three models under strict model access lists. */
	const RANKING_SIZE = 200;
	let modelsPromise: Promise<void> | null = null;

	const quickCompareCategory = $derived(deriveQuickCompareCategory(capabilityFilters, quickCompareScenarioCategory(scenarioId)));
	const liveAllowed = $derived(quickCompareCategory.liveAllowed);
	const matchDrafted = $derived(
		hasEditedPrompt || matchName.length > 0 || context.length > 0 || attachments.length > 0 ||
		Object.values(slotValues).some(Boolean) || modelsChosen || capabilityFilters.length > 0 || scenarioChosen || hasMustHaves(mustHaves),
	);

	const scenario = $derived(scenarios.find((item) => item.id === scenarioId) ?? null);
	/** What "Add details" holds, shown while it is closed. */
	const detailFacts = $derived([
		attachments.length > 0 ? `${attachments.length} ${attachments.length === 1 ? "file" : "files"}` : null,
		scenario ? scenario.title : null,
		context.trim() ? "Context" : null,
		matchName.trim() || null,
	].filter(Boolean).join(" · "));

	/** The scenario's own kind of model. Catalog filters don't change it, or they would swap the suggestions. */
	const rankingCategory = $derived(quickCompareScenarioCategory(scenarioId) ?? "text-generation");
	$effect(() => {
		if (!inputsReady) return;
		const category = rankingCategory;
		let cancelled = false;
		ranking = null;
		suggestedIds = null;
		fetchQuickComparePreview(orgId, category, RANKING_SIZE)
			.then((result) => { if (!cancelled) ranking = result.models.map((model) => model.inferenceId); })
			.catch(() => { if (!cancelled) ranking = []; });
		return () => { cancelled = true; };
	});
	const currentModelId = $derived(currentApprovalFor(approvals, scenarioId)?.approvedModel?.modelId ?? null);
	const costLimit = $derived(mustHaves.perRequestUsd);
	/** Speed isn't known before a model has answered, so suggestions only follow the cost limit. */
	const underCostLimit = $derived(costLimit === null ? undefined : (model: RegistryModelForMatch) => {
		const cost = estimatedRequestUsd(model.pricing, requestTokens);
		return cost !== null && cost <= costLimit;
	});
	const suggestLimit = $derived(costLimit === null ? null
		: `Suggestions stay under your cost limit at list price, for ${requestTokens.inputTokensPerRequest.toLocaleString()} input and ${requestTokens.outputTokensPerRequest.toLocaleString()} output tokens a request.`);
	const suggesting = $derived(!modelsChosen && suggestedIds === null);

	function onSuggest(models: SuggestedModel[]) {
		suggestedIds = models.map((model) => model.modelId);
		if (!modelsChosen) selectedModelIds = new Set(suggestedIds);
	}

	function useSuggested() {
		modelsChosen = false;
		selectedModelIds = new Set(suggestedIds ?? []);
	}

	function chooseModels(ids: Set<string>) {
		modelsChosen = true;
		selectedModelIds = ids;
	}

	function selectScenario(id: string | null) {
		scenarioId = id;
		scenarioChosen = true;
	}

	/** Scenario ids in the order the project's comparisons last used them. */
	async function loadRecentScenarios() {
		const matches = await listProjectQuickCompares(orgId, projectId);
		recentScenarioIds = [...new Set(matches.flatMap((match) => (match.scenarioId ? [match.scenarioId] : [])))];
		// Start from the scenario this project used last, unless a draft already chose one.
		const last = matches[0]?.scenarioId ?? null;
		if (!scenarioChosen && canQuickCompareScenario(last)) scenarioId = last;
	}

	async function loadApprovals() {
		approvals = await listProjectBenchmarks(orgId, projectId);
	}

	async function loadRequestTokens() {
		const plan = await fetchWorkloadPlan(orgId, projectId);
		const tokens = plan?.measuredTokens ?? plan?.profile?.scenarios.base;
		if (tokens) requestTokens = tokens;
	}

	const slots = $derived(templateSlots(prompt));
	const pinned = $derived(project?.pinnedPrompt ?? null);
	/** The project has a default prompt, but it couldn't be loaded, so the form starts blank. */
	let defaultUnavailable = $state(false);
	const usesPin = $derived(Boolean(pinned && templateId === pinned.templateId && templateVersion === pinned.version));

	/** Attaching files keeps only selected models that read images, and says what was dropped. */
	function setAttachments(files: AttachedFile[]) {
		attachments = files;
		attachmentNote = null;
		// Suggested models are picked again for the files; only the person's own choice needs a note.
		if (files.length === 0 || !modelsChosen) return;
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
			defaultUnavailable = true;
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

	$effect(() => watchCreditBalance(orgId, (next) => (credits = next), projectId));
	const shortOfCredits = $derived(
		credits && estimate?.modelCount === selectedModelIds.size ? creditShortfallText(credits, estimate.creditsEstimated) : null,
	);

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
			mustHaves = saved.mustHaves ?? NO_MUST_HAVES;
			if (saved.selectedModelIds.length > 0) chooseModels(new Set(saved.selectedModelIds));
			extraInferenceByCatalogId = new Map(saved.extraInference);
			capabilitySeed = { token: ++capabilitySeedToken, filters: saved.capabilityFilters };
		}
		draftReady = true;
		if (prefill) void applyPrefill(prefill, Boolean(saved));
		listBenchmarkScenarios(orgId)
			.then((list) => (scenarios = list))
			.catch(() => (scenarios = []));
		// Each may fail alone: editing goes on without project details, on General, or with ensureModels' error shown.
		void Promise.allSettled([loadProject(), ensureModels(), loadRecentScenarios(), loadApprovals(), loadRequestTokens()]).then(() => (inputsReady = true));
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
			templateName, templateVersion, baseline, slotValues, capabilityFilters, scenarioId, scenarioChosen, mustHaves,
			selectedModelIds: modelsChosen ? [...selectedModelIds] : [],
			extraInference: [...extraInferenceByCatalogId].filter(([id]) => selectedModelIds.has(id)),
		});
	});

	$effect(() => {
		const count = selectedModelIds.size;
		if (!draftReady || count === 0) return;
		void loadEstimate(count);
	});

	function addModel(modelId: string) {
		chooseModels(new Set([...selectedModelIds, modelId]));
	}

	function removeModel(modelId: string) {
		chooseModels(new Set([...selectedModelIds].filter((id) => id !== modelId)));
	}

	function clearModelSelection() {
		chooseModels(new Set());
	}

	function mergeModelSelection(modelIds: string[]) {
		chooseModels(new Set([...selectedModelIds, ...modelIds]));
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

	function askFirst(request: NonNullable<typeof confirmRequest>) {
		confirmRequest = request;
		confirmOpen = true;
	}

	function discardMatchDraft() {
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
	}): Promise<boolean> {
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
		if (ids.size > 0) chooseModels(ids);
		else useSuggested();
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
		const copy = async () => {
			const applied = await applyExample({
				prompt: from.prompt, context: from.context, categoryId: from.categoryId, inferenceIds: source.inferenceIds,
			});
			if (!applied) return;
			mustHaves = from.mustHaves ?? NO_MUST_HAVES;
			attachments = (from.attachments ?? []).map((file) => ({ ...file }));
			if (from.scenarioId) selectScenario(from.scenarioId);
			const label = from.choice?.name ?? from.name ?? "an earlier comparison";
			prefillNote = `Copied from "${label}" with ${source.inferenceIds.length} models selected. Check the selection, then run it.`;
		};
		// Only a draft saved before this page opened is worth asking about; a pinned prompt isn't.
		if (!hadDraft) return copy();
		askFirst({
			title: "Replace your draft?",
			body: "The comparison to copy replaces the prompt and selected models in your draft.",
			confirmLabel: "Replace",
			run: () => void copy(),
		});
	}

	const promptEdited = $derived(Boolean(templateId) && prompt.trim() !== (baseline ?? "").trim());

	/** Selected models an image comparison can't use, such as ones picked before the scenario changed. */
	const notImageModels = $derived(
		quickCompareCategory.categoryId === "text-to-image"
			? allModels.filter((model) => selectedModelIds.has(model._id) && !modelMakesImages(model))
			: [],
	);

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
		if (!canQuickCompareScenario(scenarioId)) return `${scenario?.title ?? "This scenario"} can't be run yet. Choose another scenario.`;
		if (selectedModelIds.size < 2) return "Choose at least two models to compare.";
		if (notImageModels.length > 0) {
			return `${notImageModels.map((model) => model.displayName).join(", ")} can't make images. Remove ${notImageModels.length === 1 ? "it" : "them"} or choose another scenario.`;
		}
		if (!liveAllowed) return "Choose a capability supported by live runs, such as Chat or Text-to-text.";
		if (shortOfCredits) return shortOfCredits;
		return null;
	});

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!draftReady || submitting || modelsLoading || suggesting) return;
		if (runBlocker) {
			runTried = true;
			// The sentence next to the button names the problem; move focus to the field that fixes it.
			if (!prompt.trim()) document.getElementById("trial-prompt")?.focus();
			else if (emptySlot) document.getElementById(`slot-${emptySlot}`)?.focus();
			else if (!canQuickCompareScenario(scenarioId)) {
				detailsOpen = true;
				await tick();
				document.querySelector<HTMLElement>("#quick-compare-scenario .chip")?.focus();
			} else if (selectedModelIds.size < 2 || notImageModels.length > 0 || !liveAllowed) document.getElementById("quick-compare-change-models")?.focus();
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
				...(hasMustHaves(mustHaves) ? { mustHaves } : {}),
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
			<h2 class={embedded ? "section-title" : "page-title"}>{embedded ? "Compare models on your prompt" : "Compare models"}</h2>
			<p class="page-lede">Send one prompt to several models and read their answers side by side.</p>
		</div>
		<button type="button" class="btn text-sm shrink-0" onclick={() => (examplesOpen = true)}>Examples</button>
	</header>
	{#if prefillNote}
		<p role="status" class="notice notice--info mb-4 px-4 py-3 text-sm">{prefillNote}</p>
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
			if (!matchDrafted) return void applyExample(example);
			askFirst({
				title: "Replace this comparison?",
				body: "The example replaces the prompt and the selected models.",
				confirmLabel: "Use example",
				run: () => void applyExample(example),
			});
		}}
	/>
	<ConfirmDialog
		bind:open={confirmOpen}
		title={confirmRequest?.title ?? ""}
		confirmLabel={confirmRequest?.confirmLabel ?? ""}
		tone={confirmRequest?.tone}
		onconfirm={() => {
			confirmOpen = false;
			confirmRequest?.run();
		}}
	>
		{confirmRequest?.body}
	</ConfirmDialog>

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
			{ranking}
			{onSuggest}
			{currentModelId}
			canSuggest={underCostLimit}
			{suggestLimit}
			onUseSuggested={useSuggested}
			onAdd={addModel}
			onRemove={removeModel}
			onClear={clearModelSelection}
			onMergeSelection={mergeModelSelection}
			onExtraRowsChange={handleCollectionRowsChange}
			{capabilitySeed}
			initialDiscovery={scenario?.discovery ?? null}
			onCapabilityFiltersChange={(filters) => {
				capabilityFilters = filters;
			}}
		>
			{#snippet leading()}
				<div class="page-stack">
					<section class="card" aria-label="Prompt">
						<div class="card-body">
							<label class="form-label" for="trial-prompt">Prompt</label>
							<textarea
								id="trial-prompt"
								bind:value={prompt}
								oninput={() => { hasEditedPrompt = true; error = null; }}
								rows="5"
								class="form-input mt-2 resize-y"
								placeholder="Ask the models something representative of your scenario."
							></textarea>
							{#if templateId && templateName}
								<p class="mt-2 text-xs text-ink-subtle">
									{promptEdited ? "Edited from" : "Using"}
									{usesPin ? "the project's default prompt, " : ""}{templateName}{templateVersion ? ` v${templateVersion}` : ""}
									<span aria-hidden="true">·</span>
									<button
										type="button"
										class="link"
										aria-label="Stop using the saved prompt {templateName}"
										onclick={() => {
											templateId = null;
											templateName = null;
											templateVersion = null;
											baseline = null;
											hasEditedPrompt = true;
										}}
									>Clear</button>
								</p>
							{:else if defaultUnavailable}
								<p class="mt-2 text-xs text-ink-subtle">
									The project's default prompt couldn't be loaded, so this starts empty.
									<a class="link" href={FIND_ROUTES.projectPrompts(projectId)}>Check the default</a>
								</p>
							{/if}
							{#if slots.length > 0}
								<section class="mt-4 space-y-3 rounded-card border border-line bg-surface-muted p-4" aria-labelledby="prompt-slots-title">
									<div>
										<h3 id="prompt-slots-title" class="text-sm font-semibold text-ink">Fill the prompt's slots</h3>
										<p class="text-xs text-ink-subtle">
											A dataset test fills these from each case. For this comparison, enter one example.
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
								</section>
							{/if}
						</div>
					</section>
					<details class="card px-[var(--card-inline-padding,1rem)] py-4" bind:open={detailsOpen}>
						<summary class="cursor-pointer text-sm font-medium text-ink-muted hover:text-ink">
							Add details <span class="font-normal text-ink-subtle">{detailFacts || "Saved prompt, files, scenario, context, name. All optional."}</span>
						</summary>
						<div class="mt-4 space-y-5">
							<div>
								<QuickComparePromptSelect
									{orgId}
									{projectId}
									fieldId="trial-prompt"
									disabled={submitting}
									onproblem={() => (detailsOpen = true)}
									text={prompt}
									{templateId}
									onapply={(item) => {
										prompt = item.body;
										hasEditedPrompt = true;
										templateId = item.id;
										templateName = item.name;
										templateVersion = item.version;
										baseline = item.body;
									}}
									ondraft={(body) => {
										prompt = body;
										hasEditedPrompt = true;
									}}
								/>
								{#if project && !pinned && !templateId}
									<p class="mt-1 text-xs text-ink-subtle">
										This project has no default prompt, so this run won't be tied to a prompt version.
										<a class="link" href={FIND_ROUTES.projectPrompts(projectId)}>Set a default prompt</a>
									</p>
								{/if}
							</div>
							<div>
								<AttachmentsInput
									{orgId}
									teamId={activeTeamId}
									value={attachments}
									limits={attachmentLimits}
									onchange={setAttachments}
									disabled={submitting}
									hint="Images or PDF pages. Attaching files shows only models that read images."
								/>
								{#if attachmentNote}<p role="status" class="mt-2 text-xs text-ink-muted">{attachmentNote}</p>{/if}
							</div>
							<div id="quick-compare-scenario">
								<QuickCompareScenarioChips
									{scenarios}
									recentIds={recentScenarioIds}
									selectedId={scenarioId}
									onselect={selectScenario}
									disabled={submitting}
								/>
							</div>
							<div>
								<label class="form-label" for="trial-context">Context</label>
								<textarea
									id="trial-context"
									bind:value={context}
									rows="3"
									class="form-input mt-1.5 resize-y"
									placeholder="System or retrieved context to include with the prompt."
								></textarea>
							</div>
							<div>
								<label class="form-label" for="match-name">Comparison name</label>
								<input id="match-name" class="form-input mt-1 w-full" maxlength="100" bind:value={matchName} placeholder="e.g. Support ticket routing"
									onkeydown={(event) => {
										// Enter in a one-line field would submit the form and start a paid run.
										if (event.key === "Enter") event.preventDefault();
									}} />
							</div>
							<p class="text-sm text-ink-muted">
								Cost projections use the project’s base workload.
								<a class="link" href={FIND_ROUTES.projectSettings(projectId)}>Edit workload</a>
							</p>
						</div>
					</details>
					<MustHavesLine
						limits={mustHaves}
						canEdit={canRunQuickCompare}
						disabled={submitting}
						note={hasMustHaves(mustHaves) ? "Models over them still run and are marked." : null}
						onsave={(next) => { mustHaves = next; }}
					/>
				</div>
			{/snippet}

			{#snippet asideFooter()}
				<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
					<div class="min-w-0">
						<p class="text-sm font-medium text-ink" role="status">
							{#if suggesting && selectedModelIds.size === 0}
								Finding models to suggest…
							{:else}
								{selectedModelIds.size} {selectedModelIds.size === 1 ? "model" : "models"} <span class="max-sm:sr-only">selected</span>
							{/if}
							{#if selectedModelIds.size > 0 && estimate?.modelCount === selectedModelIds.size}
								<span class="font-normal text-ink-muted">
									· {estimate.creditsEstimated} {estimate.creditsEstimated === 1 ? "credit" : "credits"} {#if credits}· {tightestLimitText(credits) ?? `balance ${credits.balance.toLocaleString()}`}{/if}
								</span>
							{/if}
						</p>
						{#if error}
							<p class="text-sm text-danger" role="alert">{error}</p>
						{:else if runBlocker && (matchDrafted || runTried || !canRunQuickCompare)}
							<p class="text-sm text-ink-muted" role="status">{runBlocker} {#if runBlocker === shortOfCredits}<CreditAction {orgId} {projectId} needed={estimate?.creditsEstimated} newTab />{/if}</p>
						{:else if draftSaved !== null}
							<p class="text-xs text-ink-subtle" role="status">
								{draftSaved ? "Draft saved in this browser" : "Draft could not be saved in this browser"}
							</p>
						{/if}
					</div>
					<div class="ml-auto flex items-center justify-end gap-2">
						{#if matchDrafted}
							<button type="button" class="btn btn--ghost text-sm" disabled={submitting} onclick={() => askFirst({
								title: "Discard this comparison?",
								body: "The prompt and selected models will be removed.",
								confirmLabel: "Discard draft",
								tone: "danger",
								run: discardMatchDraft,
							})}>
								Discard draft
							</button>
						{:else if !embedded}
							<a href={FIND_ROUTES.projectQuickCompare(projectId)} class="btn btn--ghost text-sm">Cancel</a>
						{/if}
						<button aria-busy={submitting} type="submit" class="btn btn--primary text-sm"
							disabled={!draftReady || !canRunQuickCompare || modelsLoading || suggesting || submitting}>
							{submitting ? "Starting…" : "Run comparison"}
						</button>
					</div>
				</div>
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
