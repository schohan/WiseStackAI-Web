<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import JourneyStepper from "./JourneyStepper.svelte";
	import JourneySelectionsSummary from "./JourneySelectionsSummary.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import WorkspaceStatusRail from "./WorkspaceStatusRail.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { formatModelSelectionLabel } from "../../lib/find/journey-selections";
	import type { JourneySelectionRow } from "./JourneySelectionsSummary.svelte";
	import CandidateModelList from "./CandidateModelList.svelte";
	import CandidateActionBar from "./CandidateActionBar.svelte";
	import CollectionModelPicker from "./CollectionModelPicker.svelte";
	import type { PresetMatchResult, ScenarioWorkspace } from "../../lib/find";
	import {
		fetchWorkspace,
		fetchWorkspaceMatches,
		updateWorkspaceModelSelection,
	} from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let matches = $state<PresetMatchResult[]>([]);
	let selectedIds = $state<Set<string>>(new Set());
	let loading = $state(true);
	let saving = $state(false);
	let saveMessage = $state<string | null>(null);
	let error = $state<string | null>(null);
	let collectionRows = $state<PresetMatchResult[]>([]);
	let collectionLabel = $state<string | null>(null);

	const matchModelIds = $derived(new Set(matches.map((m) => m.modelId)));
	const labelModels = $derived([...matches, ...collectionRows]);

	const selectionRows = $derived.by(() => {
		if (!workspace) return [];
		const rows: JourneySelectionRow[] = [
			{ key: "scenario", label: "Scenario", value: workspace.name },
		];
		const savedIds = workspace.shortlistedModelIds ?? [];
		if (savedIds.length > 0) {
			rows.push({
				key: "models",
				label: "Selected models",
				value: formatModelSelectionLabel(savedIds, labelModels),
			});
		} else if (selectedIds.size > 0) {
			rows.push({
				key: "models",
				label: "Selected models",
				value: formatModelSelectionLabel(Array.from(selectedIds), labelModels),
			});
		}
		return rows;
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const { workspace: ws, matches: presetMatches } = await fetchWorkspace(
				orgId,
				workspaceId,
			);
			workspace = ws;
			const initial = new Set(ws.shortlistedModelIds ?? []);
			selectedIds = initial;
			matches =
				presetMatches ?? (await fetchWorkspaceMatches(orgId, workspaceId));
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load candidates";
		} finally {
			loading = false;
		}
	}

	function selectTop(count: number) {
		const top = [...matches]
			.sort((a, b) => b.fitScore - a.fitScore)
			.slice(0, count)
			.map((m) => m.modelId);
		selectedIds = new Set(top);
	}

	function clearSelection() {
		selectedIds = new Set();
	}

	function toggleModel(modelId: string) {
		const next = new Set(selectedIds);
		if (next.has(modelId)) next.delete(modelId);
		else next.add(modelId);
		selectedIds = next;
	}

	function mergeSelection(modelIds: string[]) {
		const next = new Set(selectedIds);
		for (const id of modelIds) next.add(id);
		selectedIds = next;
	}

	function handleCollectionRowsChange(rows: PresetMatchResult[], name: string | null) {
		collectionRows = rows;
		collectionLabel = name;
	}

	async function saveModelSelection(): Promise<boolean> {
		saving = true;
		error = null;
		saveMessage = null;
		try {
			workspace = await updateWorkspaceModelSelection(orgId, workspaceId, Array.from(selectedIds));
			saveMessage = `Model selection saved (${selectedIds.size} model${selectedIds.size === 1 ? "" : "s"}).`;
			return true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save model selection";
			return false;
		} finally {
			saving = false;
		}
	}

	async function evaluateCandidates(modelIdsOverride?: string[]) {
		const ids = modelIdsOverride ?? Array.from(selectedIds);
		if (ids.length === 0) {
			error = "Select at least one model to evaluate.";
			return;
		}
		if (!modelIdsOverride) {
			selectedIds = new Set(ids);
		}
		const ok = await saveModelSelection();
		if (!ok) return;
		const scenarioId = workspace?.scenarioId ?? "";
		window.location.href = FIND_ROUTES.evaluate(workspaceId, {
			scenarioId,
			modelIds: ids.join(","),
		});
	}

	async function evaluateAllMatches() {
		const allIds = matches.map((m) => m.modelId);
		selectedIds = new Set(allIds);
		await evaluateCandidates(allIds);
	}

	async function skipEvaluation() {
		if (selectedIds.size === 0) {
			error = "Select at least one model to save your selection.";
			return;
		}
		const ok = await saveModelSelection();
		if (!ok) return;
		saveMessage =
			"Model selection saved. You can evaluate later from this workspace.";
	}

	const creditsHint = $derived(
		selectedIds.size > 0
			? `Evaluations use ~1 credit per model × dataset sample (e.g. ${selectedIds.size} models × 500 samples ≈ ${(selectedIds.size * 500).toLocaleString()} credits). Exact cost shown in the wizard.`
			: null,
	);

	$effect(() => {
		load();
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
<div class="flex flex-col min-h-[calc(100dvh-8rem)]">
	{#if workspace}
		<JourneyStepper
			currentStep="candidates"
			workspaceId={workspaceId}
			lastEvaluationId={workspace.lastEvaluationId}
		/>
		<WorkspaceContextHeader
			{workspace}
			compact
			subtitle="Review registry matches and select models to evaluate."
		/>
		<WorkspaceStatusRail {orgId} {workspace} />
		<JourneySelectionsSummary rows={selectionRows} />
	{/if}

	{#if error}
		<div class="card p-4 mb-4 border-danger/30 bg-danger/5 shrink-0">
			<p class="text-sm text-danger">{error}</p>
		</div>
	{:else if saveMessage}
		<div class="card p-4 mb-4 border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/80 dark:bg-emerald-900/20 shrink-0">
			<p class="text-sm text-emerald-800 dark:text-emerald-200">{saveMessage}</p>
		</div>
	{/if}

	<div class="flex flex-col flex-1 min-h-0 gap-0">
		<CollectionModelPicker
			{orgId}
			{activeTeamId}
			matchModelIds={matchModelIds}
			{selectedIds}
			onMergeSelection={mergeSelection}
			onExtraRowsChange={handleCollectionRowsChange}
		/>
		<CandidateModelList
			{matches}
			{collectionRows}
			{collectionLabel}
			{loading}
			{selectedIds}
			onToggle={toggleModel}
			onSelectTop={selectTop}
			onClearSelection={clearSelection}
		/>
		<CandidateActionBar
			{workspaceId}
			selectedCount={selectedIds.size}
			totalCount={matches.length}
			{saving}
			estimatedCreditsHint={creditsHint}
			onSaveModelSelection={saveModelSelection}
			onEvaluate={() => evaluateCandidates()}
			onEvaluateAll={evaluateAllMatches}
			onSkipEvaluation={skipEvaluation}
		/>
	</div>
</div>
</FindModelsWorkspaceLayout>
