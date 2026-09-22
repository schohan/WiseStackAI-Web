<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceSubNav from "../find/WorkspaceSubNav.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		cancelTrial,
		fetchTrial,
		listWorkspaceEvaluationsForShortlist,
		setTrialWinner,
		type TrialRecord,
	} from "../../lib/trial-api";
	import { startTrialPolling } from "../../lib/trial-poll";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		trialId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunTrials?: boolean;
	}

	let {
		orgId,
		workspaceId,
		trialId,
		activeTeamId,
		activeTeamName,
		canRunTrials = false,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let trial = $state<TrialRecord | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let winnerId = $state("");
	let evaluationId = $state("");
	let evaluations = $state<Array<{ _id: string; name: string; status: string }>>([]);
	let shortlistNote = $state<string | null>(null);
	let busy = $state(false);

	const active = $derived(
		trial ? trial.status === "queued" || trial.status === "running" : false,
	);

	const successfulModels = $derived(
		trial
			? trial.models.filter((model) => {
					const out = trial.outputs.find((o) => o.inferenceId === model.inferenceId);
					return Boolean(out?.text) && !out?.error;
				})
			: [],
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, t, evals] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				fetchTrial(orgId, trialId),
				listWorkspaceEvaluationsForShortlist(orgId, workspaceId),
			]);
			workspace = ws;
			trial = t;
			winnerId = t.winnerInferenceId ?? "";
			evaluations = evals;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load trial";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});

	$effect(() => {
		if (!trial || !active) return;
		const stop = startTrialPolling(orgId, trialId, (next) => {
			trial = next as TrialRecord;
		});
		return () => stop();
	});

	async function onCancel() {
		if (!canRunTrials) return;
		busy = true;
		try {
			trial = await cancelTrial(orgId, trialId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Cancel failed";
		} finally {
			busy = false;
		}
	}

	async function onWinner() {
		if (!trial || !winnerId) return;
		busy = true;
		shortlistNote = null;
		try {
			const result = await setTrialWinner(
				orgId,
				trialId,
				winnerId,
				evaluationId || undefined,
			);
			trial = result.trial;
			if (result.shortlistStatus === "appended") {
				shortlistNote = "Winner added to the evaluation shortlist.";
			} else if (result.shortlistStatus === "unresolved") {
				shortlistNote =
					"Winner recorded. This inference model could not be mapped to a catalog model for evaluations.";
			} else {
				shortlistNote =
					"Winner recorded. Start a new evaluation to use it on a shortlist.";
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to set winner";
		} finally {
			busy = false;
		}
	}

	function outputFor(inferenceId: string) {
		return trial?.outputs.find((o) => o.inferenceId === inferenceId);
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
>
	<WorkspaceSubNav {workspaceId} {orgId} activeTab="trials" showTrials={true} />
	<WorkspaceTabPanel>
		{#if loading}
			<p class="text-sm text-slate-500">Loading…</p>
		{:else if error && !trial}
			<div class="card p-4 text-sm text-red-600">{error}</div>
		{:else if trial}
			<div class="flex flex-wrap items-start justify-between gap-3 mb-4">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Trial results</h2>
					<p class="text-sm text-slate-500 mt-1">{trial.status} · {trial.categoryId}</p>
				</div>
				<div class="flex gap-2">
					{#if active && canRunTrials}
						<button type="button" class="btn text-sm" onclick={onCancel} disabled={busy}>
							Cancel
						</button>
					{/if}
					<a href={FIND_ROUTES.workspaceTrials(workspaceId)} class="btn text-sm">All trials</a>
				</div>
			</div>

			<div class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 mb-4 text-sm">
				<p class="font-medium text-slate-900 dark:text-white">Prompt</p>
				<p class="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{trial.prompt}</p>
				{#if trial.context}
					<p class="mt-3 font-medium text-slate-900 dark:text-white">Context</p>
					<p class="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{trial.context}</p>
				{/if}
				{#if trial.progress?.total}
					<p class="mt-3 text-xs text-slate-500">
						Progress {trial.progress.completed}/{trial.progress.total}
					</p>
				{/if}
			</div>

			{#if trial.errorMessage}
				<p class="mb-3 text-sm text-amber-700 dark:text-amber-300">{trial.errorMessage}</p>
			{/if}

			{#if error}
				<p class="mb-3 text-sm text-red-600">{error}</p>
			{/if}

			<div class="grid gap-3 md:grid-cols-2">
				{#each trial.models as model}
					{@const out = outputFor(model.inferenceId)}
					<article
						class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4"
					>
						<header class="flex items-baseline justify-between gap-2 mb-2">
							<h3 class="font-medium text-sm">{model.rank}. {model.displayName}</h3>
							<span class="text-xs text-slate-500">{model.finalScore.toFixed(1)}</span>
						</header>
						{#if out?.error}
							<p class="text-sm text-red-600">{out.error}</p>
						{:else if out?.text}
							<p class="text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-200">{out.text}</p>
							{#if out.latencyMs != null || out.tokenCount != null}
								<p class="mt-2 text-xs text-slate-400">
									{#if out.latencyMs != null}{out.latencyMs} ms{/if}
									{#if out.latencyMs != null && out.tokenCount != null}
										<span aria-hidden="true"> · </span>
									{/if}
									{#if out.tokenCount != null}{out.tokenCount} tokens{/if}
								</p>
							{/if}
						{:else}
							<p class="text-sm text-slate-400">Waiting for output…</p>
						{/if}
					</article>
				{/each}
			</div>

			{#if trial.status === "completed" && canRunTrials}
				<form
					class="mt-6 rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3 max-w-xl"
					onsubmit={(e) => {
						e.preventDefault();
						void onWinner();
					}}
				>
					<h3 class="text-sm font-semibold">Pick a winner</h3>
					<select
						bind:value={winnerId}
						class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
					>
						<option value="">Select a model</option>
						{#each successfulModels as model}
							<option value={model.inferenceId}>{model.displayName}</option>
						{/each}
					</select>
					<select
						bind:value={evaluationId}
						class="block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
					>
						<option value="">Add to latest draft evaluation (if any)</option>
						{#each evaluations as ev}
							<option value={ev._id}>{ev.name} ({ev.status})</option>
						{/each}
					</select>
					<div class="flex flex-wrap gap-2">
						<button type="submit" class="btn btn--primary text-sm" disabled={!winnerId || busy}>
							Save winner
						</button>
						{#if winnerId}
							<a
								href={FIND_ROUTES.workspaceEvaluationNew(workspaceId)}
								class="btn text-sm"
							>
								Start evaluation
							</a>
						{/if}
					</div>
					{#if shortlistNote}
						<p class="text-xs text-slate-500">{shortlistNote}</p>
					{/if}
				</form>
			{/if}
		{/if}
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
