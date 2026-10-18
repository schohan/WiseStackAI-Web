<script lang="ts">
	import SampleDatasetGallery from "../datasets/SampleDatasetGallery.svelte";
	import DatasetImportSlideOver from "../datasets/DatasetImportSlideOver.svelte";
	import JourneySelectionsSummary from "../find/JourneySelectionsSummary.svelte";
	import type { JourneySelectionRow } from "../find/JourneySelectionsSummary.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import { formatModelSelectionLabel } from "../../lib/find/journey-selections";
	import { buildDatasetsHref, currentReturnPath } from "../../lib/navigation/return-to";
	import {
		fetchCollectionEvalModels,
		listModelCollections,
		type ModelCollectionSummary,
	} from "../../lib/registry/model-collection-api";
	import {
		fetchActiveInferenceModelsForSelection,
	} from "../../lib/find/inference-model-selection";
	import {
		pollEvaluationUntilDone,
		progressPercent,
	} from "../../lib/evaluation-poll";
	import type { EvaluationStatus } from "../../lib/features/evaluations/workflows/runs/evaluation.schema";

	interface Team {
		_id: string;
		name: string;
	}

	interface EvaluationScenario {
		id: string;
		title: string;
		category: string;
		description: string;
		evalMetrics: string[];
		goldenDatasetRequirements?: string;
		typicalUseCases: string[];
	}

	interface Model {
		_id: string;
		displayName: string;
		identifier: string;
		provider: { name: string };
		pricing?: { input1kTokens: number; output1kTokens: number };
		latency?: { p50?: number | null };
		compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean };
	}

	interface Dataset {
		_id: string;
		name: string;
		currentVersion: number;
		versions: Array<{ version: number; sampleCount: number }>;
		teamId: string;
		isSample?: boolean;
		sampleId?: string;
	}

	interface Props {
		orgId: string;
		teams: Team[];
		canCreateDataset?: boolean;
		/** Pre-selected from workspace model selection (API or URL). */
		initialModelIds?: string[];
		/** Workspace team (Find journey). */
		initialTeamId?: string | null;
		/** Linked golden dataset from workspace or return URL. */
		initialDatasetId?: string;
		initialDatasetVersion?: number;
		/** Pre-fill models from a saved registry collection. */
		initialCollectionId?: string;
		oncomplete: () => void;
		oncancel: () => void;
		cancelLabel?: string;
	}

	let {
		orgId,
		teams,
		canCreateDataset = false,
		initialModelIds = [],
		initialTeamId = null,
		initialDatasetId = "",
		initialDatasetVersion = 0,
		initialCollectionId = "",
		oncomplete,
		oncancel,
		cancelLabel = "",
	}: Props = $props();

	const steps = [
		"Scenario",
		"Dataset",
		"Models",
		"Settings",
		"Execution",
		"Results",
		"Recommendation",
	];

	const journeySteps = ["Dataset", "Models", "Settings", "Execution", "Results", "Recommendation"];

	let step = $state(1);

	let scenarios = $state<EvaluationScenario[]>([]);
	let scenariosLoading = $state(true);
	let scenarioSearch = $state("");
	let selectedScenarioId = $state("");

	let selectedTeamId = $state("");
	let name = $state("");
	let description = $state("");

	let datasets = $state<Dataset[]>([]);
	let datasetsLoading = $state(false);
	let selectedDatasetId = $state("");
	let selectedDatasetVersion = $state(0);

	let models = $state<Model[]>([]);
	let modelsLoading = $state(false);
	let selectedModelIds = $state<Set<string>>(new Set());

	let runMode = $state<"full" | "sample">("full");
	let evaluationPreset = $state<"performance" | "cost" | "balanced">("balanced");
	let enableConfidenceScoring = $state(true);
	let trackLatencyBreakdown = $state(true);
	let storeRawOutputs = $state(true);
	let selectedMetrics = $state<Set<string>>(new Set());
	let runsPerSample = $state(1);
	let temperature = $state<number | undefined>(undefined);

	let submitting = $state(false);
	let submitError = $state<string | null>(null);
	let createdEvaluationId = $state<string | null>(null);
	let linkedPresetId = $state("");
	let journeyModelIds = $state<string[]>([]);
	let pendingDatasetId = $state("");
	let journeyContextReady = $state(false);
	let showDatasetImport = $state(false);
	let linkedCollectionId = $state("");
	let collectionPrefillName = $state("");
	let collectionsForPicker = $state<ModelCollectionSummary[]>([]);
	let collectionPickerId = $state("");
	let collectionPickerLoading = $state(false);

	const isJourneyEmbed = $derived(Boolean(linkedPresetId));
	const hasCollectionPrefill = $derived(Boolean(linkedCollectionId && collectionPrefillName));

	const visibleSteps = $derived(isJourneyEmbed ? journeySteps : steps);

	/** Maps internal step (1–7) to label index for journey progress bar. */
	const progressStepIndex = $derived.by(() => {
		if (!isJourneyEmbed) return step - 1;
		if (step <= 1) return 0;
		if (step <= 4) return step - 1;
		return Math.min(step - 1, journeySteps.length - 1);
	});

	const hasJourneyModelSelection = $derived(
		journeyModelIds.length > 0 && selectedModelIds.size > 0,
	);

	let filteredScenarios = $derived(
		scenarios.filter((scenario) => {
			const query = scenarioSearch.trim().toLowerCase();
			return (
				!query ||
				scenario.title.toLowerCase().includes(query) ||
				scenario.category.toLowerCase().includes(query) ||
				scenario.description.toLowerCase().includes(query)
			);
		}),
	);

	let selectedScenario = $derived(
		scenarios.find((scenario) => scenario.id === selectedScenarioId) ?? null,
	);

	let selectedDataset = $derived(
		datasets.find((dataset) => dataset._id === selectedDatasetId) ?? null,
	);

	let selectedSampleCount = $derived.by(() => {
		const version = selectedDataset?.versions.find(
			(item) => item.version === selectedDatasetVersion,
		);
		return version?.sampleCount ?? 0;
	});

	let estimatedCalls = $derived(
		selectedModelIds.size * selectedSampleCount * runsPerSample,
	);

	let estimatedCredits = $derived(
		selectedModelIds.size * selectedSampleCount,
	);

	type WizardRequirement = { step: number; message: string };

	function getWizardRequirements(): WizardRequirement[] {
		const reqs: WizardRequirement[] = [];
		if (!selectedScenarioId) {
			reqs.push({ step: 1, message: "Select a scenario" });
		}
		if (!selectedTeamId) {
			reqs.push({ step: 1, message: "Select a team" });
		}
		if (!name.trim()) {
			reqs.push({ step: 1, message: "Enter an evaluation name" });
		}
		if (!selectedDatasetId || selectedDatasetVersion <= 0) {
			reqs.push({ step: 2, message: "Select a golden dataset" });
		}
		if (selectedModelIds.size === 0) {
			reqs.push({ step: 3, message: "Select at least one model" });
		}
		if (selectedMetrics.size === 0) {
			reqs.push({ step: 4, message: "Select at least one metric" });
		}
		if (runsPerSample < 1) {
			reqs.push({ step: 4, message: "Runs per sample must be at least 1" });
		}
		return reqs;
	}

	function canAdvanceFrom(currentStep: number): boolean {
		return !getWizardRequirements().some((req) => req.step <= currentStep);
	}

	function firstBlockedStep(): number | null {
		const reqs = getWizardRequirements();
		if (reqs.length === 0) return null;
		return Math.min(...reqs.map((req) => req.step));
	}

	let canContinue = $derived(canAdvanceFrom(step));

	let continueBlockerMessage = $derived.by(() => {
		const blocking = getWizardRequirements().filter((req) => req.step <= step);
		return blocking[0]?.message ?? "";
	});

	const journeySelectionRows = $derived.by((): JourneySelectionRow[] => {
		if (!linkedPresetId) return [];
		const rows: JourneySelectionRow[] = [];
		if (selectedScenario) {
			rows.push({ key: "scenario", label: "Scenario", value: selectedScenario.title });
		}
		if (selectedModelIds.size > 0) {
			const matchLabels = models
				.filter((m) => selectedModelIds.has(m._id))
				.map((m) => ({ modelId: m._id, modelName: m.displayName }));
			rows.push({
				key: "models",
				label: "Selected models",
				value: formatModelSelectionLabel(
					Array.from(selectedModelIds),
					matchLabels,
				),
			});
		}
		if (selectedDataset) {
			rows.push({
				key: "dataset",
				label: "Golden dataset",
				value: `${selectedDataset.name} (v${selectedDatasetVersion})`,
			});
		} else if (step >= 2 && step <= 4) {
			rows.push({
				key: "dataset",
				label: "Golden dataset",
				value: null,
				pending: true,
			});
		}
		return rows;
	});

	function readJourneySearchParams() {
		const params = new URLSearchParams(window.location.search);
		linkedPresetId = params.get("presetId") ?? "";
		pendingDatasetId = params.get("datasetId") ?? initialDatasetId;
		const requestedScenario = params.get("scenarioId");
		const modelIdsParam = params.get("modelIds");
		const fromUrl = modelIdsParam
			? modelIdsParam.split(",").map((id) => id.trim()).filter(Boolean)
			: [];
		const merged = [...new Set([...fromUrl, ...initialModelIds])];
		journeyModelIds = merged;
		linkedCollectionId = params.get("collectionId") ?? initialCollectionId ?? "";
		return requestedScenario;
	}

	async function loadCollectionsForPicker() {
		if (!selectedTeamId) {
			collectionsForPicker = [];
			return;
		}
		try {
			collectionsForPicker = await listModelCollections(orgId, selectedTeamId);
		} catch {
			collectionsForPicker = [];
		}
	}

	async function applyCollectionToWizard(collectionId: string) {
		if (!collectionId) return;
		collectionPickerLoading = true;
		try {
			const data = await fetchCollectionEvalModels(orgId, collectionId);
			linkedCollectionId = collectionId;
			collectionPrefillName = data.collection.name;
			journeyModelIds = data.modelIds;
			applyJourneyModelSelection();
		} finally {
			collectionPickerLoading = false;
		}
	}

	async function loadLinkedCollection() {
		if (!linkedCollectionId) return;
		await applyCollectionToWizard(linkedCollectionId);
	}

	function initJourneyContext() {
		if (typeof window === "undefined") return null;
		const requestedScenario = readJourneySearchParams();
		journeyContextReady = true;
		return requestedScenario;
	}

	function datasetsFlowHref(view?: "upload" | "samples") {
		return buildDatasetsHref({
			returnTo: currentReturnPath(),
			view,
			teamId: selectedTeamId || undefined,
		});
	}

	function applyPendingDatasetSelection() {
		if (!pendingDatasetId) return;
		const match = datasets.find((dataset) => dataset._id === pendingDatasetId);
		if (match) {
			const version =
				initialDatasetVersion > 0 &&
				match.versions.some((v) => v.version === initialDatasetVersion)
					? initialDatasetVersion
					: undefined;
			selectDataset(match, version);
			pendingDatasetId = "";
		}
	}

	async function resolvePendingDatasetById() {
		if (!pendingDatasetId || selectedDatasetId === pendingDatasetId) return;
		applyPendingDatasetSelection();
		if (!pendingDatasetId) return;

		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${pendingDatasetId}`);
			if (!res.ok) return;
			const data = (await res.json()) as { dataset: Dataset };
			const dataset = data.dataset;
			if (!dataset?._id) return;

			if (dataset.teamId && teams.some((t) => t._id === dataset.teamId)) {
				selectedTeamId = dataset.teamId;
			}
			if (!datasets.some((d) => d._id === dataset._id)) {
				datasets = [...datasets, dataset];
			}
			const version =
				initialDatasetVersion > 0 &&
				dataset.versions.some((v) => v.version === initialDatasetVersion)
					? initialDatasetVersion
					: undefined;
			selectDataset(dataset, version);
			pendingDatasetId = "";
		} catch {
			// Leave pending; user can pick manually on step 2
		}
	}

	function applyJourneyModelSelection() {
		if (journeyModelIds.length === 0 || models.length === 0) return;
		const valid = journeyModelIds.filter((id) => models.some((m) => m._id === id));
		if (valid.length > 0) {
			selectedModelIds = new Set(valid);
		}
	}

	async function fetchScenarios(requestedScenario: string | null) {
		scenariosLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/evaluation-scenarios`);
			if (res.ok) {
				const data = (await res.json()) as { scenarios: EvaluationScenario[] };
				scenarios = data.scenarios;
				const scenarioId =
					data.scenarios.find((scenario) => scenario.id === requestedScenario)?.id ??
					data.scenarios[0]?.id ??
					"";
				if (scenarioId) {
					applyScenarioSelection(scenarioId);
				}
				if (
					linkedPresetId &&
					requestedScenario &&
					journeyModelIds.length > 0 &&
					canAdvanceFrom(1)
				) {
					step = 2;
					void fetchDatasets();
				}
			}
		} finally {
			scenariosLoading = false;
		}
	}

	async function fetchModels() {
		modelsLoading = true;
		try {
			const registryModels = await fetchActiveInferenceModelsForSelection();
			models = registryModels.map((model) => ({
				_id: model._id,
				displayName: model.displayName,
				identifier: model.identifier,
				provider: model.provider,
				pricing: model.pricing
					? {
							input1kTokens: model.pricing.input1kTokens,
							output1kTokens: model.pricing.output1kTokens,
						}
					: undefined,
			}));
			applyJourneyModelSelection();
		} finally {
			modelsLoading = false;
		}
	}

	async function fetchDatasets() {
		if (!selectedTeamId) return;
		datasetsLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets?teamId=${selectedTeamId}`);
			if (res.ok) {
				const data = (await res.json()) as { datasets: Dataset[] };
				datasets = data.datasets;
				applyPendingDatasetSelection();
				if (pendingDatasetId) {
					await resolvePendingDatasetById();
				}
			}
		} finally {
			datasetsLoading = false;
		}
	}

	function applyScenarioSelection(id: string) {
		selectedScenarioId = id;
		const scenario = scenarios.find((item) => item.id === id);
		if (!scenario) return;
		selectedMetrics = new Set(scenario.evalMetrics ?? []);
		if (!name.trim()) {
			name = `${scenario.title} Evaluation`;
		}
	}

	function selectScenario(id: string) {
		applyScenarioSelection(id);
	}

	function selectDataset(dataset: Dataset, version?: number) {
		selectedDatasetId = dataset._id;
		selectedDatasetVersion = version ?? dataset.currentVersion;
	}

	async function handleSampleImported(imported: Dataset) {
		await fetchDatasets();
		selectDataset(imported);
	}

	function toggleModel(modelId: string) {
		const next = new Set(selectedModelIds);
		if (next.has(modelId)) next.delete(modelId);
		else next.add(modelId);
		selectedModelIds = next;
	}

	function toggleMetric(metric: string) {
		const next = new Set(selectedMetrics);
		if (next.has(metric)) next.delete(metric);
		else next.add(metric);
		selectedMetrics = next;
	}

	function nextStep() {
		if (!canAdvanceFrom(step)) return;
		if (step === 1) void fetchDatasets();
		if (step === 2 && journeyModelIds.length > 0) {
			applyJourneyModelSelection();
			if (selectedModelIds.size > 0 && canAdvanceFrom(3)) {
				step = 4;
				return;
			}
		}
		step = Math.min(steps.length, step + 1);
	}

	function prevStep() {
		if (isJourneyEmbed && step === 2) {
			oncancel();
			return;
		}
		step = Math.max(1, step - 1);
	}

	let runStatus = $state<EvaluationStatus | null>(null);
	let runProgressPct = $state<number | null>(null);

	async function runEvaluation() {
		const blockedAt = firstBlockedStep();
		if (blockedAt !== null) {
			step = blockedAt;
			submitError =
				getWizardRequirements().find((req) => req.step === blockedAt)?.message ??
				"Complete all required fields before running.";
			return;
		}

		submitting = true;
		submitError = null;
		runStatus = null;
		runProgressPct = null;
		try {
			step = 5;
			const createRes = await fetch(`/api/orgs/${orgId}/evaluations`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: name.trim(),
					description: description.trim() || undefined,
					teamId: selectedTeamId,
					presetId: linkedPresetId || undefined,
					scenarioId: selectedScenarioId,
					datasetId: selectedDatasetId,
					datasetVersion: selectedDatasetVersion,
					modelIds: Array.from(selectedModelIds),
					runMode,
					evaluationPreset,
					options: {
						enableConfidenceScoring,
						trackLatencyBreakdown,
						storeRawOutputs,
					},
					config: {
						metrics: Array.from(selectedMetrics),
						runsPerSample,
						temperature,
					},
				}),
			});
			if (!createRes.ok) {
				const data = (await createRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to create evaluation");
			}

			const evaluation = (await createRes.json()) as { _id: string };
			createdEvaluationId = evaluation._id;

			const runRes = await fetch(
				`/api/orgs/${orgId}/evaluations/${evaluation._id}/run`,
				{ method: "POST" },
			);
			const payload = (await runRes.json().catch(() => ({}))) as Record<string, unknown>;
			if (!runRes.ok) {
				const code = payload.code ? ` (${String(payload.code)})` : "";
				throw new Error(
					String(payload.error ?? "Failed to run evaluation") + code,
				);
			}
			if (runRes.status !== 202) {
				throw new Error("Expected evaluation run to be accepted (202)");
			}

			const terminal = await pollEvaluationUntilDone(orgId, evaluation._id, {
				intervalMs: 1200,
				maxAttempts: 90,
				onTick: (ev) => {
					runStatus = ev.status as EvaluationStatus;
					runProgressPct = progressPercent(
						ev.progress as { completed: number; total: number } | undefined,
					);
				},
			});
			if (terminal.status === "failed" || terminal.status === "cancelled") {
				throw new Error(`Evaluation ${terminal.status}`);
			}
			step = 6;
		} catch (err) {
			submitError = err instanceof Error ? err.message : "Failed to run evaluation";
		} finally {
			submitting = false;
		}
	}

	function viewResults() {
		if (createdEvaluationId) {
			window.location.href = FIND_ROUTES.evaluationResults(
				createdEvaluationId,
				linkedPresetId || undefined,
			);
			return;
		}
		oncomplete();
	}

	$effect(() => {
		const requestedScenario = initJourneyContext();
		void fetchScenarios(requestedScenario);
		void fetchModels();
		if (linkedCollectionId) {
			void loadLinkedCollection();
		}
	});

	$effect(() => {
		if (step === 3 && selectedTeamId) {
			void loadCollectionsForPicker();
		}
	});

	$effect(() => {
		if (!journeyContextReady || models.length === 0 || journeyModelIds.length === 0) return;
		applyJourneyModelSelection();
	});

	$effect(() => {
		if (selectedScenario && selectedMetrics.size === 0) {
			selectedMetrics = new Set(selectedScenario.evalMetrics);
		}
	});

	$effect(() => {
		if (selectedScenarioId && scenarios.length > 0 && !name.trim()) {
			const scenario = scenarios.find((item) => item.id === selectedScenarioId);
			if (scenario) {
				name = `${scenario.title} Evaluation`;
			}
		}
	});

	$effect(() => {
		if (initialTeamId && teams.some((t) => t._id === initialTeamId) && !selectedTeamId) {
			selectedTeamId = initialTeamId;
		}
	});

	$effect(() => {
		if (!selectedTeamId && teams.length === 1) {
			selectedTeamId = teams[0]._id;
		}
	});

	$effect(() => {
		if (selectedTeamId && (step === 2 || (pendingDatasetId && !selectedDatasetId))) {
			void fetchDatasets();
		}
	});

	$effect(() => {
		if (pendingDatasetId && !selectedDatasetId) {
			void resolvePendingDatasetById();
		}
	});
</script>

<div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="flex items-center justify-between mb-6">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
				{isJourneyEmbed ? "Evaluate on your data" : "Run an Evaluation"}
			</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				{#if isJourneyEmbed}
					Proof step for your scenario workspace — evaluation results stay linked to your model selection.
				{:else}
					Step {step} of {steps.length}: {steps[step - 1]}
				{/if}
			</p>
		</div>
		<button class="btn btn--secondary" onclick={oncancel}>
			{cancelLabel || (isJourneyEmbed ? "Back to models" : "Cancel")}
		</button>
	</div>

	<div class="flex items-center gap-2 mb-8">
		{#each visibleSteps as label, index (label)}
			<div class="flex-1" title={label}>
				<div
					class="h-1.5 rounded-full {index <= progressStepIndex
						? 'bg-brand-600'
						: 'bg-slate-200 dark:bg-gray-700'}"
				></div>
			</div>
		{/each}
	</div>

	{#if linkedPresetId && journeySelectionRows.length > 0 && step <= 4}
		<JourneySelectionsSummary rows={journeySelectionRows} />
	{/if}

	{#if step === 1 && isJourneyEmbed}
		<div class="space-y-4">
			<div class="card p-4 border-primary/20 bg-primary/5 dark:bg-primary/10">
				<p class="text-sm text-slate-700 dark:text-slate-300">
					Scenario and models come from your workspace model selection. Name this evaluation run — it will appear
					under Evaluations for this scenario.
				</p>
			</div>
			<div class="grid gap-4 sm:grid-cols-2">
				<div class="form-group">
					<label class="form-label" for="evaluation-name-journey">Evaluation name <span class="text-danger">*</span></label>
					<input
						id="evaluation-name-journey"
						class="form-input"
						bind:value={name}
						placeholder="PII model comparison"
						required
					/>
				</div>
				<div class="form-group">
					<label class="form-label" for="evaluation-team-journey">Team <span class="text-danger">*</span></label>
					<select id="evaluation-team-journey" class="form-input" bind:value={selectedTeamId} required>
						<option value="">Select a team</option>
						{#each teams as team (team._id)}
							<option value={team._id}>{team.name}</option>
						{/each}
					</select>
				</div>
			</div>
			<div class="form-group">
				<label class="form-label" for="evaluation-description-journey">Description</label>
				<textarea
					id="evaluation-description-journey"
					class="form-input"
					rows="2"
					bind:value={description}
					placeholder="Optional note for your team"
				></textarea>
			</div>
		</div>
	{:else if step === 1}
		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
			<div class="space-y-4">
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="form-group">
						<label class="form-label" for="evaluation-name">Evaluation name <span class="text-danger">*</span></label>
						<input
							id="evaluation-name"
							class="form-input"
							bind:value={name}
							placeholder="PII model comparison"
							required
						/>
					</div>
					<div class="form-group">
						<label class="form-label" for="evaluation-team">Team <span class="text-danger">*</span></label>
						<select id="evaluation-team" class="form-input" bind:value={selectedTeamId} required>
							<option value="">Select a team</option>
							{#each teams as team (team._id)}
								<option value={team._id}>{team.name}</option>
							{/each}
						</select>
					</div>
				</div>
				<div class="form-group">
					<label class="form-label" for="evaluation-description">Description</label>
					<textarea id="evaluation-description" class="form-input" rows="2" bind:value={description} placeholder="What decision should this run support?"></textarea>
				</div>

				<input class="form-input" type="search" placeholder="Search scenarios" bind:value={scenarioSearch} />

				{#if scenariosLoading}
					<div class="card p-6 text-sm text-slate-500">Loading scenarios...</div>
				{:else}
					<div class="grid gap-3 sm:grid-cols-2">
						{#each filteredScenarios as scenario (scenario.id)}
							<button
								class="card p-4 text-left transition-all {selectedScenarioId === scenario.id ? 'ring-2 ring-primary bg-primary/5' : 'hover:shadow-sm'}"
								onclick={() => selectScenario(scenario.id)}
							>
								<p class="text-sm font-semibold text-slate-900 dark:text-white">{scenario.title}</p>
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{scenario.category}</p>
								<p class="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-2">{scenario.description}</p>
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<aside class="card p-5 h-fit">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-2">Scenario Preview</h2>
				{#if selectedScenario}
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">{selectedScenario.description}</p>
					<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Required dataset</p>
					<p class="text-sm text-slate-700 dark:text-slate-300 mb-4">{selectedScenario.goldenDatasetRequirements ?? "Input and expected output samples."}</p>
					<div class="flex flex-wrap gap-1.5">
						{#each selectedScenario.evalMetrics as metric (metric)}
							<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">{metric}</span>
						{/each}
					</div>
				{:else}
					<p class="text-sm text-slate-500 dark:text-slate-400">Select a scenario to preview requirements.</p>
				{/if}
			</aside>
		</div>
	{:else if step === 2}
		<div class="space-y-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Attach Golden Dataset</h2>
				<div class="flex flex-wrap gap-2">
					<button
						type="button"
						class="btn btn--primary text-sm"
						disabled={!selectedTeamId}
						onclick={() => (showDatasetImport = true)}
					>
						Upload or import
					</button>
					<a href={datasetsFlowHref()} class="btn btn--ghost text-sm">Open dataset library</a>
				</div>
			</div>
			{#if !selectedTeamId}
				<p class="text-sm text-amber-700 dark:text-amber-300" role="status">
					Select a team on step 1 before uploading a dataset.
				</p>
			{/if}
			{#if datasetsLoading}
				<div class="card p-6 text-sm text-slate-500">Loading datasets...</div>
			{:else if datasets.length === 0}
				<div class="space-y-6">
					<div class="card p-6 text-center">
						<p class="text-sm text-slate-500 dark:text-slate-400 mb-3">
							No datasets for this team yet. Import a curated sample for <strong class="text-slate-800 dark:text-slate-200">{selectedScenario?.title ?? "this scenario"}</strong> or upload your own.
						</p>
						<div class="flex flex-wrap gap-2 justify-center">
							<button
								type="button"
								class="btn btn--primary text-sm"
								disabled={!selectedTeamId}
								onclick={() => (showDatasetImport = true)}
							>
								Upload or import dataset
							</button>
							<a href={datasetsFlowHref()} class="btn btn--secondary text-sm">Open dataset library</a>
						</div>
					</div>
					<SampleDatasetGallery
						{orgId}
						{teams}
						canCreate={canCreateDataset}
						scenarioIdFilter={selectedScenarioId}
						importTeamId={selectedTeamId}
						onimported={handleSampleImported}
					/>
				</div>
			{:else}
				<div class="space-y-3">
					{#each datasets as dataset (dataset._id)}
						<button
							class="card p-4 w-full text-left transition-all {selectedDatasetId === dataset._id ? 'ring-2 ring-primary bg-primary/5' : 'hover:shadow-sm'}"
							onclick={() => selectDataset(dataset)}
						>
							<p class="text-sm font-semibold text-slate-900 dark:text-white">{dataset.name}</p>
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
								v{dataset.currentVersion} - {dataset.versions.find((v) => v.version === dataset.currentVersion)?.sampleCount ?? 0} records
							</p>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{:else if step === 3}
		<div class="space-y-4">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Select Models / Providers</h2>

			<div class="card p-4 bg-slate-50/80 dark:bg-gray-900/40">
				<p class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
					Load from a saved collection
				</p>
				<div class="flex flex-col sm:flex-row gap-2 sm:items-end">
					<div class="form-group flex-1 mb-0">
						<label for="collection-picker" class="form-label text-xs">Collection</label>
						<select
							id="collection-picker"
							class="form-input text-sm"
							bind:value={collectionPickerId}
							disabled={collectionPickerLoading || !selectedTeamId}
						>
							<option value="">Choose a collection</option>
							{#each collectionsForPicker as col (col._id)}
								<option value={col._id}>{col.name} ({col.inferenceIds.length} models)</option>
							{/each}
						</select>
					</div>
					<button
						type="button"
						class="btn btn--secondary text-sm shrink-0"
						disabled={!collectionPickerId || collectionPickerLoading}
						onclick={() => applyCollectionToWizard(collectionPickerId)}
					>
						{collectionPickerLoading ? "Loading…" : "Apply collection"}
					</button>
					<a href={REGISTRY_ROUTES.collections()} class="btn btn--ghost text-sm shrink-0">Manage</a>
				</div>
			</div>

			{#if hasCollectionPrefill}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Using {selectedModelIds.size} model{selectedModelIds.size === 1 ? "" : "s"} from collection
					<strong class="font-medium text-slate-800 dark:text-slate-200">{collectionPrefillName}</strong>.
					Adjust below if needed.
				</p>
			{:else if hasJourneyModelSelection}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Using {selectedModelIds.size} model{selectedModelIds.size === 1 ? "" : "s"} from your workspace selection. Adjust below if needed.
				</p>
			{/if}
			{#if modelsLoading}
				<div class="card p-6 text-sm text-slate-500">Loading models...</div>
			{:else}
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{#each models as model (model._id)}
						{@const selected = selectedModelIds.has(model._id)}
						<button
							class="card p-4 text-left transition-all {selected ? 'ring-2 ring-primary bg-primary/5' : 'hover:shadow-sm'}"
							onclick={() => toggleModel(model._id)}
						>
							<p class="text-sm font-semibold text-slate-900 dark:text-white">{model.displayName}</p>
							<p class="text-xs text-slate-500 dark:text-slate-400">{model.provider.name}</p>
							<div class="mt-3 text-xs text-slate-500 dark:text-slate-400">
								{#if model.pricing}
									<span>${(model.pricing.input1kTokens + model.pricing.output1kTokens).toFixed(4)}/1K tokens</span>
								{/if}
								{#if model.latency?.p50}
									<span> - p50 {model.latency.p50}ms</span>
								{/if}
							</div>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{:else if step === 4}
		<div class="space-y-6">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Evaluation Settings</h2>
			<div class="grid gap-4 sm:grid-cols-2">
				<div class="card p-4">
					<p class="text-sm font-medium text-slate-900 dark:text-white mb-3">Run Mode</p>
					<label class="flex items-center gap-2 text-sm mb-2"><input type="radio" bind:group={runMode} value="full" /> Full Dataset</label>
					<label class="flex items-center gap-2 text-sm"><input type="radio" bind:group={runMode} value="sample" /> Sample (fast preview)</label>
				</div>
				<div class="card p-4">
					<p class="text-sm font-medium text-slate-900 dark:text-white mb-3">Evaluation Preset</p>
					<label class="flex items-center gap-2 text-sm mb-2"><input type="radio" bind:group={evaluationPreset} value="performance" /> Performance First</label>
					<label class="flex items-center gap-2 text-sm mb-2"><input type="radio" bind:group={evaluationPreset} value="cost" /> Cost Optimized</label>
					<label class="flex items-center gap-2 text-sm"><input type="radio" bind:group={evaluationPreset} value="balanced" /> Balanced</label>
				</div>
			</div>
			<div>
				<p class="text-sm font-medium text-slate-900 dark:text-white mb-3">Metrics</p>
				<div class="flex flex-wrap gap-2">
					{#each selectedScenario?.evalMetrics ?? [] as metric (metric)}
						<button
							class="badge {selectedMetrics.has(metric) ? 'badge--info' : 'bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300'}"
							onclick={() => toggleMetric(metric)}
						>
							{metric}
						</button>
					{/each}
				</div>
			</div>
			<div class="grid gap-4 sm:grid-cols-2">
				<div class="form-group">
					<label for="runs-per-sample" class="form-label">Runs Per Sample</label>
					<input id="runs-per-sample" type="number" class="form-input" min="1" max="10" bind:value={runsPerSample} />
				</div>
				<div class="form-group">
					<label for="temperature" class="form-label">Temperature</label>
					<input id="temperature" type="number" class="form-input" min="0" max="2" step="0.1" bind:value={temperature} />
				</div>
			</div>
			<div class="card p-4 space-y-2">
				<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={enableConfidenceScoring} /> Enable confidence scoring</label>
				<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={trackLatencyBreakdown} /> Track latency breakdown</label>
				<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={storeRawOutputs} /> Store raw outputs</label>
			</div>
		</div>
	{:else if step === 5}
		<div class="card p-8 text-center">
			{#if submitting}
				<div class="mx-auto w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin mb-4"></div>
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">Running Evaluation</h2>
				<p class="text-sm text-slate-500 dark:text-slate-400">
					{#if runStatus === "queued"}
						Job queued on the evaluation service…
					{:else}
						Generating model outputs, scores, and recommendations.
					{/if}
				</p>
				{#if runProgressPct != null}
					<div class="mt-4 max-w-xs mx-auto">
						<div class="h-2 rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden">
							<div
								class="h-full bg-primary transition-all duration-300"
								style="width: {runProgressPct}%"
							></div>
						</div>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{runProgressPct}%</p>
					</div>
				{/if}
			{:else if submitError}
				<h2 class="text-lg font-semibold text-danger mb-2">Evaluation failed</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">{submitError}</p>
				<button class="btn btn--secondary" onclick={() => (step = firstBlockedStep() ?? 4)}>
					Fix and retry
				</button>
			{/if}
		</div>
	{:else if step === 6}
		<div class="card p-8 text-center">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">Results Ready</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				Compared {selectedModelIds.size} models across {selectedSampleCount} records.
			</p>
			<button class="btn btn--primary" onclick={() => (step = 7)}>Review Recommendation</button>
		</div>
	{:else if step === 7}
		<div class="card p-8 text-center">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">Recommendation Generated</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				The results dashboard includes the performance, budget, and balanced model picks with rationale.
			</p>
			<button class="btn btn--primary" onclick={viewResults}>Open Results Dashboard</button>
		</div>
	{/if}

	{#if step <= 4}
		<div class="mt-8 space-y-3">
			{#if !canContinue && continueBlockerMessage}
				<p class="text-sm text-amber-700 dark:text-amber-300 text-right" role="status">
					{continueBlockerMessage}
				</p>
			{/if}
			<div class="flex items-center justify-between">
				<button
					class="btn btn--secondary"
					disabled={step === 1 && !isJourneyEmbed}
					onclick={prevStep}
				>
					{isJourneyEmbed && step === 2 ? "Back to models" : "Back"}
				</button>
				<div class="text-sm text-slate-500 dark:text-slate-400">
					Est. {estimatedCalls.toLocaleString()} calls - {estimatedCredits.toLocaleString()} credits
				</div>
				{#if step < 4}
					<button class="btn btn--primary" disabled={!canContinue} onclick={nextStep}>Next</button>
				{:else}
					<button class="btn btn--primary" disabled={!canContinue || submitting} onclick={runEvaluation}>
						Run Evaluation
					</button>
				{/if}
			</div>
		</div>
	{/if}

	{#if showDatasetImport}
		<DatasetImportSlideOver
			{orgId}
			{teams}
			canCreate={canCreateDataset}
			importTeamId={selectedTeamId}
			scenarioId={selectedScenarioId}
			onimported={handleSampleImported}
			onclose={() => (showDatasetImport = false)}
		/>
	{/if}
</div>