<script lang="ts">
	import EvaluationCreationStepper from "./EvaluationCreationStepper.svelte";
	import ScenarioFilterSelect from "./ScenarioFilterSelect.svelte";
	import EvaluationModelShortlistEditor from "./EvaluationModelShortlistEditor.svelte";
	import EvaluationResultsDashboard from "../evaluations/EvaluationResultsDashboard.svelte";
	import SampleDatasetGallery from "../datasets/SampleDatasetGallery.svelte";
	import DatasetImportSlideOver from "../datasets/DatasetImportSlideOver.svelte";
	import {
		FIND_ROUTES,
		modelsToScenarioMatches,
		type EvaluationScenarioSummary,
		type PresetMatchResult,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import {
		createDraftEvaluation,
		listWorkspaceEvaluations,
		updateEvaluationDraft,
		updateEvaluationModelSelection,
	} from "../../lib/find/evaluation-api";
	import { fetchScenarios } from "../../lib/find/workspace-api";
	import type { RegistryModelForMatch } from "../../lib/find/scenario-model-match";
	import {
		EVALUATION_CREATION_STEPS,
		type EvaluationCreationStepId,
		stepIndex,
	} from "../../lib/find/evaluation-creation-steps";
	import { evaluationRecordToWorkspaceEvaluation } from "../../lib/find/evaluation-mapper";
	import {
		pollEvaluationUntilDone,
		progressPercent,
	} from "../../lib/evaluation-poll";
	import type { EvaluationStatus } from "../../lib/modules/evaluations/evaluation.schema";

	interface Team {
		_id: string;
		name: string;
	}

	interface Dataset {
		_id: string;
		name: string;
		scope?: "org" | "team" | "evaluation";
		teamId: string | null;
		currentVersion: number;
		versions: Array<{ version: number; sampleCount: number }>;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId: string;
		teams: Team[];
		canCreateDataset?: boolean;
		initialScenarioId?: string;
		initialEvaluationId?: string;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		teams,
		canCreateDataset = false,
		initialScenarioId,
		initialEvaluationId,
	}: Props = $props();

	let currentStep = $state<EvaluationCreationStepId>("details");
	let maxReachableStep = $state<EvaluationCreationStepId>("details");

	let evaluationName = $state("");
	let evaluationDescription = $state("");
	let scenarios = $state<EvaluationScenarioSummary[]>([]);
	let scenariosLoading = $state(false);
	let selectedScenarioId = $state<string | null>(null);
	let draftEvaluationId = $state<string | null>(initialEvaluationId ?? null);
	let completedEvaluationId = $state<string | null>(null);

	let allModels = $state<RegistryModelForMatch[]>([]);
	let selectedModelIds = $state<Set<string>>(new Set());
	let collectionRows = $state<PresetMatchResult[]>([]);
	let collectionLabel = $state<string | null>(null);
	let modelsLoading = $state(false);

	const selectedScenario = $derived(
		scenarios.find((s) => s.id === selectedScenarioId) ?? null,
	);

	const scenarioMatches = $derived(
		selectedScenario ? modelsToScenarioMatches(allModels, selectedScenario) : [],
	);

	let datasets = $state<Dataset[]>([]);
	let datasetsLoading = $state(false);
	let datasetScopeTab = $state<"all" | "org" | "team" | "evaluation">("all");
	let selectedDatasetId = $state("");
	let selectedDatasetVersion = $state(0);
	let showDatasetImport = $state(false);

	let submitting = $state(false);
	let error = $state<string | null>(null);
	let runStatus = $state<EvaluationStatus | null>(null);
	let runProgressPct = $state<number | null>(null);

	let runHistory = $state<WorkspaceEvaluation[]>([]);
	let runHistoryLoading = $state(false);

	const selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId) ?? null,
	);

	const sampleCount = $derived.by(() => {
		const version = selectedDataset?.versions.find(
			(v) => v.version === selectedDatasetVersion,
		);
		return version?.sampleCount ?? 0;
	});

	const filteredDatasets = $derived.by(() => {
		if (datasetScopeTab === "all") return datasets;
		if (datasetScopeTab === "org") {
			return datasets.filter((d) => d.scope === "org" || !d.teamId);
		}
		if (datasetScopeTab === "team") {
			return datasets.filter((d) => d.scope === "team" || d.teamId === activeTeamId);
		}
		return datasets.filter((d) => d.scope === "evaluation");
	});

	const currentStepMeta = $derived(
		EVALUATION_CREATION_STEPS.find((s) => s.id === currentStep) ?? EVALUATION_CREATION_STEPS[0],
	);

	function setMaxStep(step: EvaluationCreationStepId) {
		if (stepIndex(step) > stepIndex(maxReachableStep)) {
			maxReachableStep = step;
		}
	}

	function syncUrl() {
		if (typeof window === "undefined" || !draftEvaluationId) return;
		const params = new URLSearchParams(window.location.search);
		params.set("evaluationId", draftEvaluationId);
		if (selectedScenario?.id) params.set("scenarioId", selectedScenario.id);
		history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
	}

	async function loadDraftEvaluation(evaluationId: string) {
		const res = await fetch(`/api/orgs/${orgId}/evaluations/${evaluationId}`);
		if (!res.ok) return;
		const raw = (await res.json()) as Record<string, unknown>;
		const ev = evaluationRecordToWorkspaceEvaluation(raw);
		draftEvaluationId = ev._id;
		evaluationName = ev.name;
		evaluationDescription = ev.description ?? "";
		if (ev.scenarioId) {
			await loadScenarios();
			selectedScenarioId =
				scenarios.find((s) => s.id === ev.scenarioId)?.id ?? selectedScenarioId;
		}
		if (ev.shortlistedModelIds?.length) {
			selectedModelIds = new Set(ev.shortlistedModelIds);
		}
		if (ev.datasetId) {
			selectedDatasetId = ev.datasetId;
			selectedDatasetVersion = ev.datasetVersion ?? 1;
		}
		if (ev.status === "completed") {
			completedEvaluationId = ev._id;
			currentStep = "results";
			maxReachableStep = "history";
			return;
		}
		if (ev.datasetId && ev.shortlistedModelIds?.length) {
			currentStep = "run";
			maxReachableStep = "run";
		} else if (ev.shortlistedModelIds?.length) {
			currentStep = "dataset";
			maxReachableStep = "dataset";
		} else if (ev.scenarioId || ev.name) {
			currentStep = "models";
			maxReachableStep = "models";
		}
	}

	async function loadScenarios() {
		if (scenarios.length > 0 || scenariosLoading) return;
		scenariosLoading = true;
		try {
			scenarios = await fetchScenarios(orgId);
			if (!selectedScenarioId) {
				selectedScenarioId =
					(initialScenarioId &&
						scenarios.find((s) => s.id === initialScenarioId)?.id) ||
					scenarios.find((s) => s.recommended)?.id ||
					scenarios[0]?.id ||
					null;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load scenarios";
		} finally {
			scenariosLoading = false;
		}
	}

	async function loadModels() {
		if (allModels.length > 0 || modelsLoading) return;
		modelsLoading = true;
		try {
			const res = await fetch("/api/models?status=active&limit=200");
			if (!res.ok) throw new Error("Failed to load models");
			const data = (await res.json()) as { models: RegistryModelForMatch[] };
			allModels = data.models;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load models";
		} finally {
			modelsLoading = false;
		}
	}

	async function fetchDatasets() {
		if (!draftEvaluationId) return;
		datasetsLoading = true;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/datasets?evaluationId=${encodeURIComponent(draftEvaluationId)}`,
			);
			if (!res.ok) throw new Error("Failed to load datasets");
			const data = (await res.json()) as { datasets: Dataset[] };
			datasets = data.datasets;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load datasets";
		} finally {
			datasetsLoading = false;
		}
	}

	async function loadRunHistory() {
		runHistoryLoading = true;
		try {
			const all = await listWorkspaceEvaluations(orgId, workspaceId);
			const evalId = completedEvaluationId ?? draftEvaluationId;
			runHistory = all
				.filter(
					(e) =>
						e.status !== "draft" &&
						(e._id === evalId ||
							e.scenarioId === selectedScenario?.id ||
							e.triggeredByDriftAlertId),
				)
				.sort(
					(a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
				);
		} catch {
			runHistory = [];
		} finally {
			runHistoryLoading = false;
		}
	}

	async function continueFromDetails() {
		const name = evaluationName.trim();
		if (!name) {
			error = "Enter an evaluation title.";
			return;
		}
		error = null;
		currentStep = "models";
		setMaxStep("models");
	}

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

	function handleCollectionRowsChange(rows: PresetMatchResult[], name: string | null) {
		collectionRows = rows;
		collectionLabel = name;
	}

	async function continueFromModels() {
		if (!selectedScenario) {
			error = "Select a scenario to filter and shortlist models.";
			return;
		}
		if (selectedModelIds.size === 0) {
			error = "Select at least one model.";
			return;
		}
		submitting = true;
		error = null;
		try {
			if (!draftEvaluationId) {
				const ev = await createDraftEvaluation(orgId, {
					presetId: workspaceId,
					teamId: activeTeamId,
					name: evaluationName.trim(),
					description: evaluationDescription.trim() || undefined,
					scenarioId: selectedScenario.id,
					scenarioCategory: selectedScenario.category,
				});
				draftEvaluationId = ev._id;
			} else {
				await updateEvaluationDraft(orgId, draftEvaluationId, {
					name: evaluationName.trim(),
					description: evaluationDescription.trim() || undefined,
					scenarioId: selectedScenario.id,
				});
			}
			syncUrl();
			await updateEvaluationModelSelection(
				orgId,
				draftEvaluationId,
				Array.from(selectedModelIds),
			);
			await fetchDatasets();
			currentStep = "dataset";
			setMaxStep("dataset");
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save model selection";
		} finally {
			submitting = false;
		}
	}

	function selectDataset(dataset: Dataset, version?: number) {
		selectedDatasetId = dataset._id;
		selectedDatasetVersion = version ?? dataset.currentVersion;
	}

	async function handleSampleImported(imported: Dataset) {
		await fetchDatasets();
		selectDataset(imported);
	}

	async function continueFromDataset() {
		if (!selectedDatasetId || selectedDatasetVersion <= 0) {
			error = "Select a golden dataset.";
			return;
		}
		if (!draftEvaluationId) return;
		submitting = true;
		error = null;
		try {
			await updateEvaluationDraft(orgId, draftEvaluationId, {
				datasetId: selectedDatasetId,
				datasetVersion: selectedDatasetVersion,
			});
			currentStep = "run";
			setMaxStep("run");
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save dataset";
		} finally {
			submitting = false;
		}
	}

	async function startRun() {
		if (!selectedScenario || !draftEvaluationId) return;
		submitting = true;
		error = null;
		runStatus = null;
		runProgressPct = null;
		try {
			const createRes = await fetch(`/api/orgs/${orgId}/evaluations`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: evaluationName.trim(),
					description: evaluationDescription.trim() || undefined,
					teamId: activeTeamId,
					presetId: workspaceId,
					scenarioId: selectedScenario.id,
					datasetId: selectedDatasetId,
					datasetVersion: selectedDatasetVersion,
					modelIds: Array.from(selectedModelIds),
					runMode: "full",
					evaluationPreset: "balanced",
					options: {
						enableConfidenceScoring: true,
						trackLatencyBreakdown: true,
						storeRawOutputs: true,
					},
					config: {
						metrics: selectedScenario.evalMetrics,
						runsPerSample: 1,
					},
				}),
			});
			if (!createRes.ok) {
				const data = (await createRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to create evaluation");
			}
			const evaluation = (await createRes.json()) as { _id: string };
			completedEvaluationId = evaluation._id;

			const runRes = await fetch(
				`/api/orgs/${orgId}/evaluations/${evaluation._id}/run`,
				{ method: "POST" },
			);
			const payload = (await runRes.json().catch(() => ({}))) as Record<string, unknown>;
			if (!runRes.ok) {
				throw new Error(String(payload.error ?? "Failed to run evaluation"));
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
			currentStep = "results";
			setMaxStep("history");
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to run evaluation";
		} finally {
			submitting = false;
		}
	}

	function goBack() {
		error = null;
		const idx = stepIndex(currentStep);
		if (idx <= 0) return;
		currentStep = EVALUATION_CREATION_STEPS[idx - 1].id;
	}

	function continueToHistory() {
		void loadRunHistory();
		currentStep = "history";
		setMaxStep("history");
	}

	function goToEvaluations() {
		window.location.href = FIND_ROUTES.workspaceEvaluations(workspaceId);
	}

	function formatRunType(ev: WorkspaceEvaluation): string {
		if (ev.triggeredByDriftAlertId) return "Drift re-evaluation";
		if (ev._id === completedEvaluationId) return "Initial evaluation";
		return "Follow-up run";
	}

	$effect(() => {
		if (initialEvaluationId) {
			void loadDraftEvaluation(initialEvaluationId);
		}
	});

	$effect(() => {
		if (currentStep === "models") {
			void loadScenarios();
			void loadModels();
		}
	});

	$effect(() => {
		if (currentStep === "dataset" && draftEvaluationId && datasets.length === 0) {
			void fetchDatasets();
		}
	});

	$effect(() => {
		if (currentStep === "history") {
			void loadRunHistory();
		}
	});
</script>

<div>
	<EvaluationCreationStepper {currentStep} {maxReachableStep} />

	<div class="mb-6">
		<h1 class="text-xl font-semibold text-slate-900 dark:text-white">
			Step {stepIndex(currentStep) + 1} · {currentStepMeta.label}
		</h1>
		<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
			{currentStepMeta.description}
		</p>
	</div>

	{#if error}
		<div
			class="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 mb-5"
			role="alert"
		>
			<p class="text-sm text-danger">{error}</p>
		</div>
	{/if}

	{#if currentStep === "details"}
		<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-6 max-w-xl">
			<div class="form-group">
				<label class="form-label" for="eval-title">
					Evaluation title <span class="text-danger">*</span>
				</label>
				<input
					id="eval-title"
					type="text"
					class="form-input"
					bind:value={evaluationName}
					maxlength={120}
					placeholder="e.g. Q4 chat model comparison"
				/>
			</div>
			<div class="form-group mt-4">
				<label class="form-label" for="eval-description">Description</label>
				<textarea
					id="eval-description"
					class="form-input"
					rows="3"
					bind:value={evaluationDescription}
					placeholder="What decision should this run support? Who is the audience?"
				></textarea>
			</div>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-4">
				Start with your goal — next you'll pick a scenario to filter the model registry and
				shortlist models for this evaluation.
			</p>
		</div>
	{:else if currentStep === "models"}
		<div class="space-y-4">
			<div
				class="rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/30 p-4"
			>
				<div class="max-w-xl">
					<ScenarioFilterSelect
						{scenarios}
						bind:selectedId={selectedScenarioId}
						loading={scenariosLoading}
						label="Scenario filter"
					/>
				</div>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
					Models below are filtered to those that support this scenario (e.g. embeddings, voice,
					chat). Switching scenarios updates the matches instantly.
				</p>
			</div>

			<EvaluationModelShortlistEditor
				{orgId}
				{activeTeamId}
				scenario={selectedScenario}
				scenarioMatches={scenarioMatches}
				{collectionRows}
				{collectionLabel}
				loading={modelsLoading || scenariosLoading}
				shortlistedIds={selectedModelIds}
				onAdd={addModel}
				onRemove={removeModel}
				onClear={clearModelSelection}
				onMergeSelection={mergeModelSelection}
				onExtraRowsChange={handleCollectionRowsChange}
			/>
		</div>
	{:else if currentStep === "dataset"}
		<div class="space-y-4">
			<div class="flex flex-wrap gap-2" role="tablist" aria-label="Dataset scope">
				{#each [
					{ id: "all", label: "All accessible" },
					{ id: "org", label: "Organization" },
					{ id: "team", label: "Team" },
					{ id: "evaluation", label: "This evaluation" },
				] as tab (tab.id)}
					<button
						type="button"
						role="tab"
						aria-selected={datasetScopeTab === tab.id}
						class="px-3 py-1.5 text-xs font-medium rounded-full transition-colors
							{datasetScopeTab === tab.id
							? 'bg-brand-600 text-white'
							: 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300'}"
						onclick={() => (datasetScopeTab = tab.id as typeof datasetScopeTab)}
					>
						{tab.label}
					</button>
				{/each}
			</div>

			<div class="flex flex-wrap items-center justify-between gap-2">
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Attach the golden dataset your models will be scored against.
				</p>
				<button
					type="button"
					class="btn btn--primary text-sm"
					onclick={() => (showDatasetImport = true)}
				>
					Upload or import
				</button>
			</div>

			{#if datasetsLoading}
				<div class="card p-6 text-sm text-slate-500">Loading datasets…</div>
			{:else if filteredDatasets.length === 0}
				<div class="space-y-6">
					<div class="card p-6 text-center">
						<p class="text-sm text-slate-500 dark:text-slate-400 mb-3">
							No datasets in this scope yet. Import a sample for
							<strong class="text-slate-800 dark:text-slate-200">
								{selectedScenario?.title ?? "this scenario"}
							</strong>
							or upload your own.
						</p>
						<button
							type="button"
							class="btn btn--primary text-sm"
							onclick={() => (showDatasetImport = true)}
						>
							Upload or import dataset
						</button>
					</div>
					<SampleDatasetGallery
						{orgId}
						{teams}
						canCreate={canCreateDataset}
						scenarioIdFilter={selectedScenario?.id ?? ""}
						importTeamId={activeTeamId}
						onimported={handleSampleImported}
					/>
				</div>
			{:else}
				<div class="space-y-3">
					{#each filteredDatasets as dataset (dataset._id)}
						<button
							type="button"
							class="card p-4 w-full text-left transition-all
								{selectedDatasetId === dataset._id
								? 'ring-2 ring-primary bg-primary/5'
								: 'hover:shadow-sm'}"
							onclick={() => selectDataset(dataset)}
						>
							<p class="text-sm font-semibold text-slate-900 dark:text-white">{dataset.name}</p>
							<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
								v{dataset.currentVersion} ·
								{dataset.versions.find((v) => v.version === dataset.currentVersion)?.sampleCount ?? 0}
								samples ·
								{dataset.scope === "org" || !dataset.teamId ? "Organization" : "Team"}
							</p>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{:else if currentStep === "run"}
		<div class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-6 max-w-2xl">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-4">Ready to run</h2>
			<dl class="space-y-3 text-sm">
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Evaluation</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">{evaluationName}</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Scenario</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{selectedScenario?.title ?? "—"}
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Models</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{selectedModelIds.size} selected
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Dataset</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						{selectedDataset?.name ?? "—"} (v{selectedDatasetVersion}, {sampleCount} samples)
					</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-slate-500 dark:text-slate-400">Est. credits</dt>
					<dd class="font-medium text-slate-900 dark:text-white text-right">
						~{(selectedModelIds.size * sampleCount).toLocaleString()}
					</dd>
				</div>
			</dl>

			{#if submitting}
				<div class="mt-8 text-center">
					<div class="mx-auto w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin mb-3"></div>
					<p class="text-sm font-medium text-slate-900 dark:text-white">
						{#if runStatus === "queued"}
							Job queued…
						{:else if runStatus === "running"}
							Running evaluation…
						{:else}
							Starting evaluation…
						{/if}
					</p>
					{#if runProgressPct != null}
						<div class="mt-3 max-w-xs mx-auto">
							<div class="h-2 rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden">
								<div
									class="h-full bg-primary transition-all"
									style="width: {runProgressPct}%"
								></div>
							</div>
							<p class="text-xs text-slate-500 mt-1">{runProgressPct}%</p>
						</div>
					{/if}
				</div>
			{/if}
		</div>
	{:else if currentStep === "results" && completedEvaluationId}
		<div class="space-y-4">
			<div class="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/80 dark:bg-emerald-900/20 px-4 py-3">
				<p class="text-sm text-emerald-800 dark:text-emerald-200">
					Run complete. Review results below, then save a production model — drift monitoring will
					use that saved pick for future comparisons.
				</p>
			</div>
			<EvaluationResultsDashboard
				{orgId}
				evaluationId={completedEvaluationId}
				{workspaceId}
				onback={goToEvaluations}
			/>
		</div>
	{:else if currentStep === "history"}
		<div class="space-y-4 max-w-3xl">
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Track your initial evaluation and any drift-triggered re-runs for this workspace.
			</p>
			{#if runHistoryLoading}
				<div class="card p-6 text-sm text-slate-500">Loading run history…</div>
			{:else if runHistory.length === 0}
				<div class="card p-6 text-sm text-slate-500 dark:text-slate-400">
					No completed runs yet. Finish an evaluation to see history here.
				</div>
			{:else}
				<div class="space-y-3">
					{#each runHistory as run (run._id)}
						<div class="card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
							<div class="min-w-0">
								<p class="text-sm font-semibold text-slate-900 dark:text-white">{run.name}</p>
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
									{formatRunType(run)} · {run.status} ·
									{new Date(run.createdAt).toLocaleDateString()}
								</p>
							</div>
							<a
								href={FIND_ROUTES.workspaceEvaluationResults(workspaceId, run._id)}
								class="btn btn--secondary text-sm shrink-0"
							>
								View results
							</a>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	{#if currentStep !== "results"}
		<div class="mt-8 flex items-center justify-between gap-4">
			<button
				type="button"
				class="btn btn--secondary"
				disabled={currentStep === "details" || submitting}
				onclick={goBack}
			>
				Back
			</button>

			<div class="flex gap-2">
				{#if currentStep === "details"}
					<button
						type="button"
						class="btn btn--primary"
						disabled={!evaluationName.trim()}
						onclick={continueFromDetails}
					>
						Continue to models
					</button>
				{:else if currentStep === "models"}
					<button
						type="button"
						class="btn btn--primary"
						disabled={!selectedScenario || selectedModelIds.size === 0 || submitting}
						onclick={continueFromModels}
					>
						Continue to dataset
					</button>
				{:else if currentStep === "dataset"}
					<button
						type="button"
						class="btn btn--primary"
						disabled={!selectedDatasetId || submitting}
						onclick={continueFromDataset}
					>
						Continue to run
					</button>
				{:else if currentStep === "run"}
					<button
						type="button"
						class="btn btn--primary"
						disabled={submitting}
						onclick={startRun}
					>
						{submitting ? "Running…" : "Start evaluation"}
					</button>
				{:else if currentStep === "history"}
					<button type="button" class="btn btn--primary" onclick={goToEvaluations}>
						Done — view all evaluations
					</button>
				{/if}
			</div>
		</div>
	{:else}
		<div class="mt-8 flex justify-end">
			<button type="button" class="btn btn--primary" onclick={continueToHistory}>
				Continue to run history
			</button>
		</div>
	{/if}

	{#if showDatasetImport}
		<DatasetImportSlideOver
			{orgId}
			{teams}
			canCreate={canCreateDataset}
			importTeamId={activeTeamId}
			scenarioId={selectedScenario?.id ?? ""}
			onimported={handleSampleImported}
			onclose={() => (showDatasetImport = false)}
		/>
	{/if}
</div>
