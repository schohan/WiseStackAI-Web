<script lang="ts">
	import PresetEditor from "./PresetEditor.svelte";
	import PresetMatchResults from "./PresetMatchResults.svelte";
	import DriftWatchPanel from "../find/DriftWatchPanel.svelte";
	import WorkspaceFlowExplainer from "../find/WorkspaceFlowExplainer.svelte";
	import {
		FIND_ROUTES,
		getWorkspaceProgress,
		getWorkspaceResumeUrl,
		progressStageClass,
		type ScenarioWorkspace,
	} from "../../lib/find";

	interface Team {
		_id: string;
		name: string;
	}

	interface PresetRequirements {
		taskType: string;
		minPerformance?: Record<string, number | undefined>;
		maxLatency?: { p50?: number; p95?: number; p99?: number };
		maxBudget?: { monthlyUsd?: number; perRequestUsd?: number };
		compliance?: { hipaa?: boolean; gdpr?: boolean; soc2?: boolean; dataResidency?: string[] };
		providers?: { preferred?: string[]; excluded?: string[] };
		deployment?: { type?: string; regions?: string[] };
		minContextWindow?: number;
	}

	interface CanonicalDatasetLink {
		datasetId: string;
		datasetVersion: number;
		linkedAt: string;
		linkedBy: string;
	}

	interface ValidatedSelection {
		evaluationId: string;
		modelId: string;
		tier: string;
		acceptedAt: string;
		acceptedBy: string;
	}

	interface Preset {
		_id: string;
		organizationId: string;
		teamId: string | null;
		projectId?: string;
		name: string;
		description?: string;
		scenarioId?: string;
		shortlistedModelIds?: string[];
		lastEvaluationId?: string;
		requirements: PresetRequirements;
		visibility: "private" | "team" | "org";
		canonicalDataset?: CanonicalDatasetLink;
		validatedSelection?: ValidatedSelection;
		driftWatch?: { enabled: boolean; types?: string[] };
		createdBy: string;
		createdAt: string;
		updatedAt: string;
	}

	interface OrgDatasetListItem {
		_id: string;
		name: string;
		currentVersion: number;
		versions: Array<{ version: number; status?: string }>;
	}

	interface MatchResult {
		modelId: string;
		modelName: string;
		providerName: string;
		fitScore: number;
		criteriaMet: Record<string, boolean>;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		contextWindow: number;
	}

	interface Props {
		orgId: string;
		orgName: string | undefined;
		teamId: string;
		canCreate: boolean;
		canEdit: boolean;
		canDelete: boolean;
		teams: Team[];
	}

	let { orgId, orgName, teamId, canCreate, canEdit, canDelete, teams }: Props = $props();

	let presets = $state<Preset[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let view = $state<"list" | "editor" | "detail">("list");
	let editingPreset = $state<Preset | null>(null);
	let selectedPreset = $state<Preset | null>(null);
	let selectedMatches = $state<MatchResult[]>([]);
	let detailLoading = $state(false);

	let confirmDelete = $state<Preset | null>(null);
	let actionLoading = $state(false);
	let actionError = $state<string | null>(null);

	let cloneTarget = $state<Preset | null>(null);
	let cloneName = $state("");
	let cloneLoading = $state(false);

	let governanceDatasets = $state<OrgDatasetListItem[]>([]);
	let governanceDatasetsLoading = $state(false);
	let canonicalDatasetId = $state("");
	let canonicalDatasetVersion = $state(1);
	let canonicalSaving = $state(false);
	let canonicalError = $state<string | null>(null);

	async function fetchPresets() {
		loading = true;
		error = null;
		try {
			const url = teamId
				? `/api/orgs/${orgId}/presets?teamId=${teamId}`
				: `/api/orgs/${orgId}/presets`;
			const res = await fetch(url);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { presets: Preset[] };
			presets = data.presets;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load presets";
		} finally {
			loading = false;
		}
	}

	function normalizeId(raw: unknown): string {
		if (typeof raw === "string") return raw;
		if (raw && typeof raw === "object" && "$oid" in (raw as object)) {
			return String((raw as { $oid: string }).$oid);
		}
		return "";
	}

	async function viewPresetDetail(preset: Preset) {
		selectedPreset = preset;
		selectedMatches = [];
		detailLoading = true;
		canonicalError = null;
		view = "detail";

		try {
			const res = await fetch(`/api/orgs/${orgId}/presets/${preset._id}`);
			if (!res.ok) throw new Error("Failed to load details");
			const data = (await res.json()) as { preset: Preset; matches: MatchResult[] };
			selectedPreset = data.preset;
			selectedMatches = data.matches;
			const cd = data.preset.canonicalDataset;
			if (cd) {
				canonicalDatasetId = normalizeId(cd.datasetId as unknown) || String(cd.datasetId);
				canonicalDatasetVersion = cd.datasetVersion;
			} else {
				canonicalDatasetId = "";
				canonicalDatasetVersion = 1;
			}
		} catch {
			selectedMatches = [];
		} finally {
			detailLoading = false;
		}
	}

	async function loadGovernanceDatasets() {
		if (!selectedPreset) return;
		governanceDatasetsLoading = true;
		canonicalError = null;
		try {
			const q =
				selectedPreset.teamId && selectedPreset.teamId.length > 0
					? `?teamId=${encodeURIComponent(selectedPreset.teamId)}`
					: "";
			const res = await fetch(`/api/orgs/${orgId}/datasets${q}`);
			if (!res.ok) throw new Error("Failed to load datasets");
			const data = (await res.json()) as { datasets: OrgDatasetListItem[] };
			governanceDatasets = data.datasets ?? [];
		} catch (e) {
			governanceDatasets = [];
			canonicalError = e instanceof Error ? e.message : "Failed to load datasets";
		} finally {
			governanceDatasetsLoading = false;
		}
	}

	function onCanonicalDatasetPicked() {
		const d = governanceDatasets.find((x) => x._id === canonicalDatasetId);
		if (d) canonicalDatasetVersion = d.currentVersion;
	}

	async function saveCanonicalDataset() {
		if (!selectedPreset || !canEdit) return;
		canonicalSaving = true;
		canonicalError = null;
		try {
			const body =
				!canonicalDatasetId || canonicalDatasetId.trim() === ""
					? { datasetId: null }
					: {
							datasetId: canonicalDatasetId.trim(),
							datasetVersion: canonicalDatasetVersion,
						};
			const res = await fetch(
				`/api/orgs/${orgId}/presets/${selectedPreset._id}/canonical-dataset`,
				{
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				},
			);
			const raw = (await res.json().catch(() => ({}))) as Record<string, string> & Preset;
			if (!res.ok) {
				throw new Error(raw.error ?? `Save failed (${res.status})`);
			}
			const updated = raw as Preset;
			if (updated.canonicalDataset) {
				updated.canonicalDataset = {
					...updated.canonicalDataset,
					datasetId:
						normalizeId(updated.canonicalDataset.datasetId as unknown) ||
						String(updated.canonicalDataset.datasetId),
				};
			}
			selectedPreset = updated;
			await fetchPresets();
		} catch (e) {
			canonicalError = e instanceof Error ? e.message : "Failed to save";
		} finally {
			canonicalSaving = false;
		}
	}

	$effect(() => {
		if (view === "detail" && selectedPreset) {
			void loadGovernanceDatasets();
		}
	});

	async function handleDeletePreset() {
		if (!confirmDelete) return;
		actionLoading = true;
		actionError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/presets/${confirmDelete._id}`, {
				method: "DELETE",
			});
			if (!res.ok && res.status !== 204) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to delete preset");
			}
			const deletedId = confirmDelete._id;
			confirmDelete = null;
			if (selectedPreset?._id === deletedId) {
				view = "list";
				selectedPreset = null;
			}
			await fetchPresets();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to delete preset";
		} finally {
			actionLoading = false;
		}
	}

	async function handleClone() {
		if (!cloneTarget || !cloneName.trim()) return;
		cloneLoading = true;
		actionError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/presets/${cloneTarget._id}/clone`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: cloneName.trim() }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to clone preset");
			}
			cloneTarget = null;
			cloneName = "";
			await fetchPresets();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to clone preset";
		} finally {
			cloneLoading = false;
		}
	}

	function handleEditorSave() {
		view = "list";
		editingPreset = null;
		fetchPresets();
	}

	function handleEditorCancel() {
		view = selectedPreset ? "detail" : "list";
		editingPreset = null;
	}

	function openEditor(preset?: Preset | null) {
		editingPreset = preset ?? null;
		view = "editor";
	}

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}

	function formatTaskType(type: string): string {
		return type.charAt(0).toUpperCase() + type.slice(1);
	}

	function getTeamName(teamIdVal: string | null | undefined): string {
		if (teamIdVal == null || teamIdVal === "") return orgName ?? "Organization";
		return teams.find((t) => t._id === teamIdVal)?.name ?? "Unknown Team";
	}

	function dismissError() {
		actionError = null;
	}

	function toWorkspace(preset: Preset): ScenarioWorkspace {
		return {
			_id: preset._id,
			name: preset.name,
			description: preset.description,
			scenarioId: preset.scenarioId,
			teamId: preset.teamId,
			shortlistedModelIds: preset.shortlistedModelIds,
			lastEvaluationId: preset.lastEvaluationId,
			validatedSelection: preset.validatedSelection,
			driftWatch: preset.driftWatch,
			createdAt: preset.createdAt,
			updatedAt: preset.updatedAt,
		};
	}

	function openPreset(preset: Preset) {
		if (preset.scenarioId) {
			window.location.href = getWorkspaceResumeUrl(toWorkspace(preset));
			return;
		}
		void viewPresetDetail(preset);
	}

	function isScenarioWorkspace(preset: Preset): boolean {
		return Boolean(preset.scenarioId);
	}

	$effect(() => {
		fetchPresets();
	});
</script>

{#if view === "editor"}
	<PresetEditor
		{orgId}
		{orgName}
		{teams}
		preset={editingPreset}
		onsave={handleEditorSave}
		oncancel={handleEditorCancel}
	/>
{:else if view === "detail" && selectedPreset}
	<div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
		<!-- Back button -->
		<button
			class="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 mb-4"
			onclick={() => { view = "list"; selectedPreset = null; }}
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
			Back to presets
		</button>

		<!-- Preset header -->
		<div class="flex items-start justify-between mb-6">
			<div>
				<h1 class="text-2xl font-bold text-slate-900 dark:text-white">{selectedPreset.name}</h1>
				{#if selectedPreset.description}
					<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">{selectedPreset.description}</p>
				{/if}
				<div class="flex items-center gap-3 mt-2">
					<span class="badge badge--info">{formatTaskType(selectedPreset.requirements.taskType)}</span>
					<span
						class="badge {selectedPreset.visibility === 'org'
							? 'badge--warning'
							: selectedPreset.visibility === 'team'
								? 'badge--success'
								: 'badge--info'}"
					>
						{selectedPreset.visibility === "org"
							? "Org-wide"
							: selectedPreset.visibility === "team"
								? "Team"
								: "Private"}
					</span>
					<span class="text-xs text-slate-500 dark:text-slate-400">
						{getTeamName(selectedPreset.teamId)}
					</span>
				</div>
			</div>
			<div class="flex items-center gap-2">
				{#if canEdit}
					<button class="btn btn--secondary text-sm" onclick={() => openEditor(selectedPreset)}>
						Edit
					</button>
				{/if}
				<button
					class="btn btn--secondary text-sm"
					onclick={() => { cloneTarget = selectedPreset; cloneName = `${selectedPreset!.name} (Copy)`; }}
				>
					Clone
				</button>
				{#if canDelete}
					<button
						class="btn btn--ghost text-sm text-danger"
						onclick={() => (confirmDelete = selectedPreset)}
					>
						Delete
					</button>
				{/if}
			</div>
		</div>

		<!-- Validation & governance -->
		<div class="card p-5 mb-6">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">
				Validation suite &amp; champion model
			</h2>
			<p class="text-xs text-slate-500 dark:text-slate-400 mb-4">
				Link a golden dataset as the canonical validation suite for drift-aware re-evaluation. After you accept an
				evaluation for this preset, the winning model is shown here as the validated selection.
			</p>

			{#if selectedPreset.validatedSelection}
				<div class="rounded-lg border border-green-200 dark:border-green-900/50 bg-green-50/50 dark:bg-green-900/20 px-4 py-3 mb-4">
					<p class="text-xs font-medium text-green-800 dark:text-green-200 uppercase tracking-wide mb-1">
						Validated selection
					</p>
					<p class="text-sm text-slate-800 dark:text-slate-200">
						Model <span class="font-mono">{selectedPreset.validatedSelection.modelId}</span>
						&middot; tier <span class="capitalize">{selectedPreset.validatedSelection.tier}</span>
						&middot; evaluation{" "}
						<a
							class="text-brand-600 hover:underline font-mono text-xs"
							href={`/app/evaluations/${selectedPreset.validatedSelection.evaluationId}`}
						>
							{selectedPreset.validatedSelection.evaluationId.slice(-8)}
						</a>
					</p>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
						Accepted {formatDate(selectedPreset.validatedSelection.acceptedAt)}
					</p>
				</div>

				<div class="mt-4">
					<DriftWatchPanel
						{orgId}
						workspaceId={selectedPreset._id}
						hasSavedModel={true}
						driftWatch={selectedPreset.driftWatch}
						compact
						onupdated={(watch) => {
							if (selectedPreset) {
								selectedPreset = { ...selectedPreset, driftWatch: watch };
							}
						}}
					/>
				</div>
			{:else}
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					No validated selection yet. Run an evaluation with this preset and accept a recommendation tier on the
					evaluation results page.
				</p>
			{/if}

			{#if canEdit}
				<h3 class="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide mb-2">
					Canonical golden dataset
				</h3>
				{#if canonicalError}
					<p class="text-sm text-danger mb-2">{canonicalError}</p>
				{/if}
				{#if governanceDatasetsLoading}
					<p class="text-sm text-slate-500">Loading datasets…</p>
				{:else}
					<div class="grid gap-3 sm:grid-cols-2">
						<div>
							<label for="gov-dataset" class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
								Dataset
							</label>
							<select
								id="gov-dataset"
								class="form-input w-full text-sm"
								bind:value={canonicalDatasetId}
								onchange={onCanonicalDatasetPicked}
							>
								<option value="">— Not linked —</option>
								{#each governanceDatasets as d (d._id)}
									<option value={d._id}>{d.name} (v{d.currentVersion})</option>
								{/each}
							</select>
						</div>
						<div>
							<label
								for="gov-version"
								class="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
							>
								Version
							</label>
							<input
								id="gov-version"
								type="number"
								min="1"
								class="form-input w-full text-sm"
								bind:value={canonicalDatasetVersion}
							/>
						</div>
					</div>
					<div class="flex flex-wrap gap-2 mt-3">
						<button
							type="button"
							class="btn btn--primary text-sm"
							disabled={canonicalSaving}
							onclick={saveCanonicalDataset}
						>
							{#if canonicalSaving}
								Saving…
							{:else}
								Save canonical link
							{/if}
						</button>
						{#if selectedPreset.canonicalDataset}
							<button
								type="button"
								class="btn btn--secondary text-sm"
								disabled={canonicalSaving}
								onclick={() => {
									canonicalDatasetId = "";
									void saveCanonicalDataset();
								}}
							>
								Remove link
							</button>
						{/if}
					</div>
				{/if}
			{:else}
				{#if selectedPreset.canonicalDataset}
					<p class="text-sm text-slate-700 dark:text-slate-300">
						Canonical dataset:{" "}
						<span class="font-mono text-xs">{normalizeId(selectedPreset.canonicalDataset.datasetId as unknown)}</span>
						&middot; v{selectedPreset.canonicalDataset.datasetVersion}
					</p>
				{:else}
					<p class="text-sm text-slate-500">No canonical dataset linked.</p>
				{/if}
			{/if}
		</div>

		<!-- Requirements summary -->
		<div class="card p-5 mb-6">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">Requirements</h2>
			<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
				{#if selectedPreset.requirements.minContextWindow}
					<div>
						<span class="text-slate-500 dark:text-slate-400">Min Context Window</span>
						<p class="font-medium text-slate-900 dark:text-white">{selectedPreset.requirements.minContextWindow.toLocaleString()} tokens</p>
					</div>
				{/if}
				{#if selectedPreset.requirements.maxBudget?.perRequestUsd}
					<div>
						<span class="text-slate-500 dark:text-slate-400">Max per Request</span>
						<p class="font-medium text-slate-900 dark:text-white">${selectedPreset.requirements.maxBudget.perRequestUsd}</p>
					</div>
				{/if}
				{#if selectedPreset.requirements.maxBudget?.monthlyUsd}
					<div>
						<span class="text-slate-500 dark:text-slate-400">Max Monthly</span>
						<p class="font-medium text-slate-900 dark:text-white">${selectedPreset.requirements.maxBudget.monthlyUsd}</p>
					</div>
				{/if}
				{#if selectedPreset.requirements.compliance?.hipaa || selectedPreset.requirements.compliance?.gdpr || selectedPreset.requirements.compliance?.soc2}
					<div>
						<span class="text-slate-500 dark:text-slate-400">Compliance</span>
						<div class="flex gap-1 mt-0.5">
							{#if selectedPreset.requirements.compliance?.hipaa}
								<span class="badge badge--info text-xs">HIPAA</span>
							{/if}
							{#if selectedPreset.requirements.compliance?.gdpr}
								<span class="badge badge--info text-xs">GDPR</span>
							{/if}
							{#if selectedPreset.requirements.compliance?.soc2}
								<span class="badge badge--info text-xs">SOC2</span>
							{/if}
						</div>
					</div>
				{/if}
				{#if selectedPreset.requirements.providers?.preferred?.length}
					<div>
						<span class="text-slate-500 dark:text-slate-400">Preferred Providers</span>
						<p class="font-medium text-slate-900 dark:text-white">{selectedPreset.requirements.providers.preferred.join(", ")}</p>
					</div>
				{/if}
				{#if selectedPreset.requirements.deployment?.type}
					<div>
						<span class="text-slate-500 dark:text-slate-400">Deployment</span>
						<p class="font-medium text-slate-900 dark:text-white">{selectedPreset.requirements.deployment.type}</p>
					</div>
				{/if}
			</div>
		</div>

		<!-- Match results -->
		<PresetMatchResults matches={selectedMatches} loading={detailLoading} />
	</div>
{:else}
	<div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
		<!-- Header -->
		<div class="flex items-center justify-between mb-6">
			<div>
				<h1 class="text-2xl font-bold text-slate-900 dark:text-white">My scenarios</h1>
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
					{presets.length} scenario workspace{presets.length !== 1 ? "s" : ""} — shortlist candidates, evaluate, and save your model choice
				</p>
			</div>
			<div class="flex items-center gap-2">
				<a href={FIND_ROUTES.new} class="btn btn--secondary text-sm">Find models</a>
				{#if canCreate}
					<button class="btn btn--primary" onclick={() => openEditor()}>
						<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.5v15m7.5-7.5h-15" />
						</svg>
						New workspace
					</button>
				{/if}
			</div>
		</div>

		<div class="mb-6">
			<WorkspaceFlowExplainer compact />
		</div>

		<!-- Action error banner -->
		{#if actionError}
			<div class="mb-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 flex items-center justify-between">
				<p class="text-sm text-red-800 dark:text-red-200">{actionError}</p>
				<button class="text-red-500 hover:text-red-700 p-1" onclick={dismissError} aria-label="Dismiss error">
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
		{/if}

		<!-- Content -->
		{#if error}
			<div class="card p-6 text-center">
				<p class="text-sm text-danger mb-3">{error}</p>
				<button class="btn btn--secondary text-sm" onclick={fetchPresets}>Retry</button>
			</div>
		{:else if loading && presets.length === 0}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each Array(6) as _}
					<div class="card p-5 animate-pulse">
						<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-3/4 mb-3"></div>
						<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-full mb-2"></div>
						<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/2 mb-4"></div>
						<div class="flex gap-2">
							<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-16"></div>
							<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-12"></div>
						</div>
					</div>
				{/each}
			</div>
		{:else if presets.length === 0}
			<div class="card p-12 text-center">
				<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75" />
				</svg>
				<h3 class="text-base font-medium text-slate-900 dark:text-white mb-1">No scenarios yet</h3>
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					Start from Find models to pick an application scenario and build a shortlist.
				</p>
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Find models</a>
			</div>
		{:else}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each presets as preset (preset._id)}
					{@const progress = isScenarioWorkspace(preset)
						? getWorkspaceProgress(toWorkspace(preset))
						: null}
					<button
						class="card p-5 text-left hover:shadow-md transition-shadow cursor-pointer"
						onclick={() => openPreset(preset)}
					>
						<div class="flex items-start justify-between gap-2 mb-2">
							<h3 class="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">{preset.name}</h3>
							<div class="flex flex-col items-end gap-1 shrink-0">
								{#if progress}
									<span class="badge text-xs {progressStageClass(progress.stage)}">
										{progress.label}
									</span>
								{:else}
									<span
										class="badge {preset.visibility === 'org'
											? 'badge--warning'
											: preset.visibility === 'team'
												? 'badge--success'
												: 'badge--info'} text-xs"
									>
										{preset.visibility === "org"
											? "Org"
											: preset.visibility === "team"
												? "Team"
												: "Private"}
									</span>
								{/if}
							</div>
						</div>
						{#if preset.description}
							<p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-3">{preset.description}</p>
						{/if}
						<div class="flex items-center gap-2 flex-wrap mb-3">
							<span class="badge badge--info text-xs">{formatTaskType(preset.requirements.taskType)}</span>
							{#if preset.requirements.compliance?.hipaa}
								<span class="badge text-xs bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200">HIPAA</span>
							{/if}
							{#if preset.requirements.compliance?.gdpr}
								<span class="badge text-xs bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200">GDPR</span>
							{/if}
							{#if preset.requirements.minContextWindow}
								<span class="badge text-xs bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300">
									{(preset.requirements.minContextWindow / 1000).toFixed(0)}K ctx
								</span>
							{/if}
						</div>
						<div class="flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
							<span>
								{#if preset.shortlistedModelIds?.length}
									{preset.shortlistedModelIds.length} shortlisted
								{:else}
									{getTeamName(preset.teamId)}
								{/if}
							</span>
							<span>
								{#if isScenarioWorkspace(preset)}
									Resume →
								{:else}
									{formatDate(preset.createdAt)}
								{/if}
							</span>
						</div>
					</button>
				{/each}
			</div>
		{/if}
	</div>
{/if}

<!-- Delete Confirmation Modal -->
{#if confirmDelete}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (confirmDelete = null)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-sm" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Confirm delete preset" tabindex="-1">
			<div class="modal-body text-center py-6">
				<div class="mx-auto w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/40 flex items-center justify-center mb-4">
					<svg class="w-6 h-6 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
					</svg>
				</div>
				<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">Delete preset?</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					<strong>{confirmDelete.name}</strong> will be permanently deleted. This action cannot be undone.
				</p>
			</div>
			<div class="modal-footer justify-center">
				<button class="btn btn--secondary" onclick={() => (confirmDelete = null)} disabled={actionLoading}>
					Cancel
				</button>
				<button class="btn btn--danger" onclick={handleDeletePreset} disabled={actionLoading}>
					{#if actionLoading}
						Deleting...
					{:else}
						Delete
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- Clone Modal -->
{#if cloneTarget}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => { cloneTarget = null; cloneName = ""; }} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-sm" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Clone preset" tabindex="-1">
			<div class="modal-body py-5">
				<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-4">Clone Preset</h3>
				<label for="clone-name" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
					New preset name
				</label>
				<input
					id="clone-name"
					type="text"
					class="form-input w-full"
					bind:value={cloneName}
					placeholder="Enter name for the cloned preset"
				/>
			</div>
			<div class="modal-footer justify-end">
				<button class="btn btn--secondary" onclick={() => { cloneTarget = null; cloneName = ""; }} disabled={cloneLoading}>
					Cancel
				</button>
				<button
					class="btn btn--primary"
					onclick={handleClone}
					disabled={cloneLoading || !cloneName.trim()}
				>
					{#if cloneLoading}
						Cloning...
					{:else}
						Clone
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
