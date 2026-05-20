<script lang="ts">
	import SampleDatasetGallery from "../datasets/SampleDatasetGallery.svelte";
	import JourneySelectionsSummary from "../find/JourneySelectionsSummary.svelte";
	import type { JourneySelectionRow } from "../find/JourneySelectionsSummary.svelte";
	import { formatModelSelectionLabel } from "../../lib/find/journey-selections";
	import { buildDatasetsHref, currentReturnPath } from "../../lib/navigation/return-to";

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
		/** Pre-selected from Find models shortlist (workspace API or URL). */
		initialModelIds?: string[];
		oncomplete: () => void;
		oncancel: () => void;
	}

	let {
		orgId,
		teams,
		canCreateDataset = false,
		initialModelIds = [],
		oncomplete,
		oncancel,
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

	let step = $state(1);

	let scenarios = $state<EvaluationScenario[]>([]);
	let scenariosLoading = $state(true);
	let scenarioSearch = $state("");
	let selectedScenarioId = $state("");

	let selectedTeamId = $state(teams.length === 1 ? teams[0]._id : "");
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

	const hasJourneyShortlist = $derived(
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

	let selectedSampleCount = $derived(() => {
		const version = selectedDataset?.versions.find(
			(item) => item.version === selectedDatasetVersion,
		);
		return version?.sampleCount ?? 0;
	});

	let estimatedCalls = $derived(
		selectedModelIds.size * selectedSampleCount() * runsPerSample,
	);

	let estimatedCredits = $derived(
		selectedModelIds.size * selectedSampleCount(),
	);

	let canContinue = $derived(() => {
		if (step === 1) return Boolean(selectedScenarioId && selectedTeamId && name.trim());
		if (step === 2) return Boolean(selectedDatasetId && selectedDatasetVersion > 0);
		if (step === 3) return selectedModelIds.size > 0;
		if (step === 4) return selectedMetrics.size > 0 && runsPerSample >= 1;
		return true;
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
				label: "Shortlisted models",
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
		pendingDatasetId = params.get("datasetId") ?? "";
		const requestedScenario = params.get("scenarioId");
		const modelIdsParam = params.get("modelIds");
		const fromUrl = modelIdsParam
			? modelIdsParam.split(",").map((id) => id.trim()).filter(Boolean)
			: [];
		const merged = [...new Set([...fromUrl, ...initialModelIds])];
		journeyModelIds = merged;
		return requestedScenario;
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
		if (!pendingDatasetId || datasets.length === 0) return;
		const match = datasets.find((dataset) => dataset._id === pendingDatasetId);
		if (match) {
			selectDataset(match);
			pendingDatasetId = "";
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
				selectedScenarioId =
					data.scenarios.find((scenario) => scenario.id === requestedScenario)?.id ??
					data.scenarios[0]?.id ??
					"";
				if (linkedPresetId && requestedScenario && journeyModelIds.length > 0) {
					step = 2;
					if (selectedTeamId) {
						void fetchDatasets();
					}
				}
			}
		} finally {
			scenariosLoading = false;
		}
	}

	async function fetchModels() {
		modelsLoading = true;
		try {
			const res = await fetch("/api/models?status=active&limit=100");
			if (res.ok) {
				const data = (await res.json()) as { models: Model[] };
				models = data.models;
				applyJourneyModelSelection();
			}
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
			}
		} finally {
			datasetsLoading = false;
		}
	}

	function selectScenario(id: string) {
		selectedScenarioId = id;
		const scenario = scenarios.find((item) => item.id === id);
		selectedMetrics = new Set(scenario?.evalMetrics ?? []);
		if (!name.trim() && scenario) {
			name = `${scenario.title} Evaluation`;
		}
	}

	function selectDataset(dataset: Dataset) {
		selectedDatasetId = dataset._id;
		selectedDatasetVersion = dataset.currentVersion;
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
		if (step === 1) fetchDatasets();
		if (step === 2 && journeyModelIds.length > 0) {
			applyJourneyModelSelection();
			if (selectedModelIds.size > 0) {
				step = 4;
				return;
			}
		}
		step = Math.min(steps.length, step + 1);
	}

	function prevStep() {
		if (step === 4 && hasJourneyShortlist) {
			step = 2;
			return;
		}
		step = Math.max(1, step - 1);
	}

	async function runEvaluation() {
		submitting = true;
		submitError = null;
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
				throw new Error(String(payload.error ?? "Failed to run evaluation"));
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
			const qs = linkedPresetId
				? `?workspaceId=${encodeURIComponent(linkedPresetId)}`
				: "";
			window.location.href = `/app/evaluations/${createdEvaluationId}${qs}`;
			return;
		}
		oncomplete();
	}

	$effect(() => {
		const requestedScenario = initJourneyContext();
		void fetchScenarios(requestedScenario);
		void fetchModels();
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
		if (step === 2 && selectedTeamId) {
			void fetchDatasets();
		}
	});
</script>

<div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="flex items-center justify-between mb-6">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Run an Evaluation</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				Step {step} of {steps.length}: {steps[step - 1]}
			</p>
		</div>
		<button class="btn btn--secondary" onclick={oncancel}>Cancel</button>
	</div>

	<div class="flex items-center gap-2 mb-8">
		{#each steps as label, index (label)}
			<div class="flex-1">
				<div class="h-1.5 rounded-full {index + 1 <= step ? 'bg-brand-600' : 'bg-slate-200 dark:bg-gray-700'}"></div>
			</div>
		{/each}
	</div>

	{#if linkedPresetId && journeySelectionRows.length > 0 && step <= 4}
		<JourneySelectionsSummary rows={journeySelectionRows} />
	{/if}

	{#if step === 1}
		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
			<div class="space-y-4">
				<div class="grid gap-4 sm:grid-cols-2">
					<div class="form-group">
						<label class="form-label" for="evaluation-name">Evaluation name</label>
						<input id="evaluation-name" class="form-input" bind:value={name} placeholder="PII model comparison" />
					</div>
					<div class="form-group">
						<label class="form-label" for="evaluation-team">Team</label>
						<select id="evaluation-team" class="form-input" bind:value={selectedTeamId}>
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
			<div class="flex items-center justify-between">
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Attach Golden Dataset</h2>
				<a href={datasetsFlowHref()} class="btn btn--secondary text-sm">Create or import dataset</a>
			</div>
			{#if datasetsLoading}
				<div class="card p-6 text-sm text-slate-500">Loading datasets...</div>
			{:else if datasets.length === 0}
				<div class="space-y-6">
					<div class="card p-6 text-center">
						<p class="text-sm text-slate-500 dark:text-slate-400 mb-3">
							No datasets for this team yet. Import a curated sample for <strong class="text-slate-800 dark:text-slate-200">{selectedScenario?.title ?? "this scenario"}</strong> or upload your own.
						</p>
						<div class="flex flex-wrap gap-2 justify-center">
							<a href={datasetsFlowHref()} class="btn btn--secondary text-sm">Open Datasets</a>
							<a href={datasetsFlowHref("upload")} class="btn btn--primary text-sm">Upload dataset</a>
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
			{#if hasJourneyShortlist}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Using {selectedModelIds.size} model{selectedModelIds.size === 1 ? "" : "s"} from your Find models shortlist. Adjust below if needed.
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
				<p class="text-sm text-slate-500 dark:text-slate-400">Generating model outputs, scores, and recommendations.</p>
			{:else if submitError}
				<h2 class="text-lg font-semibold text-danger mb-2">Evaluation failed</h2>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">{submitError}</p>
				<button class="btn btn--secondary" onclick={() => (step = 4)}>Back to settings</button>
			{/if}
		</div>
	{:else if step === 6}
		<div class="card p-8 text-center">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-2">Results Ready</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				Compared {selectedModelIds.size} models across {selectedSampleCount()} records.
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
		<div class="mt-8 flex items-center justify-between">
			<button class="btn btn--secondary" disabled={step === 1} onclick={prevStep}>Back</button>
			<div class="text-sm text-slate-500 dark:text-slate-400">
				Est. {estimatedCalls.toLocaleString()} calls - {estimatedCredits.toLocaleString()} credits
			</div>
			{#if step < 4}
				<button class="btn btn--primary" disabled={!canContinue()} onclick={nextStep}>Next</button>
			{:else}
				<button class="btn btn--primary" disabled={!canContinue() || submitting} onclick={runEvaluation}>Run Evaluation</button>
			{/if}
		</div>
	{/if}
</div>