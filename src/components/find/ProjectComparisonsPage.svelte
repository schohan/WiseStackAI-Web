<script lang="ts">
	import { tick } from "svelte";
	import { hasAnswer } from "../../lib/quick-compare-rules";
	import ProjectWorkList from "./ProjectWorkList.svelte";
	import ProjectWorkRow from "./ProjectWorkRow.svelte";
	import ProjectWorkRows from "./ProjectWorkRows.svelte";
	import ProjectApprovalsSummary from "./ProjectApprovalsSummary.svelte";
	import DecisionHistory from "../decisions/DecisionHistory.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import { deleteBenchmarkDefinition, discardBenchmarkDraft, listProjectBenchmarks, setBenchmarkArchived } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { listProjectPromptWatches, type PromptWatchView } from "../../lib/prompt-watch-api";
	import { matchesSearch, SEARCH_THRESHOLD, watchedComparisons } from "../../lib/find/project-tab-views";
	import {
		comparisonIdOf,
		comparisonRows,
		listFilterCounts,
		matchesListFilter,
		rowAction,
		rowHref,
		testRunStage,
		testsWithoutComparison,
		type ListFilter,
		type ListRow,
	} from "../../lib/find/comparison-list";
	import { comparisonApprovals } from "../../lib/comparison-outcome";
	import { pendingProposal } from "../../lib/find/pending-proposal";
	import { approvedModelModelLabel } from "../../lib/find/project-home";
	import { isCurrentApproval } from "../../lib/find/approval-scope";
	import type { ProjectBenchmark } from "../../lib/find/types";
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
		canRunBenchmarks?: boolean;
		canExportBrief?: boolean;
		/** Names the teams in the decision history. */
		teams: { _id: string; name: string }[];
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
		canRunBenchmarks = false,
		canExportBrief = false,
		teams,
		userId,
		attachmentLimits,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let trials = $state<QuickCompareRecord[]>([]);
	/** Model choice watches, to show which comparisons are watched. */
	let watches = $state<PromptWatchView[]>([]);
	/** The project's dataset tests, decisions made without one, and their approvals. Archived ones are apart. */
	let benchmarks = $state<ProjectBenchmark[]>([]);
	let archivedBenchmarks = $state<ProjectBenchmark[]>([]);
	/** Archived comparisons, whose tests stay with them. Loaded only when a test asks for one. */
	let archivedIds = $state<ReadonlySet<string>>(new Set());
	const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
	const asked = params.get("show");
	let view = $state<"active" | "archived">(params.get("view") === "archived" ? "archived" : "active");
	let filter = $state<ListFilter>(asked === "tests" || asked === "awaiting" ? asked : "all");
	let query = $state("");

	const rows = $derived.by(() => {
		const shown = new Set(trials.map((trial) => trial._id));
		const archived = view === "archived";
		return comparisonRows({
			comparisons: trials,
			benchmarks: archived ? [...benchmarks, ...archivedBenchmarks] : benchmarks,
			own: archived ? testsWithoutComparison(archivedBenchmarks, shown) : testsWithoutComparison(benchmarks, new Set([...shown, ...archivedIds])),
			approvals: comparisonApprovals(benchmarks),
			watched: watchedComparisons(watches),
		});
	});
	const filterOptions = $derived(listFilterCounts(rows));
	const activeFilter = $derived(filterOptions.some((option) => option.id === filter) ? filter : "all");
	const visibleRows = $derived(
		rows.filter((row) =>
			matchesListFilter(activeFilter, row) &&
			matchesSearch(query, [
				...row.tests.map((test) => test.name),
				...(row.comparison ? [row.comparison.name, row.comparison.prompt, row.comparison.choice?.name, matchWinner(row.comparison)?.name] : []),
			])),
	);
	/** Every model waiting for approval, also one whose comparison is archived or gone. */
	const waiting = $derived(benchmarks.flatMap((record) => {
		const pending = pendingProposal(record);
		return pending && pending.proposal.status !== "changes_requested" ? [{ record, runId: pending.runId }] : [];
	}));
	let approvalsOpen = $state(false);
	let approvalsEl = $state<HTMLElement>();
	const hasApprovals = $derived(benchmarks.some((record) => record.approvedModel || record.recommendation || pendingProposal(record)));

	async function showApprovals() {
		approvalsOpen = true;
		await tick();
		approvalsEl?.scrollIntoView({ block: "start" });
		approvalsEl?.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
	}
	let loading = $state(true);
	let error = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	let actingId = $state<string | null>(null);
	let openMenuId = $state<string | null>(null);
	let exchangeTrialId = $state<string | null>(null);
	let exchangeOpener = $state<HTMLElement | null>(null);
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
			const [{ project: ws }, list, watchList, tests, archivedTests] = await Promise.all([
				fetchProject(orgId, projectId),
				showQuickCompare ? listProjectQuickCompares(orgId, projectId, { archived }) : Promise.resolve([]),
				// The watched marker is an extra: the list still shows without it.
				showQuickCompare ? listProjectPromptWatches(orgId, projectId).then((r) => r.watches).catch(() => []) : Promise.resolve([]),
				showBenchmarks ? listProjectBenchmarks(orgId, projectId) : Promise.resolve([]),
				showBenchmarks && archived ? listProjectBenchmarks(orgId, projectId, { archived: true }) : Promise.resolve([]),
			]);
			const listed = new Set(list.map((trial) => trial._id));
			const parentUnknown = !archived && tests.some((test) => {
				const parent = comparisonIdOf(test);
				return parent && !listed.has(parent);
			});
			const hidden = parentUnknown && showQuickCompare
				? await listProjectQuickCompares(orgId, projectId, { archived: true })
				: [];
			if (seq !== loadSeq) return;
			project = ws;
			trials = list;
			watches = watchList;
			benchmarks = tests;
			archivedBenchmarks = archivedTests;
			archivedIds = new Set(hidden.map((trial) => trial._id));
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
		url.searchParams.delete("show");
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

	/** Runs one change to a row, then reads the list again. */
	async function change(row: ListRow<QuickCompareRecord>, action: () => Promise<unknown>, failed: string): Promise<void> {
		if (actingId) return;
		actingId = row.id;
		actionError = null;
		openMenuId = null;
		try {
			await action();
			await load(view === "archived", true);
		} catch (err) {
			actionError = err instanceof Error ? err.message : failed;
		} finally {
			actingId = null;
		}
	}

	const archiveRow = (row: ListRow<QuickCompareRecord>) =>
		change(row, () => row.comparison
			? setQuickCompareArchived(orgId, row.id, view !== "archived")
			: setBenchmarkArchived(orgId, row.id, view !== "archived"), "Could not update this item");

	let confirmRow = $state<ListRow<QuickCompareRecord> | null>(null);
	let confirmOpen = $state(false);

	/** A test never run is only a draft. */
	const isDraft = (row: ListRow<QuickCompareRecord>) => !row.comparison && row.tests[0].status === "draft" && !row.tests[0].runs?.length;

	const confirmText = $derived.by(() => {
		if (!confirmRow) return "";
		const active = confirmRow.stage.kind === "running" || confirmRow.stage.kind === "testing";
		if (isDraft(confirmRow)) return "This setup has not been run. It is removed for good.";
		if (!confirmRow.comparison) return `${active ? "The run in progress is cancelled. " : ""}The dataset test and its results are removed for good.`;
		const kept = confirmRow.tests.length > 0 ? " Its dataset tests stay in the list on their own." : "";
		return `${active ? "The run in progress is cancelled. " : ""}The prompt, answers, votes and model choice are removed for good.${kept}`;
	});

	function askDelete(row: ListRow<QuickCompareRecord>) {
		openMenuId = null;
		confirmRow = row;
		confirmOpen = true;
	}

	async function deleteRow() {
		const row = confirmRow;
		if (!row) return;
		await change(row, () => row.comparison
			? deleteQuickCompare(orgId, row.id)
			: isDraft(row) ? discardBenchmarkDraft(orgId, row.id) : deleteBenchmarkDefinition(orgId, row.id), "Could not delete this item");
		confirmOpen = false;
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
			watchQuickCompare(orgId, id, (updated) => {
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

	const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

	/** What a row says about itself, whichever kind it is. */
	function describe(row: ListRow<QuickCompareRecord>): { title: string; subtitle: string; model: string | null; modelDetail: string | null } {
		const line = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");
		const trial = row.comparison;
		if (!trial) {
			const test = row.tests[0];
			const models = (test.shortlistedModelIds?.length ? test.shortlistedModelIds : test.modelIds ?? []).length;
			const runs = test.runs?.length ?? 0;
			const approved = isCurrentApproval(test.approvedModel) ? approvedModelModelLabel(test) : null;
			const proposedId = pendingProposal(test)?.proposal.modelId;
			const proposed = proposedId && test.runs?.flatMap((run) => run.modelSnapshots ?? []).find((model) => model.modelId === proposedId)?.displayName;
			return {
				title: test.name,
				subtitle: line(["Dataset test", scenarioLabel(test.scenarioId), models > 0 && plural(models, "model"), runs > 1 && plural(runs, "run"), row.watched && "Watched"]),
				model: proposed || approved,
				modelDetail: proposed ? "Proposed" : null,
			};
		}
		const prompt = trial.prompt.trim() || "Untitled comparison";
		const title = trial.name?.trim() || prompt;
		const winner = matchWinner(trial);
		// A dataset test can end with another model than the comparison's own choice.
		const tested = row.approval && row.approval.modelId !== trial.winnerModelId ? row.approval : null;
		return {
			title,
			subtitle: line([
				title !== prompt && prompt,
				scenarioLabel(trial.scenarioId),
				plural(trial.models.length, "model"),
				trial.runs?.length ? plural(trial.runs.length + 1, "prompt run") : null,
				row.tests.length > 0 && plural(row.tests.length, "dataset test"),
				row.watched && "Watched",
			]),
			model: tested ? (tested.modelName ?? "Model from a dataset test") : winner ? (trial.choice?.name ?? winner.name) : null,
			modelDetail: tested ? "From a dataset test" : winner && trial.choice ? winner.name : null,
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
	/** Test runs go on by themselves; read the list again until none is left. */
	const testsRunning = $derived(benchmarks.some((test) => testRunStage(test).kind === "testing"));
	$effect(() => {
		if (!testsRunning) return;
		const timer = setInterval(() => { if (!document.hidden) void load(view === "archived", true); }, 10_000);
		return () => clearInterval(timer);
	});

	const open = $derived(!loading && !error && project !== null && !isArchivedProject(project) && view === "active");
	const canCreate = $derived(open && canRunQuickCompare);
	const canStartTest = $derived(open && canRunBenchmarks);
	/** An empty project opens on the composer: the first thing to do is compare models. */
	const showComposer = $derived(canCreate && rows.length === 0 && !hasApprovals && !actionError);
</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

{#snippet createAction()}
	{#if canStartTest}
		<a href={FIND_ROUTES.projectDatasetTestNew(projectId)} class="btn {canCreate ? 'btn--secondary' : 'btn--primary'} text-sm">Start with a dataset</a>
	{/if}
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
	<ProjectTabs {projectId} {initialCounts} current="overview" {showQuickCompare} {showBenchmarks} counts={view === "active" && !loading && !error ? { comparisons: rows.length } : undefined} />
	<ProjectTabPanel>
		{#if !showQuickCompare && !showBenchmarks}
			<div class="panel text-sm text-ink-muted">
				<h2 class="card-title">Comparing models isn't turned on for you</h2>
				<p class="mt-1">{NO_ACCESS_REASON}</p>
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
				{#if canStartTest}
					Already have test cases?
					<a class="link" href={FIND_ROUTES.projectDatasetTestNew(projectId)}>Start with a dataset</a>.
				{/if}
				<button type="button" class="link" onclick={() => setView("archived")}>Show archived</button>
			</p>
		{:else}
		{#if waiting.length > 0 && view === "active" && !loading}
			<div class="notice notice--warning mb-4 flex flex-wrap items-center justify-between gap-3">
				<p>{waiting.length === 1 ? "1 model is waiting for approval." : `${waiting.length} models are waiting for approval.`}</p>
				{#if waiting.length === 1}
					{@const { record, runId } = waiting[0]}
					<a class="btn btn--secondary btn--sm" href={runId ? FIND_ROUTES.projectBenchmarkRunResults(projectId, record._id, runId) : FIND_ROUTES.projectBenchmarkDetail(projectId, record._id)}>Review</a>
				{:else}
					<button type="button" class="btn btn--secondary btn--sm" onclick={() => void showApprovals()}>Review</button>
				{/if}
			</div>
		{/if}
		<ProjectWorkList
			title="Comparisons"
			action={rows.length > 0 ? createAction : undefined}
			{view}
			onViewChange={setView}
			{loading}
			{error}
			onRetry={() => load(view === "archived")}
			empty={rows.length === 0 && !actionError}
			emptyTitle={view === "archived" ? "Nothing archived" : "No comparisons yet"}
			emptyDescription={view === "active"
				? "Read several models' answers to one prompt side by side, or score them on a dataset. Then choose the best one."
				: undefined}
		>
			{#snippet emptyAction()}
				<div class="flex flex-wrap justify-center gap-2">{@render createAction()}</div>
			{/snippet}

			{#if actionError}
				<p role="alert" class="notice notice--danger mb-3 px-3 py-2 text-sm">{actionError}</p>
			{/if}

			{#if rows.length > 1 || query}
				<div class="mb-3 flex flex-wrap items-center gap-3">
					{#if filterOptions.length > 1}
						<SegmentedControl
							label="Filter comparisons"
							options={filterOptions.map((option) => ({ id: option.id, label: `${option.label} (${option.count})` }))}
							value={activeFilter}
							onChange={(next) => (filter = next)}
						/>
					{/if}
					{#if rows.length > SEARCH_THRESHOLD || query}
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

			{#if visibleRows.length === 0}
				<p class="panel panel--muted text-sm text-ink-muted">
					No comparisons match.
					<button type="button" class="link" onclick={() => { filter = "all"; query = ""; }}>Show all</button>
				</p>
			{:else}
			<ProjectWorkRows label="Comparison" outcomeHeading="Model">
				{#each visibleRows as row (row.id)}
					{@const trial = row.comparison}
					{@const text = describe(row)}
					{@const title = text.title}
					{@const winner = trial ? matchWinner(trial) : null}
					{@const menuOpen = openMenuId === row.id}
					{@const canChange = trial ? canRunQuickCompare : canRunBenchmarks}
					{@const href = rowHref(projectId, row, canRunBenchmarks)}
					{@const stage = row.stage.kind}
					<ProjectWorkRow
						{title}
						{href}
						subtitle={text.subtitle}
						status={view === "archived" ? { label: "Archived", class: "badge--neutral" } : null}
						outcome={text.model}
						outcomeDetail={text.modelDetail}
						stage={row.stage}
						action={view === "archived" ? null : rowAction(projectId, row, { compare: canRunQuickCompare, test: canRunBenchmarks })}
						updatedAt={row.updatedAt}
						{menuOpen}
						menu={matchMenu}
						extra={(stage === "running" && trial?.progress?.total) || stage === "failed" ? matchExtra : undefined}
					/>
					{#snippet matchMenu()}
						<div class="relative shrink-0" data-match-menu>
							<button
								type="button"
								class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
								aria-label={`Actions for ${title}`}
								aria-haspopup="menu"
								aria-expanded={menuOpen}
								aria-controls={menuOpen ? `match-menu-${row.id}` : undefined}
								onclick={() => toggleMenu(row.id)}
							>
								<svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
									<path d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM10 8.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM11.5 15.5a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z" />
								</svg>
							</button>
							{#if menuOpen}
								<div
									role="menu"
									id={`match-menu-${row.id}`}
									class="menu-panel absolute right-0 mt-1 w-56"
								>
									{#if trial}
										<a role="menuitem" href={matchHref(trial._id)} class="menu-item">{trial.status === "completed" ? "View results" : "View comparison"}</a>
										{#if row.tests.length > 0}<a role="menuitem" href="{matchHref(trial._id)}#dataset" class="menu-item">View dataset tests</a>{/if}
									{:else}
										<a role="menuitem" {href} class="menu-item">{stage === "setup" ? "Open setup" : "View results"}</a>
										<a role="menuitem" href={FIND_ROUTES.projectBenchmarkDetail(projectId, row.id)} class="menu-item">Runs and settings</a>
									{/if}
									{#if trial && winner?.answered}
										<button
											type="button"
											role="menuitem"
											class="menu-item"
											onclick={(event) => openExchange(trial._id, (event.currentTarget as HTMLElement).closest("[data-match-menu]")?.querySelector("button") ?? null)}
										>
											View chosen answer
										</button>
									{/if}
									{#if canChange}
										<button
											type="button"
											role="menuitem"
											class="menu-item border-t border-line"
											disabled={actingId === row.id}
											onclick={() => void archiveRow(row)}
										>
											{view === "archived" ? "Restore" : "Archive"}
										</button>
										<button
											type="button"
											role="menuitem"
											class="menu-item menu-item--danger"
											disabled={actingId === row.id}
											onclick={() => askDelete(row)}
										>
											{isDraft(row) ? "Discard" : "Delete"}
										</button>
									{/if}
								</div>
							{/if}
						</div>
					{/snippet}
					{#snippet matchExtra()}
						{#if trial && stage === "running"}
							<div class="meter max-w-xs" role="progressbar" aria-label="Latest run progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressWidth(trial)}>
								<span class="meter-fill" style="width: {progressWidth(trial)}%"></span>
							</div>
						{:else}
							<p class="text-error break-words">{trial?.errorMessage || "The latest run failed."}</p>
						{/if}
					{/snippet}
				{/each}
			</ProjectWorkRows>
			{/if}
		</ProjectWorkList>
		{#if hasApprovals && view === "active" && !loading && !error}
			<details class="card mt-6 p-4 scroll-mt-20" bind:this={approvalsEl} bind:open={approvalsOpen}>
				<summary class="card-title cursor-pointer">Approved models and decision history</summary>
				{#if approvalsOpen}
					<div class="mt-4 space-y-6">
						<ProjectApprovalsSummary {orgId} {projectId} {canExportBrief} onreviewed={() => void load(false, true)} />
						<section aria-labelledby="decision-history-title">
							<h3 id="decision-history-title" class="card-title mb-3">Decision history</h3>
							<DecisionHistory {orgId} {teams} {activeTeamId} {activeTeamName} projectFilterId={projectId} embedded {canExportBrief} />
						</section>
					</div>
				{/if}
			</details>
		{/if}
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

<ConfirmDialog
	bind:open={confirmOpen}
	title={confirmRow ? `${isDraft(confirmRow) ? "Discard" : "Delete"} “${describe(confirmRow).title.slice(0, 80)}”?` : ""}
	confirmLabel={confirmRow && isDraft(confirmRow) ? "Discard" : "Delete"}
	tone="danger"
	busy={actingId !== null}
	onconfirm={() => void deleteRow()}
>
	<p>{confirmText}</p>
</ConfirmDialog>
