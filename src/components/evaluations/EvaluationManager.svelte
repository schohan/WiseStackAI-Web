<script lang="ts">
	import EvaluationReport from "./EvaluationReport.svelte";
	import EvaluationWorkspacePicker from "./EvaluationWorkspacePicker.svelte";
	import WorkspaceEvaluationCard from "../find/WorkspaceEvaluationCard.svelte";
	import {
		FIND_ROUTES,
		evaluationsHref,
		resumeEvaluationCandidatesHref,
		startEvaluationHref,
		toWorkspaceEvaluationViewModel,
	} from "../../lib/find";
	import { evaluationRecordToWorkspaceEvaluation } from "../../lib/find/evaluation-mapper";
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import { fetchWorkspace } from "../../lib/find/workspace-api";

	interface Team {
		_id: string;
		name: string;
	}

	interface ModelResult {
		modelId: string;
		scores: Record<string, number>;
		rank: number;
	}

	interface Evaluation {
		_id: string;
		organizationId: string;
		teamId: string;
		projectId?: string;
		name: string;
		description?: string;
		presetId?: string;
		datasetId?: string;
		datasetVersion?: number;
		modelIds: string[];
		status: "draft" | "queued" | "running" | "completed" | "failed" | "cancelled";
		scenarioId?: string;
		shortlistedModelIds?: string[];
		championSelection?: { modelId: string; tier: string; acceptedAt: string };
		config?: {
			metrics: string[];
			runsPerSample: number;
			temperature?: number;
		};
		startedAt?: string;
		completedAt?: string;
		summary?: { modelResults: ModelResult[] };
		createdBy: string;
		createdAt: string;
		updatedAt: string;
	}

	interface Props {
		orgId: string;
		canRun: boolean;
		teams: Team[];
		activeTeamId?: string;
		activeTeamName?: string;
		/** When set, list is scoped to this workspace (overrides URL filter). */
		workspaceFilterId?: string;
		/** Hide outer page chrome when embedded in workspaces hub or workspace tab. */
		embedded?: boolean;
	}

	let {
		orgId,
		canRun,
		teams,
		activeTeamId,
		activeTeamName,
		workspaceFilterId: workspaceFilterIdProp,
		embedded = false,
	}: Props = $props();

	let evaluations = $state<Evaluation[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let workspaceFilterId = $state("");
	let workspaceFilterName = $state("");
	let showWorkspacePicker = $state(false);

	let view = $state<"list" | "report">("list");
	let selectedEvaluation = $state<Evaluation | null>(null);

	let confirmCancel = $state<Evaluation | null>(null);
	let actionLoading = $state(false);
	let actionError = $state<string | null>(null);

	const statusConfig: Record<
		Evaluation["status"],
		{ label: string; class: string }
	> = {
		draft: { label: "Draft", class: "bg-slate-200 text-slate-600 dark:bg-gray-700 dark:text-slate-300" },
		queued: { label: "Queued", class: "badge--warning" },
		running: { label: "Running", class: "badge--info" },
		completed: { label: "Completed", class: "badge--success" },
		failed: { label: "Failed", class: "badge--danger" },
		cancelled: { label: "Cancelled", class: "bg-slate-200 text-slate-600 dark:bg-gray-700 dark:text-slate-400" },
	};

	function readWorkspaceFilterFromUrl() {
		if (workspaceFilterIdProp) {
			workspaceFilterId = workspaceFilterIdProp;
			showWorkspacePicker = false;
			return;
		}
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		workspaceFilterId = params.get("workspaceId") ?? params.get("presetId") ?? "";
		showWorkspacePicker = params.get("pickWorkspace") === "1";
	}

	function clearPickWorkspaceParam() {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (!url.searchParams.has("pickWorkspace")) return;
		url.searchParams.delete("pickWorkspace");
		const qs = url.searchParams.toString();
		window.history.replaceState({}, "", qs ? `${url.pathname}?${qs}` : url.pathname);
	}

	function closeWorkspacePicker() {
		showWorkspacePicker = false;
		clearPickWorkspaceParam();
	}

	async function loadWorkspaceFilterLabel() {
		if (!workspaceFilterId) {
			workspaceFilterName = "";
			return;
		}
		try {
			const { workspace } = await fetchWorkspace(orgId, workspaceFilterId);
			workspaceFilterName = workspace.name;
		} catch {
			workspaceFilterName = "Scenario workspace";
		}
	}

	async function fetchEvaluations() {
		loading = true;
		error = null;
		try {
			const url = workspaceFilterId
				? `/api/orgs/${orgId}/evaluations?presetId=${encodeURIComponent(workspaceFilterId)}`
				: `/api/orgs/${orgId}/evaluations`;
			const res = await fetch(url);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { evaluations: Evaluation[] };
			evaluations = data.evaluations;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load evaluations";
		} finally {
			loading = false;
		}
	}

	function openSetup() {
		if (workspaceFilterId) {
			window.location.href = startEvaluationHref(workspaceFilterId, {
				returnTo: "evaluations",
			});
			return;
		}
		showWorkspacePicker = true;
		const url = new URL(window.location.href);
		url.searchParams.set("pickWorkspace", "1");
		window.history.replaceState({}, "", url.pathname + url.search);
	}

	function evaluationDetailHref(evaluation: Evaluation): string {
		const wsId = workspaceFilterId || evaluation.presetId;
		if (evaluation.status === "draft" && wsId) {
			return resumeEvaluationCandidatesHref(wsId, evaluation._id);
		}
		return FIND_ROUTES.evaluationResults(evaluation._id, wsId || undefined);
	}

	function evaluationActionLabel(evaluation: Evaluation): string {
		if (evaluation.status === "draft") return "Select models";
		if (evaluation.status === "completed") return "View results";
		return "Open";
	}

	function evaluationCardView(evaluation: Evaluation) {
		const workspaceId = workspaceFilterId || evaluation.presetId || "";
		return toWorkspaceEvaluationViewModel(
			workspaceId,
			evaluationRecordToWorkspaceEvaluation(
				evaluation as unknown as Record<string, unknown>,
			),
		);
	}

	function handleReportBack() {
		view = "list";
		selectedEvaluation = null;
		fetchEvaluations();
	}

	async function handleCancelEvaluation() {
		if (!confirmCancel) return;
		actionLoading = true;
		actionError = null;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/evaluations/${confirmCancel._id}`,
				{ method: "DELETE" },
			);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to cancel evaluation");
			}
			confirmCancel = null;
			await fetchEvaluations();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to cancel evaluation";
		} finally {
			actionLoading = false;
		}
	}

	function dismissError() {
		actionError = null;
	}

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}

	function getTeamName(teamIdVal: string): string {
		return teams.find((t) => t._id === teamIdVal)?.name ?? "Unknown Team";
	}

	$effect(() => {
		readWorkspaceFilterFromUrl();
		void loadWorkspaceFilterLabel();
		void fetchEvaluations();
	});
</script>

{#if view === "report" && selectedEvaluation}
	<EvaluationReport
		{orgId}
		evaluationId={selectedEvaluation._id}
		onback={handleReportBack}
	/>
{:else}
	<div class="{embedded ? '' : 'max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6'}">
		{#if workspaceFilterId && !embedded}
			<div
				class="mb-4 card p-4 border-primary/30 bg-primary/5 dark:bg-primary/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
				role="status"
			>
				<div class="min-w-0">
					<p class="text-sm font-medium text-slate-900 dark:text-white">
						Evaluations for workspace: {workspaceFilterName || "…"}
					</p>
					<p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
						Each evaluation compares models for one catalog scenario. Save a champion model per evaluation when a run completes.
						<span class="text-slate-400 dark:text-slate-500">·</span>
						<a href={FIND_ROUTES.hubWithFilter("all")} class="text-primary hover:underline">
							All workspaces
						</a>
					</p>
				</div>
				<a
					href={startEvaluationHref(workspaceFilterId, { returnTo: "evaluations" })}
					class="btn btn--primary text-sm shrink-0"
				>
					New evaluation
				</a>
			</div>
		{/if}

		{#if !workspaceFilterId && !embedded}
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				Evaluation runs belong to a
				<a href={FIND_ROUTES.hub} class="text-primary hover:underline">scenario workspace</a>
				or a
				<a href={REGISTRY_ROUTES.collections()} class="text-primary hover:underline">model collection</a>
				— curate candidates, then validate on your golden dataset when you need proof. This page is your run
				history across workspaces.
			</p>
		{/if}

		{#if showWorkspacePicker && canRun}
			<div class="mb-6">
				<EvaluationWorkspacePicker
					{orgId}
					{activeTeamId}
					suggestedWorkspaceId={workspaceFilterId || undefined}
					onclose={closeWorkspacePicker}
				/>
			</div>
		{/if}

		<!-- Header -->
		<div class="flex items-center justify-between mb-6">
			{#if !embedded}
				<div>
					<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Evaluations</h1>
					<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
						{evaluations.length} evaluation{evaluations.length !== 1 ? "s" : ""}
						{#if workspaceFilterId}
							for this workspace
						{:else if activeTeamName}
							for {activeTeamName}
						{/if}
					</p>
				</div>
			{:else}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					{evaluations.length} evaluation{evaluations.length !== 1 ? "s" : ""}
				</p>
			{/if}
			{#if canRun}
				{#if showWorkspacePicker}
					<button type="button" class="btn btn--ghost text-sm" onclick={closeWorkspacePicker}>
						Hide picker
					</button>
				{:else}
					<button type="button" class="btn btn--primary" onclick={openSetup}>
						<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 4.5v15m7.5-7.5h-15"
							/>
						</svg>
						New evaluation
					</button>
				{/if}
			{/if}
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
				<button class="btn btn--secondary text-sm" onclick={fetchEvaluations}>Retry</button>
			</div>
		{:else if loading && evaluations.length === 0}
			<div class="space-y-3">
				{#each Array(4) as _}
					<div class="card p-5 animate-pulse">
						<div class="flex items-center justify-between">
							<div class="space-y-2 flex-1">
								<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/3"></div>
								<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/2"></div>
							</div>
							<div class="h-6 bg-slate-200 dark:bg-gray-700 rounded w-20"></div>
						</div>
					</div>
				{/each}
			</div>
		{:else if evaluations.length === 0}
			<div class="card p-12 text-center">
				<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
				</svg>
				<h3 class="text-base font-medium text-slate-900 dark:text-white mb-1">No evaluations yet</h3>
				<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">
					{#if workspaceFilterId}
						Start with a catalog scenario, select models, then run on a golden dataset.
					{:else}
						Pick a workspace with models selected, or create one from the scenario catalog.
					{/if}
				</p>
				{#if canRun}
					{#if workspaceFilterId}
						<a
							href={startEvaluationHref(workspaceFilterId, { returnTo: "evaluations" })}
							class="btn btn--primary text-sm inline-flex"
						>
							New evaluation
						</a>
					{:else}
						<button type="button" class="btn btn--primary text-sm" onclick={openSetup}>
							Choose workspace to evaluate
						</button>
					{/if}
				{/if}
			</div>
		{:else}
			<div class="space-y-3">
				{#each evaluations as evaluation (evaluation._id)}
					{@const status = statusConfig[evaluation.status]}
					{#if workspaceFilterId || evaluation.presetId}
						<div class="relative">
							<WorkspaceEvaluationCard view={evaluationCardView(evaluation)} />
							{#if (evaluation.status === "queued" || evaluation.status === "running") && canRun}
								<div class="absolute right-5 top-16">
									<button
										type="button"
										class="btn btn--ghost btn--sm text-danger bg-white/90 dark:bg-gray-900/90"
										onclick={() => (confirmCancel = evaluation)}
										aria-label="Cancel evaluation"
									>
										Cancel
									</button>
								</div>
							{/if}
						</div>
					{:else}
						<div class="card p-5 w-full text-left">
							<div class="flex items-center justify-between gap-4">
								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-3 mb-1">
										<a
											href={evaluationDetailHref(evaluation)}
											class="text-sm font-semibold text-slate-900 dark:text-white truncate hover:text-primary dark:hover:text-primary"
											title={evaluationActionLabel(evaluation)}
										>
											{evaluation.name}
										</a>
										<span class="badge {status.class} text-xs shrink-0">{status.label}</span>
									</div>
									{#if evaluation.description}
										<p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mb-2">{evaluation.description}</p>
									{/if}
									<div class="flex items-center gap-3 text-xs text-slate-400 dark:text-slate-500 flex-wrap">
										{#if evaluation.presetId}
											<a
												href={evaluationsHref(evaluation.presetId)}
												class="text-primary hover:underline"
												onclick={(e) => e.stopPropagation()}
											>
												Workspace
											</a>
											<span>&middot;</span>
										{/if}
										<span>{getTeamName(evaluation.teamId)}</span>
										<span>&middot;</span>
										{#if evaluation.scenarioId}
											<span>{evaluation.scenarioId}</span>
											<span>&middot;</span>
										{/if}
										<span>{evaluation.shortlistedModelIds?.length ?? evaluation.modelIds.length} model{(evaluation.shortlistedModelIds?.length ?? evaluation.modelIds.length) !== 1 ? "s" : ""}</span>
										{#if evaluation.config?.metrics?.length}
											<span>&middot;</span>
											<span>{evaluation.config.metrics.length} metric{evaluation.config.metrics.length !== 1 ? "s" : ""}</span>
										{/if}
										{#if evaluation.championSelection}
											<span>&middot;</span>
											<span class="text-emerald-600 dark:text-emerald-400">
												Champion: {evaluation.championSelection.tier}
											</span>
										{/if}
										<span>&middot;</span>
										<span>{formatDate(evaluation.createdAt)}</span>
									</div>
								</div>
								<div class="flex items-center gap-2 shrink-0">
									{#if evaluation.status === "completed" && evaluation.summary}
										<span class="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
											Top: #{evaluation.summary.modelResults[0]?.rank ?? "—"}
										</span>
									{/if}
									{#if (evaluation.status === "queued" || evaluation.status === "running") && canRun}
										<button
											type="button"
											class="btn btn--ghost btn--sm text-danger"
											onclick={() => (confirmCancel = evaluation)}
											aria-label="Cancel evaluation"
										>
											Cancel
										</button>
									{/if}
								</div>
							</div>
						</div>
					{/if}
				{/each}
			</div>
		{/if}
	</div>
{/if}

<!-- Cancel Confirmation Modal -->
{#if confirmCancel}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (confirmCancel = null)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-sm" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Confirm cancel evaluation" tabindex="-1">
			<div class="modal-body text-center py-6">
				<div class="mx-auto w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/40 flex items-center justify-center mb-4">
					<svg class="w-6 h-6 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
					</svg>
				</div>
				<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">Cancel evaluation?</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					<strong>{confirmCancel.name}</strong> will be cancelled. This action cannot be undone.
				</p>
			</div>
			<div class="modal-footer justify-center">
				<button class="btn btn--secondary" onclick={() => (confirmCancel = null)} disabled={actionLoading}>
					Keep Running
				</button>
				<button class="btn btn--danger" onclick={handleCancelEvaluation} disabled={actionLoading}>
					{#if actionLoading}
						Cancelling...
					{:else}
						Cancel Evaluation
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}
