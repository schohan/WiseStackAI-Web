<script lang="ts">
	import { hasAnswer } from "../../lib/quick-compare-rules";
	import ProjectWorkList from "./ProjectWorkList.svelte";
	import ProjectWorkRow from "./ProjectWorkRow.svelte";
	import ProjectWorkRows from "./ProjectWorkRows.svelte";
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { listProjectPromptWatches, type PromptWatchView } from "../../lib/prompt-watch-api";
	import {
		comparisonFilterCounts,
		comparisonNextStep,
		matchesComparisonFilter,
		matchesSearch,
		SEARCH_THRESHOLD,
		watchedComparisons,
		type ComparisonFilter,
	} from "../../lib/find/project-tab-views";
	import { approvalOfChoice, comparisonApprovals, type ComparisonApproval } from "../../lib/comparison-outcome";
	import ProjectTabs from "./ProjectTabs.svelte";
	import { isArchivedProject } from "../../lib/find/project-stats";
	import { NO_ACCESS_REASON } from "../../lib/find/project-tabs";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import QuickCompareExchangeDrawer from "../quick-compare/QuickCompareExchangeDrawer.svelte";
	import QuickCompareWizard from "../quick-compare/QuickCompareWizard.svelte";
	import type { AttachmentLimits } from "../../lib/quick-compare-rules";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchProject } from "../../lib/find/project-api";
	import {
		deleteQuickCompare,
		listProjectQuickCompares,
		setQuickCompareArchived,
		type QuickCompareRecord,
	} from "../../lib/quick-compare-api";
	import { recordedWinner } from "../../lib/quick-compare-runs";
	import { watchQuickCompare } from "../../lib/quick-compare-poll";
	import { scenarioLabel } from "../../lib/find/scenario-label";
	import type { Project } from "../../lib/find";
	import type { ProjectHeading } from "../../lib/find/project-page-guard";
	import type { ProjectTabCounts } from "../../lib/find/project-tab-views";

	interface Props {
		orgId: string;
		projectId: string;
		initialCounts: ProjectTabCounts;
		heading: ProjectHeading;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		canRunQuickCompare?: boolean;
		/** For the composer an empty project shows in place of the list. */
		userId: string;
		attachmentLimits: AttachmentLimits;
	}

	interface MatchWinner {
		runNumber: number;
		name: string;
		provider: string;
		prompt: string;
		text?: string;
		assets?: QuickCompareRecord["outputs"][number]["assets"];
		/** It answered, so there is something to open. */
		answered: boolean;
		latencyMs?: number;
		tokenCount?: number;
		usage?: QuickCompareRecord["outputs"][number]["usage"];
	}

	let {
		orgId,
		projectId,
		initialCounts,
		heading,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		showBenchmarks,
		canRunQuickCompare = false,
		userId,
		attachmentLimits,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let trials = $state<QuickCompareRecord[]>([]);
	/** Model choice watches, to show which comparisons are watched. */
	let watches = $state<PromptWatchView[]>([]);
	/** Approval of each comparison's model choice. */
	let approvals = $state<Map<string, ComparisonApproval[]>>(new Map());
	let filter = $state<ComparisonFilter>("all");
	let query = $state("");

	const watched = $derived(watchedComparisons(watches));
	const items = $derived(
		trials.map((trial) => {
			const isWatched = watched.has(trial._id);
			return { trial, watched: isWatched, step: comparisonNextStep(trial, { approval: approvalOfChoice(approvals.get(trial._id), trial.winnerModelId)?.status, watched: isWatched }) };
		}),
	);
	const filterOptions = $derived(comparisonFilterCounts(items));
	const activeFilter = $derived(filterOptions.some((option) => option.id === filter) ? filter : "all");
	const visibleItems = $derived(
		items.filter(({ trial, step, watched: isWatched }) =>
			matchesComparisonFilter(activeFilter, step, isWatched) &&
			matchesSearch(query, [trial.name, trial.prompt, trial.choice?.name, matchWinner(trial)?.name])),
	);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	let actingId = $state<string | null>(null);
	let openMenuId = $state<string | null>(null);
	let exchangeTrialId = $state<string | null>(null);
	let exchangeOpener = $state<HTMLElement | null>(null);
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
		if (!winner?.answered) return null;
		return { trial, winner };
	});

	async function load(archived: boolean, quiet = false) {
		const seq = ++loadSeq;
		if (!quiet) loading = true;
		error = null;
		try {
			const [{ project: ws }, list, watchList, benchmarks] = await Promise.all([
				fetchProject(orgId, projectId),
				showQuickCompare ? listProjectQuickCompares(orgId, projectId, { archived }) : Promise.resolve([]),
				// Watched and approved markers are extras: the list still shows without them.
				showQuickCompare ? listProjectPromptWatches(orgId, projectId).then((r) => r.watches).catch(() => []) : Promise.resolve([]),
				showBenchmarks ? listProjectBenchmarks(orgId, projectId).catch(() => []) : Promise.resolve([]),
			]);
			if (seq !== loadSeq) return;
			project = ws;
			trials = list;
			watches = watchList;
			approvals = comparisonApprovals(benchmarks);
		} catch (err) {
			if (seq !== loadSeq) return;
			error = err instanceof Error ? err.message : "Failed to load comparisons";
		} finally {
			if (seq === loadSeq) loading = false;
		}
	}

	function setView(next: "active" | "archived") {
		view = next;
		filter = "all";
		query = "";
		actionError = null;
		openMenuId = null;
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

	async function archiveMatch(trial: QuickCompareRecord) {
		if (!canRunQuickCompare || actingId) return;
		actingId = trial._id;
		actionError = null;
		openMenuId = null;
		try {
			await setQuickCompareArchived(orgId, trial._id, view !== "archived");
			await load(view === "archived", true);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not update this comparison";
		} finally {
			actingId = null;
		}
	}

	async function removeMatch(trial: QuickCompareRecord) {
		if (!canRunQuickCompare || actingId) return;
		const running = trial.status === "queued" || trial.status === "running";
		const message = running
			? "Delete this comparison? The run will be cancelled and the comparison will be permanently removed."
			: "Delete this comparison? This permanently removes the prompt, outputs, and model choice.";
		if (!confirm(message)) return;
		actingId = trial._id;
		actionError = null;
		openMenuId = null;
		try {
			await deleteQuickCompare(orgId, trial._id);
			await load(view === "archived", true);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not delete this comparison";
		} finally {
			actingId = null;
		}
	}

	$effect(() => {
		orgId;
		projectId;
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
			watchQuickCompare(orgId, id, (next) => {
				const updated = next as QuickCompareRecord;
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

	function matchHref(trialId: string): string {
		return FIND_ROUTES.projectQuickCompareDetail(projectId, trialId);
	}

	function providerLabel(slug: string): string {
		return slug
			.replace(/[-_]/g, " ")
			.replace(/\b\w/g, (char) => char.toUpperCase());
	}

	function matchWinner(trial: QuickCompareRecord): MatchWinner | null {
		const selection = recordedWinner(trial);
		if (!selection) return null;
		const { run, model } = selection;
		const output = run.outputs.find((item) => item.inferenceId === model.inferenceId);
		const text = output?.text?.trim();
		return {
			runNumber: run.number,
			name: model.displayName,
			provider: providerLabel(model.providerSlug ?? ""),
			prompt: run.prompt,
			text: text || undefined,
			assets: output?.assets,
			answered: hasAnswer(output),
			latencyMs: output?.latencyMs,
			tokenCount: output?.tokenCount,
			usage: output?.usage,
		};
	}

	function progressWidth(trial: QuickCompareRecord): number {
		const total = trial.progress?.total ?? 0;
		if (total <= 0) return 0;
		return Math.min(100, Math.round(((trial.progress?.completed ?? 0) / total) * 100));
	}

	/** Opens the chosen answer; focus returns to the row's menu button. */
	function openExchange(trialId: string, opener: HTMLElement | null) {
		openMenuId = null;
		exchangeOpener = opener;
		exchangeTrialId = trialId;
	}

	function closeExchange() {
		exchangeTrialId = null;
		exchangeOpener?.focus();
		exchangeOpener = null;
	}
	const canCreate = $derived(
		!loading && !error && project && !isArchivedProject(project) &&
		canRunQuickCompare && view === "active",
	);
	/** An empty project opens on the composer: the first thing to do is compare models. */
	const showComposer = $derived(Boolean(canCreate) && trials.length === 0 && !actionError);
</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

{#snippet createAction()}
	{#if canCreate}
		<a href={FIND_ROUTES.projectQuickCompareNew(projectId)} class="btn btn--primary text-sm">Compare models</a>
	{/if}
{/snippet}

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name ?? heading.name}
	projectDescription={project ? project.description : heading.description}
	chrome="overview"
>
	<ProjectTabs {projectId} {initialCounts} current="overview" {showQuickCompare} {showBenchmarks} counts={view === "active" && !loading ? { comparisons: trials.length } : undefined} />
	<ProjectTabPanel>
		{#if !showQuickCompare}
			<div class="rounded-xl border border-slate-200 p-6 text-sm text-slate-600 dark:border-gray-700 dark:text-slate-300">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white">Comparing models isn't turned on for you</h2>
				<p class="mt-1">{NO_ACCESS_REASON}</p>
				{#if showBenchmarks}
					<a class="link mt-3 inline-block" href={FIND_ROUTES.projectBenchmarks(projectId)}>Open Benchmarks</a>
				{/if}
			</div>
		{:else if showComposer}
			<QuickCompareWizard
				embedded
				{userId}
				{orgId}
				{projectId}
				{activeTeamId}
				{activeTeamName}
				canRunQuickCompare
				{attachmentLimits}
			/>
			<p class="mt-6 text-xs text-slate-500 dark:text-slate-400">
				{#if showBenchmarks}
					Already have a set of test prompts with expected answers?
					<a class="link" href={FIND_ROUTES.projectBenchmarks(projectId)}>Run a benchmark</a> (advanced).
				{/if}
				<button type="button" class="link" onclick={() => setView("archived")}>Show archived comparisons</button>
			</p>
		{:else}
		<ProjectWorkList
			title="Comparisons"
			action={trials.length > 0 ? createAction : undefined}
			{view}
			onViewChange={setView}
			{loading}
			{error}
			onRetry={() => load(view === "archived")}
			empty={trials.length === 0 && !actionError}
			emptyTitle={view === "archived" ? "No archived comparisons" : "Compare models on your prompt"}
			emptyDescription={view === "active"
				? "Send one prompt, with optional files, to several models and read their answers side by side. Choose the best model, then watch it for changes."
				: undefined}
		>
			{#snippet emptyAction()}
				{#if canCreate}<a href={FIND_ROUTES.projectQuickCompareNew(projectId)} class="btn btn--primary text-sm">Compare models</a>{/if}
				{#if view === "active" && showBenchmarks}
					<p class="mt-4 text-xs text-slate-500 dark:text-slate-400">
						Already have a set of test prompts with expected answers?
						<a class="link" href={FIND_ROUTES.projectBenchmarks(projectId)}>Run a benchmark</a> (advanced).
					</p>
				{/if}
			{/snippet}

			{#if actionError}
				<p role="alert" class="notice notice--danger mb-3 px-3 py-2 text-sm">{actionError}</p>
			{/if}

			{#if trials.length > 1 || query}
				<div class="mb-3 flex flex-wrap items-center gap-3">
					{#if filterOptions.length > 1}
						<SegmentedControl
							label="Filter comparisons"
							options={filterOptions.map((option) => ({ id: option.id, label: `${option.label} (${option.count})` }))}
							value={activeFilter}
							onChange={(next) => (filter = next)}
						/>
					{/if}
					{#if trials.length > SEARCH_THRESHOLD || query}
						<input
							type="search"
							class="form-input w-full sm:ml-auto sm:w-64"
							placeholder="Search comparisons"
							aria-label="Search comparisons"
							bind:value={query}
						/>
					{/if}
				</div>
			{/if}

			{#if visibleItems.length === 0}
				<p class="panel panel--muted text-sm text-ink-muted">
					No comparisons match.
					<button type="button" class="link" onclick={() => { filter = "all"; query = ""; }}>Show all</button>
				</p>
			{:else}
			<ProjectWorkRows label="Comparison" outcomeHeading="Model choice">
				{#each visibleItems as { trial, step } (trial._id)}
					{@const winner = matchWinner(trial)}
					{@const prompt = trial.prompt.trim() || "Untitled comparison"}
					{@const menuOpen = openMenuId === trial._id}
					{@const runCount = (trial.runs?.length ?? 0) + 1}
					{@const title = trial.name?.trim() || prompt}
					<ProjectWorkRow
						{title}
						href={matchHref(trial._id)}
						subtitle={[
							title !== prompt ? prompt : null,
							scenarioLabel(trial.scenarioId),
							`${trial.models.length} ${trial.models.length === 1 ? "model" : "models"}`,
							`${runCount} ${runCount === 1 ? "run" : "runs"}`,
						].filter(Boolean).join(" · ")}
						status={trial.archivedAt ? { label: "Archived", class: "badge--neutral" } : null}
						outcome={winner ? (trial.choice?.name ?? winner.name) : null}
						outcomeDetail={winner ? [trial.choice ? winner.name : null, `run ${winner.runNumber}`].filter(Boolean).join(" · ") : null}
						next={{
							...step,
							href: step.kind === "choose" && canRunQuickCompare ? `${matchHref(trial._id)}#best-match-title`
								: step.kind === "awaiting" || step.kind === "changes" || step.kind === "approved" ? FIND_ROUTES.projectBenchmarks(projectId)
								: step.kind === "watching" ? FIND_ROUTES.projectWatches(projectId)
								: undefined,
						}}
						updatedAt={trial.updatedAt ?? trial.completedAt ?? trial.createdAt}
						{menuOpen}
						menu={matchMenu}
						extra={(step.kind === "running" && trial.progress?.total) || step.kind === "failed" ? matchExtra : undefined}
					/>
					{#snippet matchMenu()}
						<div class="relative shrink-0" data-match-menu>
							<button
								type="button"
								class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
								aria-label={`Actions for ${title}`}
								aria-haspopup="menu"
								aria-expanded={menuOpen}
								aria-controls={menuOpen ? `match-menu-${trial._id}` : undefined}
								onclick={() => toggleMenu(trial._id)}
							>
								<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
									<path d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM10 8.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM11.5 15.5a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z" />
								</svg>
							</button>
							{#if menuOpen}
								<div
									role="menu"
									id={`match-menu-${trial._id}`}
									class="menu-panel absolute right-0 mt-1 w-56"
								>
									<a role="menuitem" href={matchHref(trial._id)} class="menu-item">
										{trial.status === "completed" ? "View results" : "View comparison"}
									</a>
									{#if winner?.answered}
										<button
											type="button"
											role="menuitem"
											class="menu-item"
											onclick={(event) => openExchange(trial._id, (event.currentTarget as HTMLElement).closest("[data-match-menu]")?.querySelector("button") ?? null)}
										>
											View chosen answer
										</button>
									{/if}
									{#if canRunQuickCompare}
										<button
											type="button"
											role="menuitem"
											class="menu-item border-t border-line"
											disabled={actingId === trial._id}
											onclick={() => archiveMatch(trial)}
										>
											{view === "archived" ? "Restore" : "Archive"}
										</button>
										<button
											type="button"
											role="menuitem"
											class="menu-item menu-item--danger"
											disabled={actingId === trial._id}
											onclick={() => removeMatch(trial)}
										>
											Delete
										</button>
									{/if}
								</div>
							{/if}
						</div>
					{/snippet}
					{#snippet matchExtra()}
						{#if step.kind === "running"}
							<div class="meter max-w-xs" role="progressbar" aria-label="Latest run progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressWidth(trial)}>
								<span class="meter-fill" style="width: {progressWidth(trial)}%"></span>
							</div>
						{:else}
							<p class="text-error break-words">{trial.errorMessage || "The latest run failed."}</p>
						{/if}
					{/snippet}
				{/each}
			</ProjectWorkRows>
			{/if}
		</ProjectWorkList>
		{/if}
	</ProjectTabPanel>
</FindModelsProjectLayout>

<QuickCompareExchangeDrawer
	open={exchange != null}
	modelName={exchange?.winner.name ?? ""}
	provider={exchange?.winner.provider ?? ""}
	prompt={exchange?.winner.prompt ?? exchange?.trial.prompt ?? ""}
	context={exchange?.trial.context ?? ""}
	response={exchange?.winner.text ?? ""}
	assets={exchange?.winner.assets}
	latencyMs={exchange?.winner.latencyMs}
	tokenCount={exchange?.winner.tokenCount}
	usage={exchange?.winner.usage}
	matchHref={exchange ? matchHref(exchange.trial._id) : ""}
	onclose={closeExchange}
/>
