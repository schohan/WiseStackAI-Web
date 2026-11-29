<script lang="ts">
	import FindModelsWorkspaceLayout from "../../../../components/find/FindModelsWorkspaceLayout.svelte";
	import JourneyStepper from "../../../../components/find/JourneyStepper.svelte";
	import WorkspaceFlowFrame from "../../../../components/find/WorkspaceFlowFrame.svelte";
	import WorkspaceStatusRail from "../../../../components/find/WorkspaceStatusRail.svelte";
	import BenchmarkWizard from "./BenchmarkWizard.svelte";
	import { FIND_ROUTES } from "../../../find";
	import type { ScenarioWorkspace } from "../../../find";
	import { fetchWorkspace } from "../../../find/workspace-api";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		teams: Team[];
		canCreateDataset?: boolean;
		activeTeamId?: string;
		activeTeamName?: string;
	}

	let { orgId, workspaceId, teams, canCreateDataset = false, activeTeamId, activeTeamName }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let benchmarkId = $state<string | null>(null);
	let initialModelIds = $state<string[]>([]);
	let initialScenarioId = $state<string>("");
	let initialDatasetId = $state<string | undefined>(undefined);
	let initialDatasetVersion = $state(0);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let wizardReady = $state(false);
	let returnToBenchmarks = $state(false);

	function syncWizardQueryParams() {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		let changed = false;
		if (!params.has("presetId")) {
			params.set("presetId", workspaceId);
			changed = true;
		}
		if (initialScenarioId && !params.has("scenarioId")) {
			params.set("scenarioId", initialScenarioId);
			changed = true;
		}
		if (initialModelIds.length && !params.has("modelIds")) {
			params.set("modelIds", initialModelIds.join(","));
			changed = true;
		}
		if (benchmarkId && !params.has("benchmarkId")) {
			params.set("benchmarkId", benchmarkId);
			changed = true;
		}
		if (changed) {
			const qs = params.toString();
			history.replaceState(null, "", `${window.location.pathname}?${qs}`);
		}
		wizardReady = true;
	}

	async function load() {
		loading = true;
		error = null;
		wizardReady = false;
		try {
			const params = new URLSearchParams(window.location.search);
			benchmarkId = params.get("benchmarkId");
			initialScenarioId = params.get("scenarioId") ?? "";
			const modelIdsParam = params.get("modelIds");
			if (modelIdsParam) {
				initialModelIds = modelIdsParam.split(",").filter(Boolean);
			}

			const { workspace: ws } = await fetchWorkspace(orgId, workspaceId);
			workspace = ws;

			if (benchmarkId) {
				const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}`);
				if (res.ok) {
					const ev = (await res.json()) as Record<string, unknown>;
					if (!initialScenarioId && ev.scenarioId) {
						initialScenarioId = String(ev.scenarioId);
					}
					if (initialModelIds.length === 0 && Array.isArray(ev.shortlistedModelIds)) {
						initialModelIds = ev.shortlistedModelIds.map(String);
					}
					const canon = ev.canonicalDataset as Record<string, unknown> | undefined;
					if (canon?.datasetId) {
						initialDatasetId = String(canon.datasetId);
						initialDatasetVersion = Number(canon.datasetVersion ?? 1);
					}
				}
			}

			syncWizardQueryParams();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
		} finally {
			loading = false;
		}
	}

	function goToCandidates() {
		if (returnToBenchmarks) {
			window.location.href = FIND_ROUTES.hubWorkspace(workspaceId, undefined, "benchmarks");
			return;
		}
		window.location.href = FIND_ROUTES.candidates(workspaceId);
	}

	function goToBenchmarks() {
		if (benchmarkId) {
			window.location.href = FIND_ROUTES.benchmarkResults(benchmarkId, workspaceId);
			return;
		}
		window.location.href = FIND_ROUTES.hubWorkspace(workspaceId, undefined, "benchmarks");
	}

	$effect(() => {
		if (typeof window !== "undefined") {
			returnToBenchmarks = new URLSearchParams(window.location.search).get("returnTo") === "benchmarks";
		}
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
	<WorkspaceFlowFrame
		{orgId}
		activeTeamId={activeTeamId ?? ""}
		selectedWorkspaceId={workspaceId}
		initialFilter="all"
	>
		<div>
			<JourneyStepper
				currentStep="evaluate"
				{workspaceId}
				lastBenchmarkId={benchmarkId ?? undefined}
			/>

			{#if error}
				<div class="card p-4 mb-4 border-danger/30 bg-danger/5">
					<p class="text-sm text-danger">{error}</p>
					<button type="button" class="btn btn--secondary text-sm mt-3" onclick={load}>Retry</button>
				</div>
			{:else if loading}
				<div class="card p-8 text-center">
					<p class="text-sm text-slate-600 dark:text-slate-400">Loading benchmark…</p>
				</div>
			{:else if workspace}
				<WorkspaceStatusRail {orgId} {workspace} />
				{#if wizardReady}
					<BenchmarkWizard
						{orgId}
						{teams}
						{canCreateDataset}
						initialModelIds={initialModelIds}
						initialTeamId={workspace.teamId}
						initialDatasetId={initialDatasetId}
						initialDatasetVersion={initialDatasetVersion}
						oncomplete={goToBenchmarks}
						oncancel={goToCandidates}
						cancelLabel={returnToBenchmarks ? "Back to benchmarks" : undefined}
					/>
				{/if}
			{/if}
		</div>
	</WorkspaceFlowFrame>
</FindModelsWorkspaceLayout>
