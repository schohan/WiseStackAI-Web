<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import ModelMatcherExchangeDrawer from "./ModelMatcherExchangeDrawer.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		deleteModelMatcher,
		listWorkspaceModelMatchers,
		rerunModelMatcher,
		setModelMatcherArchived,
		type ModelMatcherRecord,
	} from "../../lib/model-matcher-api";
	import { listMatcherRuns } from "../../lib/model-matcher-runs";
	import { startModelMatcherPolling } from "../../lib/model-matcher-poll";
	import { SCORING_CATEGORIES } from "../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunModelMatcher?: boolean;
	}

	interface MatchWinner {
		name: string;
		provider: string;
		prompt: string;
		text?: string;
		error?: string;
		latencyMs?: number;
		tokenCount?: number;
		usage?: ModelMatcherRecord["outputs"][number]["usage"];
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		canRunModelMatcher = false,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let trials = $state<ModelMatcherRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	let actingId = $state<string | null>(null);
	let openMenuId = $state<string | null>(null);
	let exchangeTrialId = $state<string | null>(null);
	let exchangeOpener = $state<HTMLElement | null>(null);
	let editingId = $state<string | null>(null);
	let promptDraft = $state("");
	let view = $state<"active" | "archived">(
		typeof window !== "undefined" &&
			new URLSearchParams(window.location.search).get("view") === "archived"
			? "archived"
			: "active",
	);
	let loadSeq = 0;

	const exchange = $derived.by(() => {
		if (!exchangeTrialId) return null;
		const trial = trials.find((item) => item._id === exchangeTrialId);
		if (!trial) return null;
		const winner = matchWinner(trial);
		if (!winner?.text) return null;
		return { trial, winner };
	});

	async function load(archived: boolean, quiet = false) {
		const seq = ++loadSeq;
		if (!quiet) loading = true;
		error = null;
		try {
			const [{ workspace: ws }, list] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceModelMatchers(orgId, workspaceId, { archived }),
			]);
			if (seq !== loadSeq) return;
			workspace = ws;
			trials = list;
		} catch (err) {
			if (seq !== loadSeq) return;
			error = err instanceof Error ? err.message : "Failed to load matches";
		} finally {
			if (!quiet && seq === loadSeq) loading = false;
		}
	}

	function setView(next: "active" | "archived") {
		view = next;
		openMenuId = null;
		editingId = null;
		promptDraft = "";
		const url = new URL(window.location.href);
		if (next === "archived") url.searchParams.set("view", "archived");
		else url.searchParams.delete("view");
		window.history.replaceState({}, "", url);
	}

	function toggleMenu(id: string) {
		openMenuId = openMenuId === id ? null : id;
	}

	function closeMenuFromWindow(event: MouseEvent) {
		const target = event.target;
		if (target instanceof Element && target.closest("[data-match-menu]")) return;
		openMenuId = null;
	}

	function closeMenuOnEscape(event: KeyboardEvent) {
		if (event.key === "Escape") openMenuId = null;
	}

	async function archiveMatch(trial: ModelMatcherRecord) {
		if (!canRunModelMatcher || actingId) return;
		actingId = trial._id;
		actionError = null;
		openMenuId = null;
		try {
			await setModelMatcherArchived(orgId, trial._id, view !== "archived");
			await load(view === "archived", true);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not update this match";
		} finally {
			actingId = null;
		}
	}

	async function removeMatch(trial: ModelMatcherRecord) {
		if (!canRunModelMatcher || actingId) return;
		const running = trial.status === "queued" || trial.status === "running";
		const message = running
			? "Delete this match? The run will be cancelled and the match will be permanently removed."
			: "Delete this match? This permanently removes the prompt, outputs, and winner.";
		if (!confirm(message)) return;
		actingId = trial._id;
		actionError = null;
		openMenuId = null;
		try {
			await deleteModelMatcher(orgId, trial._id);
			await load(view === "archived", true);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not delete this match";
		} finally {
			actingId = null;
		}
	}

	$effect(() => {
		orgId;
		workspaceId;
		const archived = view === "archived";
		void load(archived);
	});

	const runningIds = $derived(
		trials
			.filter((trial) => trial.status === "queued" || trial.status === "running")
			.map((trial) => trial._id)
			.join("\n"),
	);

	$effect(() => {
		const archivedView = view === "archived";
		const ids = runningIds.split("\n").filter(Boolean);
		const stops = ids.map((id) =>
			startModelMatcherPolling(orgId, id, (next) => {
				const updated = next as ModelMatcherRecord;
				trials = trials.flatMap((item) => {
					if (item._id !== id) return [item];
					if (
						archivedView &&
						!updated.archivedAt &&
						updated.status !== "queued" &&
						updated.status !== "running"
					) {
						return [];
					}
					return [updated];
				});
			}),
		);
		return () => {
			for (const stop of stops) stop();
		};
	});

	function canEditMatch(trial: ModelMatcherRecord): boolean {
		return (
			canRunModelMatcher &&
			(trial.status === "completed" || trial.status === "failed" || trial.status === "cancelled")
		);
	}

	function startEdit(trial: ModelMatcherRecord) {
		if (!canEditMatch(trial)) return;
		openMenuId = null;
		if (exchangeTrialId === trial._id) closeExchange();
		editingId = trial._id;
		promptDraft = trial.prompt;
	}

	function cancelEdit() {
		editingId = null;
		promptDraft = "";
	}

	async function rerunMatch(trial: ModelMatcherRecord) {
		if (!canRunModelMatcher || actingId) return;
		const prompt = promptDraft.trim();
		if (!prompt) return;
		if (trial.status === "completed") {
			const confirmed = confirm(
				"Start a new run with the same models? Earlier runs stay on this match, and you can choose a winner from any of them.",
			);
			if (!confirmed) return;
		}
		actingId = trial._id;
		actionError = null;
		openMenuId = null;
		try {
			const next = await rerunModelMatcher(orgId, trial._id, { prompt });
			if (exchangeTrialId === trial._id) closeExchange();
			editingId = null;
			promptDraft = "";
			trials = trials.map((item) => (item._id === trial._id ? next : item));
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not run this match";
		} finally {
			actingId = null;
		}
	}

	function matchHref(trialId: string): string {
		return FIND_ROUTES.workspaceModelMatcherDetail(workspaceId, trialId);
	}

	function categoryLabel(categoryId: string): string {
		return SCORING_CATEGORIES.find((category) => category.id === categoryId)?.label ?? categoryId;
	}

	function statusLabel(status: string): string {
		switch (status) {
			case "queued":
				return "Queued";
			case "running":
				return "Running";
			case "completed":
				return "Completed";
			case "failed":
				return "Failed";
			case "cancelled":
				return "Cancelled";
			default:
				return status;
		}
	}

	function statusClass(status: string): string {
		switch (status) {
			case "completed":
				return "text-emerald-700 dark:text-emerald-400";
			case "running":
			case "queued":
				return "text-sky-700 dark:text-sky-400";
			case "failed":
				return "text-red-700 dark:text-red-400";
			default:
				return "text-slate-600 dark:text-slate-300";
		}
	}

	function formatDate(iso?: string): string {
		if (!iso) return "";
		return new Date(iso).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
		});
	}

	function providerLabel(slug: string): string {
		return slug
			.replace(/[-_]/g, " ")
			.replace(/\b\w/g, (char) => char.toUpperCase());
	}

	function matchWinner(trial: ModelMatcherRecord): MatchWinner | null {
		const inferenceId = trial.winnerInferenceId;
		if (!inferenceId) return null;
		const runs = listMatcherRuns(trial);
		const run =
			(trial.winnerRunId ? runs.find((item) => item.id === trial.winnerRunId) : undefined) ??
			runs.find((item) => item.isCurrent);
		if (!run) return null;
		const model = run.models.find((item) => item.inferenceId === inferenceId);
		const output = run.outputs.find((item) => item.inferenceId === inferenceId);
		const text = output?.text?.trim();
		return {
			name: model?.displayName ?? "Selected model",
			provider: model ? providerLabel(model.providerSlug) : "",
			prompt: run.prompt,
			text: text || undefined,
			error: output?.error,
			latencyMs: output?.latencyMs,
			tokenCount: output?.tokenCount,
			usage: output?.usage,
		};
	}

	function progressWidth(trial: ModelMatcherRecord): number {
		const total = trial.progress?.total ?? 0;
		if (total <= 0) return 0;
		return Math.min(100, Math.round(((trial.progress?.completed ?? 0) / total) * 100));
	}

	function openExchange(trialId: string, event: MouseEvent) {
		exchangeOpener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		exchangeTrialId = trialId;
	}

	function closeExchange() {
		exchangeTrialId = null;
		exchangeOpener?.focus();
		exchangeOpener = null;
	}
</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
>
	<WorkspaceTabPanel>
		{#if loading}
			<p class="text-sm text-slate-500">Loading…</p>
		{:else if error}
			<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
		{:else}
			<div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-4">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Model Matcher</h2>
					<p class="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
						{view === "archived"
							? "Archived matches stay out of the active list until you restore them."
							: "Find the best model for a prompt by running it against the models you select."}
					</p>
					<div class="mt-3 flex gap-2" role="group" aria-label="Match list">
						<button
							type="button"
							class="rounded-full px-3 py-1 text-xs font-medium {view === 'active'
								? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
								: 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700'}"
							aria-pressed={view === "active"}
							onclick={() => setView("active")}
						>
							Active
						</button>
						<button
							type="button"
							class="rounded-full px-3 py-1 text-xs font-medium {view === 'archived'
								? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
								: 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700'}"
							aria-pressed={view === "archived"}
							onclick={() => setView("archived")}
						>
							Archived
						</button>
					</div>
				</div>
				{#if canRunModelMatcher && view !== "archived"}
					<a
						href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)}
						class="btn btn--primary text-sm shrink-0"
					>
						New match
					</a>
				{/if}
			</div>

			{#if actionError}
				<div class="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
					{actionError}
				</div>
			{/if}

			{#if trials.length === 0}
				<div
					class="rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-10 text-center"
				>
					<p class="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
						{view === "archived"
							? "No archived matches."
							: "Pick models the same way you do for an evaluation, run one prompt, then add the winner to an evaluation shortlist. A new match starts from the top-ranked models in the category."}
					</p>
				</div>
			{:else}
				<ul class="space-y-3">
					{#each trials as trial (trial._id)}
						{@const winner = matchWinner(trial)}
						{@const prompt = trial.prompt.trim() || "Untitled match"}
						{@const menuOpen = openMenuId === trial._id}
						<li
							class="relative rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-gray-700 dark:bg-gray-900 sm:p-5 {menuOpen
								? 'z-20'
								: ''}"
						>
							<div class="flex items-center justify-between gap-3">
								<span class="inline-flex items-center gap-1.5 text-xs font-medium {statusClass(trial.status)}">
									<span class="size-1.5 rounded-full bg-current" aria-hidden="true"></span>
									{statusLabel(trial.status)}
								</span>
								<div class="flex items-center gap-2">
									{#if formatDate(trial.completedAt ?? trial.createdAt)}
										<p class="text-xs text-slate-600 dark:text-slate-300">
											{formatDate(trial.completedAt ?? trial.createdAt)}
										</p>
									{/if}
									{#if canRunModelMatcher}
										<div class="relative" data-match-menu>
											<button
												type="button"
												class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
												aria-label="Actions for this match"
												aria-haspopup="menu"
												aria-expanded={menuOpen}
												onclick={() => toggleMenu(trial._id)}
											>
												<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
													<path
														d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM10 8.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM11.5 15.5a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z"
													/>
												</svg>
											</button>
											{#if menuOpen}
												<div
													role="menu"
													class="absolute right-0 z-20 mt-1 w-36 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
												>
													{#if canEditMatch(trial)}
														<button
															type="button"
															role="menuitem"
															class="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
															disabled={actingId === trial._id}
															onclick={() => startEdit(trial)}
														>
															Edit
														</button>
													{/if}
													<button
														type="button"
														role="menuitem"
														class="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-gray-700/60"
														disabled={actingId === trial._id}
														onclick={() => archiveMatch(trial)}
													>
														{view === "archived" ? "Restore" : "Archive"}
													</button>
													<button
														type="button"
														role="menuitem"
														class="block w-full border-t border-slate-100 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-gray-700 dark:text-red-400 dark:hover:bg-red-950/40"
														disabled={actingId === trial._id}
														onclick={() => removeMatch(trial)}
													>
														Delete
													</button>
												</div>
											{/if}
										</div>
									{/if}
								</div>
							</div>

							{#if editingId === trial._id}
								<form
									class="mt-2"
									onsubmit={(event) => {
										event.preventDefault();
										void rerunMatch(trial);
									}}
								>
									<label class="sr-only" for="match-prompt-{trial._id}">Prompt</label>
									<textarea
										id="match-prompt-{trial._id}"
										bind:value={promptDraft}
										rows="4"
										autofocus
										class="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-gray-600 dark:bg-gray-900 dark:text-slate-100"
									></textarea>
									<div class="mt-2 flex flex-wrap items-center gap-2">
										<button
											type="submit"
											class="btn btn--primary text-sm"
											disabled={actingId === trial._id || !promptDraft.trim()}
										>
											{actingId === trial._id ? "Starting…" : "Run again"}
										</button>
										<button
											type="button"
											class="btn btn--secondary text-sm"
											disabled={actingId === trial._id}
											onclick={cancelEdit}
										>
											Cancel
										</button>
										<p class="text-xs text-slate-600 dark:text-slate-300">
											Starts a new run with the same models. Change models from the match page.
											Earlier runs stay available.
											{#if trial.creditsEstimated > 0}
												· {trial.creditsEstimated} credit{trial.creditsEstimated === 1 ? "" : "s"}
											{/if}
										</p>
									</div>
								</form>
							{:else}
								<a
									href={matchHref(trial._id)}
									class="mt-3 block text-base font-semibold leading-snug text-slate-900 line-clamp-2 hover:text-primary dark:text-white"
									title={prompt}
								>
									{prompt}
								</a>
							{/if}

							<div class="mt-3">
								{#if trial.status === "running" || trial.status === "queued"}
									<p class="text-sm text-slate-600 dark:text-slate-300">
										{#if trial.progress?.total}
											{trial.progress.completed} of {trial.progress.total} models
										{:else if trial.status === "queued"}
											Queued
										{:else}
											Running
										{/if}
									</p>
									{#if trial.progress?.total}
										<div
											class="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-200 dark:bg-gray-700"
										>
											<div class="h-full bg-primary" style="width: {progressWidth(trial)}%"></div>
										</div>
									{/if}
								{:else if trial.status === "failed"}
									<p class="text-sm text-red-600 dark:text-red-400">
										{trial.errorMessage || "This match failed."}
									</p>
								{:else if trial.status === "cancelled"}
									<p class="text-sm text-slate-600 dark:text-slate-300">This match was cancelled.</p>
								{:else if winner}
									<p class="text-xs font-medium text-slate-600 dark:text-slate-300">Winner</p>
									<p class="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
										{winner.name}{#if winner.provider}
											<span class="font-normal text-slate-600 dark:text-slate-300">
												· {winner.provider}</span
											>
										{/if}
									</p>
									{#if winner.text}
										<p class="mt-1 line-clamp-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
											{winner.text}
										</p>
										<button
											type="button"
											class="mt-2 text-xs font-medium text-primary hover:underline"
											onclick={(event) => openExchange(trial._id, event)}
										>
											View prompt and response
										</button>
									{:else if winner.error}
										<p class="mt-1 text-sm text-red-600 dark:text-red-400">{winner.error}</p>
									{:else}
										<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">No response recorded</p>
									{/if}
								{:else if trial.status === "completed"}
									<p class="text-sm font-medium text-slate-900 dark:text-white">No winner selected</p>
									<a
										href={matchHref(trial._id)}
										class="mt-1 inline-block text-xs font-medium text-primary hover:underline"
									>
										Choose a winner
									</a>
								{/if}
							</div>

							<div
								class="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-gray-700 dark:text-slate-300"
							>
								<p class="min-w-0 truncate">
									{categoryLabel(trial.categoryId)}
									<span aria-hidden="true"> · </span>
									{trial.models.map((model) => model.displayName).join(", ") ||
										`${trial.models.length} models`}
									{#if (trial.runs?.length ?? 0) > 0}
										<span aria-hidden="true"> · </span>
										{(trial.runs?.length ?? 0) + 1} runs
									{/if}
								</p>
								<div class="flex shrink-0 items-center gap-3">
									{#if canEditMatch(trial) && editingId !== trial._id}
										<button
											type="button"
											class="font-medium text-primary hover:underline"
											onclick={() => startEdit(trial)}
										>
											Edit
										</button>
									{/if}
									<a href={matchHref(trial._id)} class="font-medium text-primary hover:underline">
										Open match
									</a>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>

<ModelMatcherExchangeDrawer
	open={exchange != null}
	modelName={exchange?.winner.name ?? ""}
	provider={exchange?.winner.provider ?? ""}
	prompt={exchange?.winner.prompt ?? exchange?.trial.prompt ?? ""}
	context={exchange?.trial.context ?? ""}
	response={exchange?.winner.text ?? ""}
	latencyMs={exchange?.winner.latencyMs}
	tokenCount={exchange?.winner.tokenCount}
	usage={exchange?.winner.usage}
	matchHref={exchange ? matchHref(exchange.trial._id) : ""}
	canEdit={exchange != null && canEditMatch(exchange.trial)}
	onedit={() => {
		if (exchange) startEdit(exchange.trial);
	}}
	onclose={closeExchange}
/>
