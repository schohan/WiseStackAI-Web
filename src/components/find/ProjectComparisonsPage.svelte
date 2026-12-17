<script lang="ts">
	import ProjectWorkCard from "./ProjectWorkCard.svelte";
	import ProjectWorkList from "./ProjectWorkList.svelte";
	import ProjectWorkOutcome from "./ProjectWorkOutcome.svelte";
	import { benchmarkStatusClass } from "../../lib/features/benchmarks/ui/project-benchmark-summary";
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

	interface Props {
		orgId: string;
		projectId: string;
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
		latencyMs?: number;
		tokenCount?: number;
		usage?: QuickCompareRecord["outputs"][number]["usage"];
	}

	let {
		orgId,
		projectId,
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
	/** Show only comparisons with a model choice. */
	let onlyChosen = $state(false);
	const chosenCount = $derived(trials.filter((trial) => trial.winnerInferenceId).length);
	const visibleTrials = $derived(onlyChosen && chosenCount > 0 ? trials.filter((trial) => trial.winnerInferenceId) : trials);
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
		if (!winner?.text) return null;
		return { trial, winner };
	});

	async function load(archived: boolean, quiet = false) {
		const seq = ++loadSeq;
		if (!quiet) loading = true;
		error = null;
		try {
			const [{ project: ws }, list] = await Promise.all([
				fetchProject(orgId, projectId),
				showQuickCompare ? listProjectQuickCompares(orgId, projectId, { archived }) : Promise.resolve([]),
			]);
			if (seq !== loadSeq) return;
			project = ws;
			trials = list;
		} catch (err) {
			if (seq !== loadSeq) return;
			error = err instanceof Error ? err.message : "Failed to load comparisons";
		} finally {
			if (seq === loadSeq) loading = false;
		}
	}

	function setView(next: "active" | "archived") {
		view = next;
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

	function openExchange(trialId: string, event: MouseEvent) {
		exchangeOpener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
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
	projectName={project?.name}
	projectDescription={project?.description}
	chrome="overview"
	headerActions={trials.length > 0 ? createAction : undefined}
>
	<ProjectTabs {projectId} current="overview" {showQuickCompare} {showBenchmarks} />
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
				<p role="alert" class="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">{actionError}</p>
			{/if}

			{#if chosenCount > 0 && (chosenCount < trials.length || onlyChosen)}
				<div class="mb-3 inline-flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-gray-700" role="group" aria-label="Filter comparisons">
					<button type="button" class="rounded-md px-3 py-1 {onlyChosen ? 'text-slate-600 dark:text-slate-300' : 'bg-slate-100 font-medium dark:bg-gray-800'}" aria-pressed={!onlyChosen} onclick={() => (onlyChosen = false)}>All ({trials.length})</button>
					<button type="button" class="rounded-md px-3 py-1 {onlyChosen ? 'bg-slate-100 font-medium dark:bg-gray-800' : 'text-slate-600 dark:text-slate-300'}" aria-pressed={onlyChosen} onclick={() => (onlyChosen = true)}>With a model choice ({chosenCount})</button>
				</div>
			{/if}

			<ul class="space-y-3">
				{#each visibleTrials as trial (trial._id)}
					{@const winner = matchWinner(trial)}
					{@const prompt = trial.prompt.trim() || "Untitled comparison"}
					{@const menuOpen = openMenuId === trial._id}
					{@const inProgress = trial.status === "queued" || trial.status === "running"}
					{@const runCount = (trial.runs?.length ?? 0) + 1}
					<li>
						<ProjectWorkCard
							title={trial.name?.trim() || prompt}
							href={matchHref(trial._id)}
							actionLabel={trial.status === "completed" ? "View results" : inProgress ? "View progress" : "View comparison"}
							statusLabel={statusLabel(trial.status)}
							statusClass={benchmarkStatusClass(trial.status)}
							updatedAt={trial.updatedAt ?? trial.completedAt ?? trial.createdAt}
							metadata={[scenarioLabel(trial.scenarioId), `${trial.models.length} ${trial.models.length === 1 ? "model" : "models"}`, `${runCount} ${runCount === 1 ? "run" : "runs"}`]}
							{menuOpen}
							menu={canRunQuickCompare ? matchMenu : undefined}
							children={winner || !inProgress || trial.progress?.total ? matchBody : undefined}
						/>
						{#snippet matchMenu()}
							<div class="relative shrink-0" data-match-menu>
								<button
									type="button"
									class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
									aria-label={`Actions for ${prompt}`}
									aria-haspopup="menu"
									aria-expanded={menuOpen}
									aria-controls={menuOpen ? `match-menu-${trial._id}` : undefined}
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
										id={`match-menu-${trial._id}`}
										class="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
									>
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
						{/snippet}
						{#snippet matchBody()}
							{#if winner}
								<ProjectWorkOutcome
									label="Model choice"
									text={trial.choice?.name ?? winner.name}
									detail={[trial.choice ? winner.name : null, winner.provider, `From run ${winner.runNumber}`].filter(Boolean).join(" · ")}
									accent
								>
									{#snippet action()}
										{#if winner.text}
											<button type="button" class="btn btn--secondary btn--sm" onclick={(event) => openExchange(trial._id, event)}>
												View prompt and response
											</button>
										{/if}
									{/snippet}
								</ProjectWorkOutcome>
							{:else if trial.status === "completed"}
								<ProjectWorkOutcome label="Model choice" text="No model chosen yet">
									{#snippet action()}
										{#if canRunQuickCompare}
											<a href={`${matchHref(trial._id)}#best-match-title`} class="text-xs font-medium text-primary hover:underline">Choose a model</a>
										{/if}
									{/snippet}
								</ProjectWorkOutcome>
							{/if}
							{#if inProgress && trial.progress?.total}
								<div class="rounded-lg border border-slate-200 p-3 text-sm dark:border-gray-700">
									<p>{trial.progress.completed} of {trial.progress.total} models processed</p>
									<progress class="mt-2 block h-1.5 w-full max-w-xs accent-brand-600" value={progressWidth(trial)} max="100" aria-label="Latest run progress"></progress>
								</div>
							{:else if trial.status === "failed"}
								<p class="break-words rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
									{trial.errorMessage || "The latest run failed."}
								</p>
							{:else if trial.status === "cancelled"}
								<p class="rounded-lg border border-slate-200 p-3 text-sm dark:border-gray-700">The latest run was cancelled.</p>
							{/if}
						{/snippet}
					</li>
				{/each}
			</ul>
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
	latencyMs={exchange?.winner.latencyMs}
	tokenCount={exchange?.winner.tokenCount}
	usage={exchange?.winner.usage}
	matchHref={exchange ? matchHref(exchange.trial._id) : ""}
	onclose={closeExchange}
/>
