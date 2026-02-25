<script lang="ts">
	interface Team {
		_id: string;
		name: string;
	}

	interface Model {
		_id: string;
		displayName: string;
		identifier: string;
		provider: { name: string };
	}

	interface Dataset {
		_id: string;
		name: string;
		currentVersion: number;
		versions: Array<{ version: number; sampleCount: number }>;
		teamId: string;
	}

	interface Props {
		orgId: string;
		teams: Team[];
		oncomplete: () => void;
		oncancel: () => void;
	}

	let { orgId, teams, oncomplete, oncancel }: Props = $props();

	let initialTeamId = $derived(teams.length === 1 ? teams[0]._id : "");

	const AVAILABLE_METRICS = [
		{ id: "accuracy", label: "Accuracy", description: "How correct the response is" },
		{ id: "completeness", label: "Completeness", description: "How thorough the response is" },
		{ id: "relevance", label: "Relevance", description: "How relevant to the prompt" },
		{ id: "coherence", label: "Coherence", description: "Logical consistency and flow" },
		{ id: "hallucinationRate", label: "Hallucination Rate", description: "Rate of fabricated information" },
		{ id: "formatCompliance", label: "Format Compliance", description: "Adherence to expected format" },
	];

	// ── Step state ──────────────────────────────────────────────────
	let step = $state(1);
	const totalSteps = 4;

	// ── Form state ──────────────────────────────────────────────────
	let name = $state("");
	let description = $state("");
	let selectedTeamId = $state("");

	// Step 1: Models
	let models = $state<Model[]>([]);
	let modelsLoading = $state(false);
	let selectedModelIds = $state<Set<string>>(new Set());

	// Step 2: Dataset
	let datasets = $state<Dataset[]>([]);
	let datasetsLoading = $state(false);
	let selectedDatasetId = $state("");
	let selectedDatasetVersion = $state(0);

	// Step 3: Config
	let selectedMetrics = $state<Set<string>>(new Set(["accuracy", "completeness", "relevance"]));
	let runsPerSample = $state(1);
	let temperature = $state<number | undefined>(undefined);

	// Step 4: Submit
	let submitting = $state(false);
	let submitError = $state<string | null>(null);

	// ── Derived ─────────────────────────────────────────────────────
	let canAdvanceStep1 = $derived(
		name.trim().length > 0 &&
		selectedTeamId.length > 0 &&
		selectedModelIds.size > 0,
	);

	let canAdvanceStep2 = $derived(
		selectedDatasetId.length > 0 && selectedDatasetVersion > 0,
	);

	let canAdvanceStep3 = $derived(
		selectedMetrics.size > 0 && runsPerSample >= 1 && runsPerSample <= 10,
	);

	let selectedDataset = $derived(
		datasets.find((d) => d._id === selectedDatasetId),
	);

	let selectedSampleCount = $derived(() => {
		if (!selectedDataset) return 0;
		const ver = selectedDataset.versions.find(
			(v) => v.version === selectedDatasetVersion,
		);
		return ver?.sampleCount ?? 0;
	});

	let estimatedCalls = $derived(
		selectedModelIds.size * selectedSampleCount() * runsPerSample,
	);

	/** Estimated credits (models × samples); matches backend EvaluationService.estimateCreditCost. */
	let estimatedCredits = $derived(
		selectedModelIds.size * selectedSampleCount(),
	);

	// Step 4: credit balance for review (Flow 2.2)
	let creditBalance = $state<number | null>(null);
	let creditBalanceLoading = $state(false);
	let insufficientCreditsFromSubmit = $state<{ balance: number; required: number } | null>(null);

	let insufficientCredits = $derived(
		(creditBalance !== null && creditBalance < estimatedCredits) ||
		insufficientCreditsFromSubmit !== null,
	);
	let insufficientRequired = $derived(
		insufficientCreditsFromSubmit?.required ?? estimatedCredits,
	);
	let insufficientBalance = $derived(
		insufficientCreditsFromSubmit?.balance ?? creditBalance ?? 0,
	);

	// ── Data fetching ───────────────────────────────────────────────
	async function fetchModels() {
		modelsLoading = true;
		try {
			const res = await fetch(`/api/models?status=active&limit=100`);
			if (res.ok) {
				const data = (await res.json()) as { models: Model[] };
				models = data.models;
			}
		} catch {
			/* ignore — user can retry by going back */
		} finally {
			modelsLoading = false;
		}
	}

	async function fetchDatasets() {
		datasetsLoading = true;
		try {
			const url = selectedTeamId
				? `/api/orgs/${orgId}/datasets?teamId=${selectedTeamId}`
				: `/api/orgs/${orgId}/datasets`;
			const res = await fetch(url);
			if (res.ok) {
				const data = (await res.json()) as { datasets: Dataset[] };
				datasets = data.datasets;
			}
		} catch {
			/* ignore */
		} finally {
			datasetsLoading = false;
		}
	}

	function toggleModel(id: string) {
		const next = new Set(selectedModelIds);
		if (next.has(id)) {
			next.delete(id);
		} else {
			next.add(id);
		}
		selectedModelIds = next;
	}

	function toggleMetric(id: string) {
		const next = new Set(selectedMetrics);
		if (next.has(id)) {
			next.delete(id);
		} else {
			next.add(id);
		}
		selectedMetrics = next;
	}

	function selectDataset(dataset: Dataset) {
		selectedDatasetId = dataset._id;
		selectedDatasetVersion = dataset.currentVersion;
	}

	// ── Navigation ──────────────────────────────────────────────────
	function nextStep() {
		if (step === 1) {
			fetchDatasets();
		}
		step = Math.min(step + 1, totalSteps);
	}

	function prevStep() {
		step = Math.max(step - 1, 1);
	}

	// ── Submit ──────────────────────────────────────────────────────
	async function handleSubmit() {
		submitting = true;
		submitError = null;

		insufficientCreditsFromSubmit = null;
		try {
			const createRes = await fetch(`/api/orgs/${orgId}/evaluations`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: name.trim(),
					description: description.trim() || undefined,
					teamId: selectedTeamId,
					datasetId: selectedDatasetId,
					datasetVersion: selectedDatasetVersion,
					modelIds: Array.from(selectedModelIds),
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

			const runRes = await fetch(
				`/api/orgs/${orgId}/evaluations/${evaluation._id}/run`,
				{ method: "POST" },
			);

			if (runRes.status === 402) {
				const data = (await runRes.json().catch(() => ({}))) as {
					code?: string;
					balance?: number;
					required?: number;
				};
				if (data.code === "INSUFFICIENT_CREDITS" && typeof data.balance === "number" && typeof data.required === "number") {
					insufficientCreditsFromSubmit = { balance: data.balance, required: data.required };
					submitError = `Insufficient credits. This run requires ${data.required.toLocaleString()} credits but your balance is ${data.balance.toLocaleString()}.`;
				} else {
					submitError = "Insufficient credits. Top up or upgrade to run this evaluation.";
				}
				return;
			}

			if (!runRes.ok) {
				const data = (await runRes.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to run evaluation");
			}

			oncomplete();
		} catch (err) {
			submitError = err instanceof Error ? err.message : "Failed to create evaluation";
		} finally {
			submitting = false;
		}
	}

	$effect(() => {
		if (initialTeamId && !selectedTeamId) {
			selectedTeamId = initialTeamId;
		}
	});

	$effect(() => {
		fetchModels();
	});

	// Fetch credit balance when on review step (Flow 2.2)
	$effect(() => {
		if (step !== 4 || !orgId) {
			return;
		}
		creditBalanceLoading = true;
		creditBalance = null;
		fetch(`/api/orgs/${orgId}/billing/credits`)
			.then((res) => {
				if (!res.ok) return;
				return res.json() as Promise<{ balance: number }>;
			})
			.then((data) => {
				if (data != null) creditBalance = data.balance;
			})
			.catch(() => {})
			.finally(() => {
				creditBalanceLoading = false;
			});
	});
</script>

<div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<!-- Header -->
	<div class="flex items-center justify-between mb-6">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">New Evaluation</h1>
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				Step {step} of {totalSteps}
			</p>
		</div>
		<button class="btn btn--secondary" onclick={oncancel}>Cancel</button>
	</div>

	<!-- Step indicator -->
	<div class="flex items-center gap-2 mb-8">
		{#each Array(totalSteps) as _, i}
			{@const stepNum = i + 1}
			<div class="flex-1 h-1.5 rounded-full {stepNum <= step ? 'bg-primary' : 'bg-slate-200 dark:bg-gray-700'}"></div>
		{/each}
	</div>

	<!-- Step 1: Select Models -->
	{#if step === 1}
		<div class="space-y-6">
			<div class="grid gap-4 sm:grid-cols-2">
				<div class="form-group">
					<label for="eval-name" class="form-label">Evaluation Name</label>
					<input
						id="eval-name"
						type="text"
						class="form-input"
						placeholder="e.g. Q1 Model Comparison"
						bind:value={name}
					/>
				</div>
				<div class="form-group">
					<label for="eval-team" class="form-label">Team</label>
					<select id="eval-team" class="form-input" bind:value={selectedTeamId}>
						<option value="">Select a team</option>
						{#each teams as team (team._id)}
							<option value={team._id}>{team.name}</option>
						{/each}
					</select>
				</div>
			</div>

			<div class="form-group">
				<label for="eval-desc" class="form-label">Description (optional)</label>
				<textarea
					id="eval-desc"
					class="form-input"
					rows="2"
					placeholder="What are you evaluating?"
					bind:value={description}
				></textarea>
			</div>

			<div>
				<h3 class="text-sm font-medium text-slate-900 dark:text-white mb-3">
					Select Models ({selectedModelIds.size} selected)
				</h3>

				{#if modelsLoading}
					<div class="grid gap-2 sm:grid-cols-2">
						{#each Array(6) as _}
							<div class="card p-3 animate-pulse">
								<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-3/4 mb-1"></div>
								<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/2"></div>
							</div>
						{/each}
					</div>
				{:else if models.length === 0}
					<p class="text-sm text-slate-500 dark:text-slate-400">No active models found in the registry.</p>
				{:else}
					<div class="grid gap-2 sm:grid-cols-2 max-h-72 overflow-y-auto">
						{#each models as model (model._id)}
							{@const isSelected = selectedModelIds.has(model._id)}
							<button
								class="card p-3 text-left transition-all {isSelected ? 'ring-2 ring-primary bg-primary/5' : 'hover:shadow-sm'}"
								onclick={() => toggleModel(model._id)}
							>
								<div class="flex items-center gap-2">
									<div class="w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 {isSelected ? 'border-primary bg-primary' : 'border-slate-300 dark:border-gray-600'}">
										{#if isSelected}
											<svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
												<path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
											</svg>
										{/if}
									</div>
									<div class="min-w-0">
										<p class="text-sm font-medium text-slate-900 dark:text-white truncate">{model.displayName}</p>
										<p class="text-xs text-slate-500 dark:text-slate-400">{model.provider.name}</p>
									</div>
								</div>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		<div class="mt-8 flex justify-end">
			<button class="btn btn--primary" disabled={!canAdvanceStep1} onclick={nextStep}>
				Next: Select Dataset
			</button>
		</div>

	<!-- Step 2: Select Dataset -->
	{:else if step === 2}
		<div class="space-y-4">
			<h3 class="text-sm font-medium text-slate-900 dark:text-white">
				Select Golden Dataset
			</h3>

			{#if datasetsLoading}
				<div class="space-y-2">
					{#each Array(3) as _}
						<div class="card p-4 animate-pulse">
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/3 mb-2"></div>
							<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/2"></div>
						</div>
					{/each}
				</div>
			{:else if datasets.length === 0}
				<div class="card p-8 text-center">
					<p class="text-sm text-slate-500 dark:text-slate-400">
						No datasets available. Upload a golden dataset first.
					</p>
				</div>
			{:else}
				<div class="space-y-2 max-h-80 overflow-y-auto">
					{#each datasets as dataset (dataset._id)}
						{@const isSelected = selectedDatasetId === dataset._id}
						<button
							class="card p-4 w-full text-left transition-all {isSelected ? 'ring-2 ring-primary bg-primary/5' : 'hover:shadow-sm'}"
							onclick={() => selectDataset(dataset)}
						>
							<div class="flex items-center justify-between">
								<div>
									<p class="text-sm font-medium text-slate-900 dark:text-white">{dataset.name}</p>
									<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
										Version {dataset.currentVersion} &middot;
										{dataset.versions.find((v) => v.version === dataset.currentVersion)?.sampleCount ?? 0} samples
									</p>
								</div>
								{#if isSelected}
									<span class="badge badge--success text-xs">Selected</span>
								{/if}
							</div>
						</button>
					{/each}
				</div>
			{/if}

			{#if selectedDataset}
				<div class="form-group">
					<label for="dataset-version" class="form-label">Dataset Version</label>
					<select id="dataset-version" class="form-input" bind:value={selectedDatasetVersion}>
						{#each selectedDataset.versions as ver (ver.version)}
							<option value={ver.version}>
								v{ver.version} — {ver.sampleCount} samples
							</option>
						{/each}
					</select>
				</div>
			{/if}
		</div>

		<div class="mt-8 flex justify-between">
			<button class="btn btn--secondary" onclick={prevStep}>Back</button>
			<button class="btn btn--primary" disabled={!canAdvanceStep2} onclick={nextStep}>
				Next: Configure
			</button>
		</div>

	<!-- Step 3: Configure Metrics -->
	{:else if step === 3}
		<div class="space-y-6">
			<div>
				<h3 class="text-sm font-medium text-slate-900 dark:text-white mb-3">
					Evaluation Metrics ({selectedMetrics.size} selected)
				</h3>
				<div class="grid gap-2 sm:grid-cols-2">
					{#each AVAILABLE_METRICS as metric (metric.id)}
						{@const isSelected = selectedMetrics.has(metric.id)}
						<button
							class="card p-3 text-left transition-all {isSelected ? 'ring-2 ring-primary bg-primary/5' : 'hover:shadow-sm'}"
							onclick={() => toggleMetric(metric.id)}
						>
							<div class="flex items-center gap-2">
								<div class="w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 {isSelected ? 'border-primary bg-primary' : 'border-slate-300 dark:border-gray-600'}">
									{#if isSelected}
										<svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
											<path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
										</svg>
									{/if}
								</div>
								<div>
									<p class="text-sm font-medium text-slate-900 dark:text-white">{metric.label}</p>
									<p class="text-xs text-slate-500 dark:text-slate-400">{metric.description}</p>
								</div>
							</div>
						</button>
					{/each}
				</div>
			</div>

			<div class="grid gap-4 sm:grid-cols-2">
				<div class="form-group">
					<label for="runs-per-sample" class="form-label">Runs Per Sample</label>
					<input
						id="runs-per-sample"
						type="number"
						class="form-input"
						min="1"
						max="10"
						bind:value={runsPerSample}
					/>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
						More runs yield more statistically reliable results
					</p>
				</div>
				<div class="form-group">
					<label for="temperature" class="form-label">Temperature (optional)</label>
					<input
						id="temperature"
						type="number"
						class="form-input"
						min="0"
						max="2"
						step="0.1"
						placeholder="Default"
						bind:value={temperature}
					/>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
						Leave blank to use each model's default
					</p>
				</div>
			</div>
		</div>

		<div class="mt-8 flex justify-between">
			<button class="btn btn--secondary" onclick={prevStep}>Back</button>
			<button class="btn btn--primary" disabled={!canAdvanceStep3} onclick={nextStep}>
				Next: Review
			</button>
		</div>

	<!-- Step 4: Review & Run -->
	{:else if step === 4}
		<div class="space-y-6">
			<div class="card">
				<div class="card-header">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Review Evaluation</h3>
				</div>
				<div class="card-body space-y-4">
					<div class="grid gap-4 sm:grid-cols-2">
						<div>
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Name</p>
							<p class="text-sm text-slate-900 dark:text-white">{name}</p>
						</div>
						<div>
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Team</p>
							<p class="text-sm text-slate-900 dark:text-white">
								{teams.find((t) => t._id === selectedTeamId)?.name ?? "—"}
							</p>
						</div>
					</div>

					<div>
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
							Models ({selectedModelIds.size})
						</p>
						<div class="flex flex-wrap gap-1.5">
							{#each models.filter((m) => selectedModelIds.has(m._id)) as model (model._id)}
								<span class="badge badge--info text-xs">{model.displayName}</span>
							{/each}
						</div>
					</div>

					<div>
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Dataset</p>
						<p class="text-sm text-slate-900 dark:text-white">
							{selectedDataset?.name ?? "—"} (v{selectedDatasetVersion}, {selectedSampleCount()} samples)
						</p>
					</div>

					<div>
						<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">
							Metrics ({selectedMetrics.size})
						</p>
						<div class="flex flex-wrap gap-1.5">
							{#each AVAILABLE_METRICS.filter((m) => selectedMetrics.has(m.id)) as metric (metric.id)}
								<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">{metric.label}</span>
							{/each}
						</div>
					</div>

					<div class="grid gap-4 sm:grid-cols-3">
						<div>
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Runs/Sample</p>
							<p class="text-sm text-slate-900 dark:text-white">{runsPerSample}</p>
						</div>
						<div>
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Temperature</p>
							<p class="text-sm text-slate-900 dark:text-white">{temperature ?? "Default"}</p>
						</div>
						<div>
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Est. API Calls</p>
							<p class="text-sm text-slate-900 dark:text-white">{estimatedCalls.toLocaleString()}</p>
						</div>
					</div>

					<!-- Credit estimate and balance (Flow 2.2) -->
					<div class="grid gap-4 sm:grid-cols-2 pt-2 border-t border-slate-100 dark:border-gray-700">
						<div>
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Estimated credits</p>
							<p class="text-sm text-slate-900 dark:text-white">{estimatedCredits.toLocaleString()}</p>
						</div>
						<div>
							<p class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">Your balance</p>
							{#if creditBalanceLoading}
								<p class="text-sm text-slate-500 dark:text-slate-400">Loading…</p>
							{:else if creditBalance !== null}
								<p class="text-sm text-slate-900 dark:text-white">{creditBalance.toLocaleString()} credits</p>
							{:else}
								<p class="text-sm text-slate-500 dark:text-slate-400">—</p>
							{/if}
						</div>
					</div>
				</div>
			</div>

			{#if insufficientCredits}
				<div class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-4 py-3">
					<p class="text-sm font-medium text-amber-800 dark:text-amber-200">Insufficient credits</p>
					<p class="text-sm text-amber-700 dark:text-amber-300 mt-1">
						This run requires {insufficientRequired.toLocaleString()} credits but your balance is {insufficientBalance.toLocaleString()}. Top up or upgrade to continue.
					</p>
					<div class="mt-3 flex flex-wrap gap-3">
						<a href="/app/settings/billing" class="btn btn--primary text-sm">Top up credits</a>
						<a href="/app/settings/billing" class="btn btn--secondary text-sm">Upgrade plan</a>
					</div>
				</div>
			{/if}

			{#if submitError && !insufficientCredits}
				<div class="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3">
					<p class="text-sm text-red-700 dark:text-red-300">{submitError}</p>
				</div>
			{/if}
		</div>

		<div class="mt-8 flex justify-between">
			<button class="btn btn--secondary" onclick={prevStep} disabled={submitting}>Back</button>
			<button
				class="btn btn--primary"
				onclick={handleSubmit}
				disabled={submitting || insufficientCredits}
			>
				{#if submitting}
					Running Evaluation...
				{:else if insufficientCredits}
					Insufficient credits
				{:else}
					Run Evaluation
				{/if}
			</button>
		</div>
	{/if}
</div>
