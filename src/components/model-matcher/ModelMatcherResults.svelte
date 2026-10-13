<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		addModelMatcherJudgment,
		cancelModelMatcher,
		deleteModelMatcher,
		fetchModelMatcher,
		setModelMatcherArchived,
		listWorkspaceEvaluationsForShortlist,
		setModelMatcherWinner,
		type ModelMatcherJudgment,
		type ModelMatcherRecord,
		type ModelMatcherSnapshotModel,
	} from "../../lib/model-matcher-api";
	import { startModelMatcherPolling } from "../../lib/model-matcher-poll";
	import type { ScenarioWorkspace } from "../../lib/find";
	import {
		MATCHER_ELO_MIN_VOTES,
		countDecisiveVotes,
		nextUnratedChallenger,
		rankModelsFromJudgments,
		type LeaderboardSource,
	} from "../../lib/modules/model-matcher/matcher-preference-ranking";

	interface Props {
		orgId: string;
		workspaceId: string;
		trialId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRunModelMatcher?: boolean;
	}

	let {
		orgId,
		workspaceId,
		trialId,
		activeTeamId,
		activeTeamName,
		canRunModelMatcher = false,
	}: Props = $props();

	type ViewMode = "compare" | "gallery";
	type FocusPane = "none" | "left" | "right";
	type StarValue = 1 | 2 | 3 | 4 | 5;

	let workspace = $state<ScenarioWorkspace | null>(null);
	let trial = $state<ModelMatcherRecord | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let winnerId = $state("");
	let evaluationId = $state("");
	let evaluations = $state<Array<{ _id: string; name: string; status: string }>>([]);
	let shortlistNote = $state<string | null>(null);
	let busy = $state(false);

	let viewMode = $state<ViewMode>("compare");
	let syncScroll = $state(true);
	let blindMode = $state(false);
	let namesRevealed = $state(true);
	let promptExpanded = $state(false);
	let focusPane = $state<FocusPane>("none");
	let leftId = $state("");
	let rightId = $state("");
	let leftStars = $state<StarValue | 0>(0);
	let rightStars = $state<StarValue | 0>(0);
	let leaderboardSource = $state<LeaderboardSource>("human");
	let panesInitialized = $state(false);

	let leftPaneEl = $state<HTMLElement | null>(null);
	let rightPaneEl = $state<HTMLElement | null>(null);
	let syncingScroll = false;

	const active = $derived(
		trial ? trial.status === "queued" || trial.status === "running" : false,
	);

	const judgments = $derived((trial?.judgments ?? []) as ModelMatcherJudgment[]);

	const successfulModels = $derived(
		trial
			? trial.models.filter((model) => {
					const out = trial.outputs.find((o) => o.inferenceId === model.inferenceId);
					return Boolean(out?.text) && !out?.error;
				})
			: [],
	);

	const rankRows = $derived(
		rankModelsFromJudgments(
			successfulModels.map((m) => ({
				inferenceId: m.inferenceId,
				displayName: m.displayName,
			})),
			judgments,
			leaderboardSource,
		),
	);

	const decisiveVotes = $derived(countDecisiveVotes(judgments, leaderboardSource));
	const hasJudgeVotes = $derived(judgments.some((j) => j.rater === "llm_judge"));
	const hasHumanVotes = $derived(judgments.some((j) => j.rater === "user"));

	const champId = $derived(rankRows[0]?.inferenceId ?? successfulModels[0]?.inferenceId ?? "");

	const pairProgress = $derived.by(() => {
		if (!champId || successfulModels.length < 2) {
			return { rated: 0, total: 0 };
		}
		const total = successfulModels.length - 1;
		let rated = 0;
		for (const model of successfulModels) {
			if (model.inferenceId === champId) continue;
			const paired = judgments.some(
				(j) =>
					j.rater === "user" &&
					((j.leftInferenceId === champId && j.rightInferenceId === model.inferenceId) ||
						(j.rightInferenceId === champId && j.leftInferenceId === model.inferenceId)),
			);
			if (paired) rated += 1;
		}
		return { rated, total };
	});

	const showModelNames = $derived(!blindMode || namesRevealed);

	const leftModel = $derived(successfulModels.find((m) => m.inferenceId === leftId) ?? null);
	const rightModel = $derived(successfulModels.find((m) => m.inferenceId === rightId) ?? null);

	function outputFor(inferenceId: string) {
		return trial?.outputs.find((o) => o.inferenceId === inferenceId);
	}

	function truncatePreview(text: string, maxLines = 6): string {
		const lines = text.split("\n");
		if (lines.length <= maxLines && text.length <= 480) return text;
		const clipped = lines.slice(0, maxLines).join("\n");
		return clipped.length > 480 ? `${clipped.slice(0, 480)}…` : `${clipped}\n…`;
	}

	function pickInitialPanes(models: ModelMatcherSnapshotModel[]) {
		if (models.length === 0) {
			leftId = "";
			rightId = "";
			return;
		}
		leftId = models[0].inferenceId;
		rightId = models[1]?.inferenceId ?? models[0].inferenceId;
	}

	function advanceToNextPair() {
		if (!trial || successfulModels.length < 2) return;
		const sourceJudgments = judgments.filter((j) => j.rater === "user");
		const currentChamp =
			rankModelsFromJudgments(
				successfulModels.map((m) => ({
					inferenceId: m.inferenceId,
					displayName: m.displayName,
				})),
				sourceJudgments,
				"human",
			)[0]?.inferenceId ?? successfulModels[0].inferenceId;
		const challenger = nextUnratedChallenger(
			successfulModels.map((m) => ({
				inferenceId: m.inferenceId,
				displayName: m.displayName,
			})),
			currentChamp,
			sourceJudgments,
			"human",
		);
		leftId = currentChamp;
		rightId = challenger ?? successfulModels.find((m) => m.inferenceId !== currentChamp)?.inferenceId ?? currentChamp;
		if (blindMode) namesRevealed = false;
		leftStars = 0;
		rightStars = 0;
		focusPane = "none";
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, t, evals] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				fetchModelMatcher(orgId, trialId),
				listWorkspaceEvaluationsForShortlist(orgId, workspaceId),
			]);
			workspace = ws;
			trial = t;
			winnerId = t.winnerInferenceId ?? "";
			evaluations = evals;
			const ok = t.models.filter((model) => {
				const out = t.outputs.find((o) => o.inferenceId === model.inferenceId);
				return Boolean(out?.text) && !out?.error;
			});
			if (!panesInitialized && ok.length > 0) {
				pickInitialPanes(ok);
				panesInitialized = true;
				if (blindMode) namesRevealed = false;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load match";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load();
	});

	$effect(() => {
		if (!trial || !active) return;
		const stop = startModelMatcherPolling(orgId, trialId, (next) => {
			trial = next as ModelMatcherRecord;
			if (!panesInitialized) {
				const ok = next.models.filter((model) => {
					const out = next.outputs.find((o) => o.inferenceId === model.inferenceId);
					return Boolean(out?.text) && !out?.error;
				});
				if (ok.length >= 2) {
					pickInitialPanes(ok);
					panesInitialized = true;
				}
			}
		});
		return () => stop();
	});

	function onPaneScroll(side: "left" | "right") {
		if (!syncScroll || syncingScroll) return;
		const source = side === "left" ? leftPaneEl : rightPaneEl;
		const target = side === "left" ? rightPaneEl : leftPaneEl;
		if (!source || !target) return;
		syncingScroll = true;
		target.scrollTop = source.scrollTop;
		requestAnimationFrame(() => {
			syncingScroll = false;
		});
	}

	async function onArchive() {
		if (!canRunModelMatcher || !trial) return;
		busy = true;
		error = null;
		try {
			trial = await setModelMatcherArchived(orgId, trialId, !trial.archivedAt);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not update this match";
		} finally {
			busy = false;
		}
	}

	async function onDelete() {
		if (!canRunModelMatcher || !trial) return;
		const running = trial.status === "queued" || trial.status === "running";
		const message = running
			? "Delete this match? The run will be cancelled and the match will be permanently removed."
			: "Delete this match? This permanently removes the prompt, outputs, and winner.";
		if (!confirm(message)) return;
		busy = true;
		error = null;
		try {
			await deleteModelMatcher(orgId, trialId);
			window.location.href = FIND_ROUTES.workspaceModelMatcher(workspaceId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not delete this match";
			busy = false;
		}
	}

	async function onCancel() {
		if (!canRunModelMatcher) return;
		busy = true;
		try {
			trial = await cancelModelMatcher(orgId, trialId);
		} catch (err) {
			error = err instanceof Error ? err.message : "Cancel failed";
		} finally {
			busy = false;
		}
	}

	async function onVote(preference: "left" | "right" | "tie" | "both_poor") {
		if (!canRunModelMatcher || !trial || !leftId || !rightId || leftId === rightId) return;
		busy = true;
		error = null;
		try {
			const stars =
				leftStars || rightStars
					? {
							...(leftStars ? { left: leftStars as StarValue } : {}),
							...(rightStars ? { right: rightStars as StarValue } : {}),
						}
					: undefined;
			trial = await addModelMatcherJudgment(orgId, trialId, {
				leftInferenceId: leftId,
				rightInferenceId: rightId,
				preference,
				stars,
				rater: "user",
			});
			namesRevealed = true;
			const top = rankModelsFromJudgments(
				successfulModels.map((m) => ({
					inferenceId: m.inferenceId,
					displayName: m.displayName,
				})),
				trial.judgments ?? [],
				"human",
			)[0];
			if (top && !winnerId) {
				winnerId = top.inferenceId;
			}
			advanceToNextPair();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save judgment";
		} finally {
			busy = false;
		}
	}

	async function onWinner() {
		if (!trial || !winnerId) return;
		busy = true;
		shortlistNote = null;
		try {
			const result = await setModelMatcherWinner(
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
				shortlistNote = "Winner recorded. Start a new evaluation to use it on a shortlist.";
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to set winner";
		} finally {
			busy = false;
		}
	}

	function openInCompare(inferenceId: string) {
		viewMode = "compare";
		focusPane = "none";
		if (!leftId || leftId === inferenceId) {
			leftId = inferenceId;
			rightId =
				successfulModels.find((m) => m.inferenceId !== inferenceId)?.inferenceId ?? inferenceId;
		} else {
			rightId = inferenceId;
		}
		if (blindMode) namesRevealed = false;
	}

	function modelLabel(model: ModelMatcherSnapshotModel | null, side: "A" | "B"): string {
		if (!model) return `Select model ${side}`;
		if (!showModelNames) return `Model ${side}`;
		return model.displayName;
	}

	function copyText(text: string) {
		void navigator.clipboard?.writeText(text);
	}

	function usd(value: number | null | undefined, digits = 4): string {
		return value == null ? "—" : `$${value.toFixed(digits)}`;
	}

	function setStar(side: "left" | "right", value: StarValue) {
		if (side === "left") {
			leftStars = leftStars === value ? 0 : value;
		} else {
			rightStars = rightStars === value ? 0 : value;
		}
	}

	function confirmTopAsWinner() {
		const top = rankRows[0];
		if (top) winnerId = top.inferenceId;
	}

	const breadcrumbTrail = $derived([
		{ label: "Model Matcher", href: FIND_ROUTES.workspaceModelMatcher(workspaceId) },
		{ label: "Match results" },
	]);

	const matchTitle = $derived.by(() => {
		if (!trial) return "Match results";
		const trimmed = trial.prompt.trim().replace(/\s+/g, " ");
		if (!trimmed) return "Match results";
		return trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed;
	});
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	{breadcrumbTrail}
>
	<WorkspaceTabPanel>
		<div class="mb-4">
			<a
				href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
				class="text-sm text-primary hover:underline"
			>
				← All matches
			</a>
		</div>

		{#if loading}
			<p class="text-sm text-slate-500">Loading…</p>
		{:else if error && !trial}
			<div class="card p-4 text-sm text-red-600">{error}</div>
		{:else if trial}
			<div class="flex flex-wrap items-start justify-between gap-3 mb-4">
				<div class="min-w-0">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white" title={trial.prompt}>
						{matchTitle}
					</h2>
					<p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
						{trial.status} · {trial.categoryId}
					</p>
				</div>
				{#if canRunModelMatcher}
					<div class="flex flex-wrap gap-2">
						{#if active}
							<button type="button" class="btn btn--secondary text-sm" onclick={onCancel} disabled={busy}>
								Cancel
							</button>
						{/if}
						<button type="button" class="btn btn--secondary text-sm" onclick={onArchive} disabled={busy}>
							{trial.archivedAt ? "Restore" : "Archive"}
						</button>
						<button type="button" class="btn btn--danger text-sm" onclick={onDelete} disabled={busy}>
							Delete
						</button>
					</div>
				{/if}
			</div>

			{#if trial.archivedAt}
				<div class="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-gray-700 dark:bg-gray-900/40 dark:text-slate-300">
					This match is archived and hidden from the active list.
				</div>
			{/if}

			<div class="rounded-lg border border-slate-200 dark:border-gray-700 p-4 mb-4 text-sm">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="font-medium text-slate-900 dark:text-white">Prompt</p>
					<div class="flex gap-2">
						<button
							type="button"
							class="btn text-xs"
							onclick={() => (promptExpanded = !promptExpanded)}
						>
							{promptExpanded ? "Collapse" : "Expand"}
						</button>
						<button type="button" class="btn text-xs" onclick={() => copyText(trial.prompt)}>
							Copy
						</button>
					</div>
				</div>
				{#if promptExpanded}
					<p class="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{trial.prompt}</p>
					{#if trial.context}
						<p class="mt-3 font-medium text-slate-900 dark:text-white">Context</p>
						<p class="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{trial.context}</p>
					{/if}
				{:else}
					<p class="mt-1 line-clamp-2 whitespace-pre-wrap text-slate-600 dark:text-slate-300">
						{trial.prompt}
					</p>
				{/if}
				{#if trial.promptProvenance}
					<p class="mt-2 text-xs text-slate-500">{trial.promptProvenance}</p>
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

			{#if trial.planningScenario}
				<p class="mb-3 text-xs text-slate-500">
					Projected with <span class="font-medium">{trial.planningScenario.name}</span>.
				</p>
			{/if}

			{#if error}
				<p class="mb-3 text-sm text-red-600">{error}</p>
			{/if}

			{#if successfulModels.length === 0}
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
							{:else}
								<p class="text-sm text-slate-400">Waiting for output…</p>
							{/if}
						</article>
					{/each}
				</div>
			{:else}
				<div class="mb-3 flex flex-wrap items-center gap-2 text-sm">
					<div
						class="inline-flex rounded-md border border-slate-200 dark:border-gray-700 p-0.5"
						role="group"
						aria-label="Results view mode"
					>
						<button
							type="button"
							class="rounded px-3 py-1.5 text-xs font-medium {viewMode === 'compare'
								? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
								: 'text-slate-600 dark:text-slate-300'}"
							onclick={() => (viewMode = "compare")}
						>
							Compare
						</button>
						<button
							type="button"
							class="rounded px-3 py-1.5 text-xs font-medium {viewMode === 'gallery'
								? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
								: 'text-slate-600 dark:text-slate-300'}"
							onclick={() => (viewMode = "gallery")}
						>
							Gallery
						</button>
					</div>
					{#if viewMode === "compare"}
						<label class="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
							<input type="checkbox" bind:checked={syncScroll} class="rounded border-slate-300" />
							Sync scroll
						</label>
						<label class="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
							<input
								type="checkbox"
								checked={blindMode}
								onchange={(e) => {
									blindMode = e.currentTarget.checked;
									namesRevealed = !blindMode;
								}}
								class="rounded border-slate-300"
							/>
							Blind
						</label>
					{/if}
				</div>

				{#if viewMode === "gallery"}
					<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
						{#each successfulModels as model}
							{@const out = outputFor(model.inferenceId)}
							{@const row = rankRows.find((r) => r.inferenceId === model.inferenceId)}
							<article
								class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 flex flex-col"
							>
								<header class="flex items-baseline justify-between gap-2 mb-2">
									<h3 class="font-medium text-sm">{model.displayName}</h3>
									<span class="text-xs text-slate-500">
										{#if row?.meanStars != null}
											★ {row.meanStars.toFixed(1)}
										{:else}
											{model.finalScore.toFixed(1)}
										{/if}
									</span>
								</header>
								<p
									class="text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-200 flex-1 line-clamp-6"
								>
									{truncatePreview(out?.text ?? "")}
								</p>
								{#if out?.usage || out?.latencyMs != null || out?.tokenCount != null}
									<div class="mt-3">
										<ResponseUsage
											latencyMs={out?.latencyMs}
											usage={out?.usage}
											tokenCount={out?.tokenCount}
										/>
									</div>
								{/if}
								{#if out?.observedTestRunCostUsd != null || out?.costProjection}
									<div class="mt-2 text-xs text-slate-500 space-y-0.5">
										<p>Observed run {usd(out.observedTestRunCostUsd, 6)}</p>
										{#if out.costProjection}
											<p>
												Projected {usd(out.costProjection.projectedCostPerRequestUsd, 6)}/request ·
												{usd(out.costProjection.projectedMonthlyCostUsd, 2)}/month ·
												{usd(out.costProjection.projectedAnnualCostUsd, 2)}/year
											</p>
										{/if}
										{#if out.tokenCostAssumption}<p>{out.tokenCostAssumption}</p>{/if}
									</div>
								{/if}
								<button
									type="button"
									class="btn text-xs mt-3 self-start"
									onclick={() => openInCompare(model.inferenceId)}
								>
									Open in Compare
								</button>
							</article>
						{/each}
					</div>
				{:else}
					{@const leftOut = leftId ? outputFor(leftId) : undefined}
					{@const rightOut = rightId ? outputFor(rightId) : undefined}
					<div
						class="grid gap-3 {focusPane === 'none'
							? 'lg:grid-cols-2'
							: ''} mb-3"
					>
						{#if focusPane !== "right"}
							<section
								class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 flex flex-col min-h-0 {focusPane ===
								'left'
									? 'lg:col-span-2'
									: ''}"
							>
								<header
									class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 dark:border-gray-800"
								>
									<div class="flex flex-wrap items-center gap-2 min-w-0">
										<span class="text-xs font-medium text-slate-500">A</span>
										{#if showModelNames}
											<select
												class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1 text-sm max-w-56"
												bind:value={leftId}
												aria-label="Model A"
											>
												{#each successfulModels as model}
													<option value={model.inferenceId} disabled={model.inferenceId === rightId}>
														{model.displayName}
													</option>
												{/each}
											</select>
										{:else}
											<span class="text-sm font-medium">{modelLabel(leftModel, "A")}</span>
										{/if}
										<div class="flex items-center gap-0.5" aria-label="Rate model A">
											{#each [1, 2, 3, 4, 5] as n}
												<button
													type="button"
													class="text-xs px-0.5 {leftStars >= n
														? 'text-amber-500'
														: 'text-slate-300 dark:text-slate-600'}"
													onclick={() => setStar("left", n as StarValue)}
													disabled={!canRunModelMatcher}
												>
													★
												</button>
											{/each}
										</div>
									</div>
									<div class="flex items-center gap-1 text-xs text-slate-400">
										{#if leftOut?.latencyMs != null}<span>{leftOut.latencyMs} ms</span>{/if}
										{#if leftOut?.tokenCount != null}<span>· {leftOut.tokenCount} tok</span>{/if}
										{#if leftModel && showModelNames}
											<span>· rank #{leftModel.rank}</span>
										{/if}
									</div>
									{#if leftOut?.costProjection}
										<p class="w-full text-xs text-slate-500">
											Run {usd(leftOut.observedTestRunCostUsd, 6)} · {usd(leftOut.costProjection.projectedCostPerRequestUsd, 6)}/request ·
											{usd(leftOut.costProjection.projectedMonthlyCostUsd, 2)}/month · {usd(leftOut.costProjection.projectedAnnualCostUsd, 2)}/year
										</p>
									{/if}
								</header>
								<div
									bind:this={leftPaneEl}
									class="overflow-y-auto p-3 text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-200"
									style="height: 55vh;"
									onscroll={() => onPaneScroll("left")}
								>
									{leftOut?.text ?? "No output"}
								</div>
								<footer
									class="flex flex-col gap-3 px-3 py-2 border-t border-slate-100 dark:border-gray-800"
								>
									<ResponseUsage
										latencyMs={leftOut?.latencyMs}
										usage={leftOut?.usage}
										tokenCount={leftOut?.tokenCount}
									/>
									<div class="flex flex-wrap gap-2">
									<button
										type="button"
										class="btn text-xs"
										onclick={() =>
											(focusPane = focusPane === "left" ? "none" : "left")}
									>
										{focusPane === "left" ? "Exit focus" : "Focus"}
									</button>
									<button
										type="button"
										class="btn text-xs"
										onclick={() => leftOut?.text && copyText(leftOut.text)}
										disabled={!leftOut?.text}
									>
										Copy
									</button>
									</div>
								</footer>
							</section>
						{/if}

						{#if focusPane !== "left"}
							<section
								class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 flex flex-col min-h-0 {focusPane ===
								'right'
									? 'lg:col-span-2'
									: ''}"
							>
								<header
									class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 dark:border-gray-800"
								>
									<div class="flex flex-wrap items-center gap-2 min-w-0">
										<span class="text-xs font-medium text-slate-500">B</span>
										{#if showModelNames}
											<select
												class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1 text-sm max-w-56"
												bind:value={rightId}
												aria-label="Model B"
											>
												{#each successfulModels as model}
													<option value={model.inferenceId} disabled={model.inferenceId === leftId}>
														{model.displayName}
													</option>
												{/each}
											</select>
										{:else}
											<span class="text-sm font-medium">{modelLabel(rightModel, "B")}</span>
										{/if}
										<div class="flex items-center gap-0.5" aria-label="Rate model B">
											{#each [1, 2, 3, 4, 5] as n}
												<button
													type="button"
													class="text-xs px-0.5 {rightStars >= n
														? 'text-amber-500'
														: 'text-slate-300 dark:text-slate-600'}"
													onclick={() => setStar("right", n as StarValue)}
													disabled={!canRunModelMatcher}
												>
													★
												</button>
											{/each}
										</div>
									</div>
									<div class="flex items-center gap-1 text-xs text-slate-400">
										{#if rightOut?.latencyMs != null}<span>{rightOut.latencyMs} ms</span>{/if}
										{#if rightOut?.tokenCount != null}<span>· {rightOut.tokenCount} tok</span>{/if}
										{#if rightModel && showModelNames}
											<span>· rank #{rightModel.rank}</span>
										{/if}
									</div>
									{#if rightOut?.costProjection}
										<p class="w-full text-xs text-slate-500">
											Run {usd(rightOut.observedTestRunCostUsd, 6)} · {usd(rightOut.costProjection.projectedCostPerRequestUsd, 6)}/request ·
											{usd(rightOut.costProjection.projectedMonthlyCostUsd, 2)}/month · {usd(rightOut.costProjection.projectedAnnualCostUsd, 2)}/year
										</p>
									{/if}
								</header>
								<div
									bind:this={rightPaneEl}
									class="overflow-y-auto p-3 text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-200"
									style="height: 55vh;"
									onscroll={() => onPaneScroll("right")}
								>
									{rightOut?.text ?? "No output"}
								</div>
								<footer
									class="flex flex-col gap-3 px-3 py-2 border-t border-slate-100 dark:border-gray-800"
								>
									<ResponseUsage
										latencyMs={rightOut?.latencyMs}
										usage={rightOut?.usage}
										tokenCount={rightOut?.tokenCount}
									/>
									<div class="flex flex-wrap gap-2">
									<button
										type="button"
										class="btn text-xs"
										onclick={() =>
											(focusPane = focusPane === "right" ? "none" : "right")}
									>
										{focusPane === "right" ? "Exit focus" : "Focus"}
									</button>
									<button
										type="button"
										class="btn text-xs"
										onclick={() => rightOut?.text && copyText(rightOut.text)}
										disabled={!rightOut?.text}
									>
										Copy
									</button>
									</div>
								</footer>
							</section>
						{/if}
					</div>

					{#if trial.status === "completed" && canRunModelMatcher && leftId && rightId && leftId !== rightId}
						<div
							class="sticky bottom-2 z-10 rounded-lg border border-slate-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 backdrop-blur p-3 mb-4 shadow-sm"
						>
							<div class="flex flex-wrap justify-center gap-2">
								<button
									type="button"
									class="btn btn--primary text-sm"
									disabled={busy}
									onclick={() => void onVote("left")}
								>
									A is better
								</button>
								<button
									type="button"
									class="btn text-sm"
									disabled={busy}
									onclick={() => void onVote("tie")}
								>
									Tie
								</button>
								<button
									type="button"
									class="btn btn--primary text-sm"
									disabled={busy}
									onclick={() => void onVote("right")}
								>
									B is better
								</button>
								<button
									type="button"
									class="btn text-sm"
									disabled={busy}
									onclick={() => void onVote("both_poor")}
								>
									Both poor
								</button>
							</div>
							<p class="mt-2 text-center text-xs text-slate-500">
								{#if pairProgress.total > 0}
									Progress: {pairProgress.rated} / {pairProgress.total} pairs vs current lead
									{#if pairProgress.rated < pairProgress.total}
										· next pair advances after vote
									{/if}
								{:else}
									Rate pairs to build a preference ranking
								{/if}
							</p>
						</div>
					{/if}
				{/if}

				{#if trial.status === "completed"}
					<section
						class="mt-4 rounded-lg border border-slate-200 dark:border-gray-700 p-4 space-y-3"
					>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Leaderboard</h3>
							<div
								class="inline-flex rounded-md border border-slate-200 dark:border-gray-700 p-0.5"
								role="group"
								aria-label="Leaderboard source"
							>
								<button
									type="button"
									class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'human'
										? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
										: 'text-slate-600 dark:text-slate-300'}"
									onclick={() => (leaderboardSource = "human")}
								>
									Human
								</button>
								{#if hasJudgeVotes}
									<button
										type="button"
										class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'llm_judge'
											? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
											: 'text-slate-600 dark:text-slate-300'}"
										onclick={() => (leaderboardSource = "llm_judge")}
									>
										Judge
									</button>
								{/if}
								{#if hasHumanVotes && hasJudgeVotes}
									<button
										type="button"
										class="rounded px-2 py-1 text-xs font-medium {leaderboardSource === 'both'
											? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
											: 'text-slate-600 dark:text-slate-300'}"
										onclick={() => (leaderboardSource = "both")}
									>
										Both
									</button>
								{/if}
							</div>
						</div>

						{#if rankRows.every((r) => r.games === 0)}
							<p class="text-sm text-slate-500">
								No preference votes yet. Compare two models and vote to rank them.
							</p>
						{:else}
							<div class="overflow-x-auto">
								<table class="w-full text-sm text-left">
									<thead>
										<tr class="text-xs text-slate-500 border-b border-slate-200 dark:border-gray-700">
											<th class="py-2 pr-3 font-medium">#</th>
											<th class="py-2 pr-3 font-medium">Model</th>
											<th class="py-2 pr-3 font-medium">W–L</th>
											<th class="py-2 pr-3 font-medium">
												{decisiveVotes < MATCHER_ELO_MIN_VOTES ? "Pref score" : "Elo"}
											</th>
											<th class="py-2 pr-3 font-medium">Stars</th>
											<th class="py-2 font-medium">Latency</th>
											<th class="py-2 font-medium">Projected / month</th>
										</tr>
									</thead>
									<tbody>
										{#each rankRows as row, i}
											{@const out = outputFor(row.inferenceId)}
											<tr
												class="border-b border-slate-100 dark:border-gray-800 {winnerId ===
												row.inferenceId
													? 'bg-slate-50 dark:bg-gray-800/40'
													: ''}"
											>
												<td class="py-2 pr-3 text-slate-500">{i + 1}</td>
												<td class="py-2 pr-3 font-medium text-slate-900 dark:text-white">
													{row.displayName}
												</td>
												<td class="py-2 pr-3 tabular-nums text-slate-600 dark:text-slate-300">
													{row.wins}–{row.losses}{#if row.ties > 0}
														· {row.ties}T{/if}
												</td>
												<td class="py-2 pr-3 tabular-nums">{row.elo}</td>
												<td class="py-2 pr-3 tabular-nums">
													{row.meanStars != null ? row.meanStars.toFixed(1) : "—"}
												</td>
												<td class="py-2 tabular-nums text-slate-500">
													{out?.latencyMs != null ? `${out.latencyMs} ms` : "—"}
												</td>
												<td class="py-2 tabular-nums text-slate-500">
													{usd(out?.costProjection?.projectedMonthlyCostUsd, 2)}
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
							{#if canRunModelMatcher && rankRows[0]}
								<button type="button" class="btn text-xs" onclick={confirmTopAsWinner}>
									Confirm #{1} as winner → shortlist
								</button>
							{/if}
						{/if}

						{#if canRunModelMatcher}
							<form
								class="pt-3 border-t border-slate-200 dark:border-gray-700 space-y-3 max-w-xl"
								onsubmit={(e) => {
									e.preventDefault();
									void onWinner();
								}}
							>
								<h4 class="text-sm font-semibold">Save winner</h4>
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
					</section>
				{/if}
			{/if}
		{/if}
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
