<script lang="ts">
	import JourneyStepper from "./JourneyStepper.svelte";
	import JourneySelectionsSummary from "./JourneySelectionsSummary.svelte";
	import WorkspaceContextHeader from "./WorkspaceContextHeader.svelte";
	import { formatModelSelectionLabel } from "../../lib/find/journey-selections";
	import type { JourneySelectionRow } from "./JourneySelectionsSummary.svelte";
	import CandidateModelList from "./CandidateModelList.svelte";
	import CandidateActionBar from "./CandidateActionBar.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import type { PresetMatchResult, ScenarioWorkspace } from "../../lib/find";
	import {
		fetchWorkspace,
		fetchWorkspaceMatches,
		updateWorkspaceShortlist,
	} from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		workspaceId: string;
	}

	let { orgId, workspaceId }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let matches = $state<PresetMatchResult[]>([]);
	let selectedIds = $state<Set<string>>(new Set());
	let loading = $state(true);
	let saving = $state(false);
	let saveMessage = $state<string | null>(null);
	let error = $state<string | null>(null);

	const selectionRows = $derived.by(() => {
		if (!workspace) return [];
		const rows: JourneySelectionRow[] = [
			{ key: "scenario", label: "Scenario", value: workspace.name },
		];
		const savedIds = workspace.shortlistedModelIds ?? [];
		if (savedIds.length > 0) {
			rows.push({
				key: "models",
				label: "Shortlisted models",
				value: formatModelSelectionLabel(savedIds, matches),
			});
		} else if (selectedIds.size > 0) {
			rows.push({
				key: "models",
				label: "Shortlisted models",
				value: formatModelSelectionLabel(Array.from(selectedIds), matches),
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

	async function saveShortlist(): Promise<boolean> {
		saving = true;
		error = null;
		saveMessage = null;
		try {
			workspace = await updateWorkspaceShortlist(orgId, workspaceId, Array.from(selectedIds));
			saveMessage = `Shortlist saved (${selectedIds.size} model${selectedIds.size === 1 ? "" : "s"}).`;
			return true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save shortlist";
			return false;
		} finally {
			saving = false;
		}
	}

	async function evaluateCandidates() {
		if (selectedIds.size === 0) {
			error = "Select at least one model to evaluate.";
			return;
		}
		const ok = await saveShortlist();
		if (!ok) return;
		const modelIds = Array.from(selectedIds).join(",");
		const scenarioId = workspace?.scenarioId ?? "";
		window.location.href = FIND_ROUTES.evaluate(workspaceId, {
			scenarioId,
			modelIds,
		});
	}

	$effect(() => {
		load();
	});
</script>

<div
	class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col min-h-[calc(100dvh-3.5rem)]"
>
	{#if workspace}
		<JourneyStepper currentStep="candidates" workspaceId={workspaceId} />
		<JourneySelectionsSummary rows={selectionRows} />
		<WorkspaceContextHeader
			{workspace}
			subtitle="Review registry matches and shortlist candidates for evaluation."
		/>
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
		<CandidateModelList
			{matches}
			{loading}
			{selectedIds}
			onToggle={toggleModel}
			onSelectTop={selectTop}
			onClearSelection={clearSelection}
		/>
		<CandidateActionBar
			selectedCount={selectedIds.size}
			totalCount={matches.length}
			{saving}
			onSaveShortlist={saveShortlist}
			onEvaluate={evaluateCandidates}
		/>
	</div>
</div>
