<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceBenchmarkCard from "../../lib/features/benchmarks/ui/WorkspaceBenchmarkCard.svelte";
	import { FIND_ROUTES, toWorkspaceBenchmarkViewModel } from "../../lib/find";
	import CandidateModelList from "./CandidateModelList.svelte";
	import CandidateActionBar from "./CandidateActionBar.svelte";
	import CollectionModelPicker from "./CollectionModelPicker.svelte";
	import type {
		PresetMatchResult,
		ScenarioWorkspace,
		WorkspaceBenchmark,
	} from "../../lib/find";
	import {
		fetchWorkspace,
		fetchWorkspaceMatches,
	} from "../../lib/find/workspace-api";
	import { updateBenchmarkModelSelection } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { benchmarkRecordToWorkspaceBenchmark } from "../../lib/features/benchmarks/ui/benchmark-mapper";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let benchmarkId = $state<string | null>(null);
	let benchmark = $state<WorkspaceBenchmark | null>(null);
	let scenarioId = $state<string>("");
	let matches = $state<PresetMatchResult[]>([]);
	let selectedIds = $state<Set<string>>(new Set());
	let loading = $state(true);
	let saving = $state(false);
	let saveMessage = $state<string | null>(null);
	let error = $state<string | null>(null);
	let collectionRows = $state<PresetMatchResult[]>([]);
	let collectionLabel = $state<string | null>(null);

	const matchModelIds = $derived(new Set(matches.map((m) => m.modelId)));
	const benchmarkView = $derived.by(() => {
		if (!benchmark) return null;
		return toWorkspaceBenchmarkViewModel(workspaceId, {
			...benchmark,
			shortlistedModelIds: Array.from(selectedIds),
		});
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams(window.location.search);
			benchmarkId = params.get("benchmarkId");
			benchmark = null;
			const { workspace: ws, matches: presetMatches } = await fetchWorkspace(
				orgId,
				workspaceId,
			);
			workspace = ws;
			if (!benchmarkId) {
				throw new Error("Open model selection from a specific benchmark.");
			}
			const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load benchmark");
			}
			const ev = benchmarkRecordToWorkspaceBenchmark(
				(await res.json()) as Record<string, unknown>,
			);
			benchmark = ev;
			scenarioId = ev.scenarioId ?? "";
			selectedIds = new Set(ev.shortlistedModelIds ?? []);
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
		if (!benchmarkId) {
			error = "Open this page from a benchmark (benchmarkId in URL).";
			return false;
		}
		saving = true;
		error = null;
		saveMessage = null;
		try {
			const updated = await updateBenchmarkModelSelection(
				orgId,
				benchmarkId,
				Array.from(selectedIds),
			);
			benchmark = updated;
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
		window.location.href = FIND_ROUTES.evaluate(workspaceId, {
			benchmarkId: benchmarkId ?? "",
			scenarioId,
			modelIds: ids.join(","),
		});
	}

	async function evaluateAllMatches() {
		const allIds = matches.map((m) => m.modelId);
		selectedIds = new Set(allIds);
		await evaluateCandidates(allIds);
	}

	async function skipBenchmark() {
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
			? `Benchmarks use ~1 credit per model × dataset sample (e.g. ${selectedIds.size} models × 500 samples ≈ ${(selectedIds.size * 500).toLocaleString()} credits). Exact cost shown in the wizard.`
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
	workspaceDescription={workspace?.description}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
<div class="flex flex-col min-h-[calc(100dvh-8rem)]">
	{#if workspace}
		<div class="mb-4 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 shrink-0">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-4">
				<div>
					<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
						Active benchmark · selecting models
					</p>
					<h1 class="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
						{benchmark?.name ?? "Model selection"}
					</h1>
					<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
						Shortlist models for this benchmark, then attach a dataset and run the comparison.
					</p>
				</div>
				<div class="flex flex-wrap gap-2 shrink-0">
					<a href={FIND_ROUTES.workspaceBenchmarks(workspaceId)} class="btn btn--ghost btn--sm">
						All benchmarks
					</a>
				</div>
			</div>
			{#if benchmarkView}
				<WorkspaceBenchmarkCard view={benchmarkView} compact highlight />
			{:else if !loading}
				<div class="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 p-4">
					<p class="text-sm text-slate-600 dark:text-slate-400">
						Choose a benchmark before selecting models.
					</p>
				</div>
			{/if}
		</div>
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
			onSkipBenchmark={skipBenchmark}
		/>
	</div>
</div>
</FindModelsWorkspaceLayout>
