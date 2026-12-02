<script lang="ts">
	import ProjectWorkCard from "../find/ProjectWorkCard.svelte";
	import ProjectWorkList from "../find/ProjectWorkList.svelte";
	import ProjectWorkOutcome from "../find/ProjectWorkOutcome.svelte";
	import { benchmarkStatusClass } from "../../lib/features/benchmarks/ui/project-benchmark-summary";
	import ProjectStageBar from "../find/ProjectStageBar.svelte";
	import { isArchivedProject } from "../../lib/find/project-stats";
	import FindModelsProjectLayout from "../find/FindModelsProjectLayout.svelte";
	import ProjectTabPanel from "../find/ProjectTabPanel.svelte";
	import QuickCompareExchangeDrawer from "./QuickCompareExchangeDrawer.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchProject } from "../../lib/find/project-api";
	import {
		deleteQuickCompare,
		listProjectQuickCompares,
		setQuickCompareArchived,
		type QuickCompareRecord,
	} from "../../lib/quick-compare-api";
	import { recordedWinner } from "../../lib/quick-compare-runs";
	import { startQuickComparePolling } from "../../lib/quick-compare-poll";
	import { SCORING_CATEGORIES } from "../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
	import type { Project } from "../../lib/find";

	interface Props {
		orgId: string;
		projectId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showBenchmarks: boolean;
		canRunQuickCompare?: boolean;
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
		showBenchmarks,
		canRunQuickCompare = false,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let trials = $state<QuickCompareRecord[]>([]);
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
				listProjectQuickCompares(orgId, projectId, { archived }),
			]);
			if (seq !== loadSeq) return;
			project = ws;
			trials = list;
		} catch (err) {
			if (seq !== loadSeq) return;
			error = err instanceof Error ? err.message : "Failed to load Quick Compares";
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
			actionError = err instanceof Error ? err.message : "Could not update this Quick Compare";
		} finally {
			actingId = null;
		}
	}

	async function removeMatch(trial: QuickCompareRecord) {
		if (!canRunQuickCompare || actingId) return;
		const running = trial.status === "queued" || trial.status === "running";
		const message = running
			? "Delete this Quick Compare? The run will be cancelled and the Quick Compare will be permanently removed."
			: "Delete this Quick Compare? This permanently removes the prompt, outputs, and saved preference.";
		if (!confirm(message)) return;
		actingId = trial._id;
		actionError = null;
		openMenuId = null;
		try {
			await deleteQuickCompare(orgId, trial._id);
			await load(view === "archived", true);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not delete this Quick Compare";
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
			startQuickComparePolling(orgId, id, (next) => {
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
</script>

<svelte:window onclick={closeMenuFromWindow} onkeydown={closeMenuOnEscape} />

{#snippet createAction()}
	{#if canCreate}
		<a href={FIND_ROUTES.projectQuickCompareNew(projectId)} class="btn btn--primary text-sm">New Quick Compare</a>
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
>
	<ProjectStageBar {orgId} {projectId} current="shortlist" {showBenchmarks} showQuickCompare={true} hasPinnedPrompt={project ? Boolean(project.pinnedPrompt) : undefined} actions={createAction} />
	<ProjectTabPanel>
		<ProjectWorkList
			title="Quick Compares"
			{view}
			onViewChange={setView}
			{loading}
			{error}
			onRetry={() => load(view === "archived")}
			empty={trials.length === 0 && !actionError}
			emptyTitle={view === "archived" ? "No archived Quick Compares" : "No Quick Compares yet"}
			emptyDescription={view === "active" ? "Compare model responses to a prompt." : undefined}
		>
			{#snippet emptyAction()}
				{#if canCreate}<a href={FIND_ROUTES.projectQuickCompareNew(projectId)} class="btn btn--secondary text-sm">New Quick Compare</a>{/if}
			{/snippet}

			{#if actionError}
				<p role="alert" class="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">{actionError}</p>
			{/if}

			<ul class="space-y-3">
				{#each trials as trial (trial._id)}
					{@const winner = matchWinner(trial)}
					{@const prompt = trial.prompt.trim() || "Untitled Quick Compare"}
					{@const menuOpen = openMenuId === trial._id}
					{@const inProgress = trial.status === "queued" || trial.status === "running"}
					{@const runCount = (trial.runs?.length ?? 0) + 1}
					<li>
						<ProjectWorkCard
							title={trial.name?.trim() || prompt}
							href={matchHref(trial._id)}
							actionLabel={trial.status === "completed" ? "View results" : inProgress ? "View progress" : "View Quick Compare"}
							statusLabel={statusLabel(trial.status)}
							statusClass={benchmarkStatusClass(trial.status)}
							updatedAt={trial.updatedAt ?? trial.completedAt ?? trial.createdAt}
							metadata={[categoryLabel(trial.categoryId), `${trial.models.length} ${trial.models.length === 1 ? "model" : "models"}`, `${runCount} ${runCount === 1 ? "run" : "runs"}`]}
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
									label="Saved preference"
									text={winner.name}
									detail={[winner.provider, `From run ${winner.runNumber}`].filter(Boolean).join(" · ")}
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
								<ProjectWorkOutcome label="Selection" text="No preference saved">
									{#snippet action()}
										{#if canRunQuickCompare}
											<a href={`${matchHref(trial._id)}#best-match-title`} class="text-xs font-medium text-primary hover:underline">Save a preference</a>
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
