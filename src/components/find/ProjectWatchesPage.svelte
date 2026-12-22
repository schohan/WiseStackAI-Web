<script lang="ts">
	import { tick } from "svelte";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import DriftWatchPanel from "./DriftWatchPanel.svelte";
	import ChoiceWatchPanel from "../drift/ChoiceWatchPanel.svelte";
	import DriftOrgSettings from "../drift/DriftOrgSettings.svelte";
	import {
		listProjectPromptWatches,
		PromptWatchUnavailableError,
		type PromptWatchAccess,
		type PromptWatchView,
	} from "../../lib/prompt-watch-api";
	import { fetchDriftAlert, type DriftAlertView } from "../../lib/drift-alerts";
	import { runCostLabel, scheduleOverdue, type DriftScheduleView } from "../../lib/drift-schedule";
	import { FIND_ROUTES, type Project, type ProjectBenchmark } from "../../lib/find";
	import { NO_ACCESS_REASON } from "../../lib/find/project-tabs";
	import { fetchProject } from "../../lib/find/project-api";
	import { approvedModelModelLabel, approvedModelTierLabel, formatProjectHomeDate } from "../../lib/find/project-home";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import { currentApprovals, isApprovalAlert, projectTabCounts, watchAttention } from "../../lib/find/project-tab-views";
	import { alertRowKey, approvedRowKey, attentionKeys, choiceRowKey, choiceRows, type ChoiceRow } from "../../lib/find/watch-rows";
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
	}

	let { orgId, projectId, initialCounts, heading, activeTeamId, activeTeamName, showQuickCompare, showBenchmarks }: Props = $props();

	let project = $state<Project | null>(null);
	let benchmarks = $state<ProjectBenchmark[]>([]);
	let choices = $state<ChoiceRow[]>([]);
	let approvedAlerts = $state<DriftAlertView[]>([]);
	let schedule = $state<DriftScheduleView | null>(null);
	let access = $state<PromptWatchAccess | null>(null);
	/** Why watches can't be listed: drift monitoring off, or no permission. */
	let unavailable = $state<PromptWatchUnavailableError | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	/** Rows under "Needs a look". Set when the page loads, so a row stays where it is while you work on it. */
	let attention = $state<string[]>([]);
	/** The alert a `?driftAlert=` link names, and its row (null when it isn't on this page). */
	let linked = $state<{ alert: DriftAlertView | null; rowKey: string | null } | null>(null);
	let editingSchedule = $state(false);

	// Only current approvals: a replaced one's watch has moved to the approval that replaced it.
	const approved = $derived(currentApprovals(benchmarks));
	const waiting = $derived(attentionKeys(choices, approved, approvedAlerts));
	const isAttention = (key: string) => attention.includes(key);
	const attentionChoices = $derived(choices.filter((row) => isAttention(choiceRowKey(row.quickCompareId))));
	const attentionApproved = $derived(approved.filter((benchmark) => isAttention(approvedRowKey(benchmark._id))));
	const otherChoices = $derived(choices.filter((row) => !isAttention(choiceRowKey(row.quickCompareId))));
	const otherApproved = $derived(approved.filter((benchmark) => !isAttention(approvedRowKey(benchmark._id))));
	const watchedChoices = $derived(choices.filter((row) => row.watch?.enabled || row.watch?.newModels?.enabled).length);
	const watchedApproved = $derived(approved.filter((benchmark) => benchmark.driftWatch?.enabled).length);
	const answerChecks = $derived(choices.filter((row) => row.watch?.enabled).length);
	const archived = $derived(project?.status === "archived");
	const overdue = $derived(schedule !== null && !archived && !schedule.paused && watchedChoices + watchedApproved > 0 && scheduleOverdue(schedule));
	const tabCounts = $derived(
		projectTabCounts({ watches: choices.flatMap((row) => row.watch ?? []), benchmarks, approvedAlerts }),
	);

	/** A watch changed in its row (switched, checked, accepted): keep the counts in step. */
	function updateChoiceWatch(next: PromptWatchView) {
		choices = choices.map((row) => (row.quickCompareId === next.quickCompareId ? { ...row, watch: next } : row));
	}

	function updateAlert(next: DriftAlertView) {
		approvedAlerts = approvedAlerts.map((alert) => (alert._id === next._id ? next : alert));
	}

	function formatRun(iso: string) {
		return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
	}

	async function load() {
		loading = true;
		error = null;
		const alertId = new URLSearchParams(window.location.search).get("driftAlert");
		try {
			const [{ project: ws }, list, watches, linkedAlert] = await Promise.all([
				fetchProject(orgId, projectId),
				showBenchmarks ? listProjectBenchmarks(orgId, projectId) : Promise.resolve([]),
				listProjectPromptWatches(orgId, projectId).catch((err: unknown) => {
					if (err instanceof PromptWatchUnavailableError) return err;
					throw err;
				}),
				alertId ? fetchDriftAlert(orgId, alertId) : Promise.resolve(null),
			]);
			project = ws;
			benchmarks = list;
			if (watches instanceof PromptWatchUnavailableError) {
				unavailable = watches;
				choices = [];
				approvedAlerts = [];
				schedule = null;
				access = null;
			} else {
				unavailable = null;
				choices = showQuickCompare ? choiceRows(watches.watches, watches.unwatched) : [];
				approvedAlerts = showBenchmarks ? watches.approvedAlerts : [];
				schedule = watches.schedule;
				access = watches.access;
			}
			const current = currentApprovals(list);
			attention = attentionKeys(choices, current, approvedAlerts);
			const rowKey = linkedAlert ? alertRowKey(linkedAlert, choices, current) : null;
			linked = alertId ? { alert: linkedAlert, rowKey } : null;
			// A settled alert isn't in the open list; show it on its row all the same.
			if (linkedAlert?.benchmarkId && rowKey && !approvedAlerts.some((alert) => alert._id === linkedAlert._id)) {
				approvedAlerts = [...approvedAlerts, linkedAlert];
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load watches";
		} finally {
			loading = false;
		}
		if (linked?.rowKey) {
			await tick();
			document.getElementById(linked.rowKey)?.scrollIntoView({ block: "center" });
		}
	}

	$effect(() => {
		orgId;
		projectId;
		void load();
	});

	function savedModel(benchmark: ProjectBenchmark) {
		const selection = benchmark.approvedModel;
		return {
			tierLabel: approvedModelTierLabel(selection?.tier),
			modelName: approvedModelModelLabel(benchmark),
			savedAtLabel: selection ? formatProjectHomeDate(selection.acceptedAt) || null : null,
			sourceRun: selection?.withoutBenchmark
				? {
						label: "Comparison (no benchmark)",
						href: FIND_ROUTES.projectQuickCompareDetail(projectId, selection.withoutBenchmark.quickCompareId),
					}
				: { label: benchmark.name, href: FIND_ROUTES.projectBenchmarkResults(projectId, benchmark._id) },
		};
	}

	function updateWatch(benchmarkId: string, watch: ProjectBenchmark["driftWatch"]) {
		benchmarks = benchmarks.map((benchmark) =>
			benchmark._id === benchmarkId ? { ...benchmark, driftWatch: watch } : benchmark,
		);
	}
</script>

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name ?? heading.name}
	projectDescription={project ? project.description : heading.description}
	breadcrumbLabel="Watches"
	chrome="overview"
>
	<ProjectTabs {projectId} {initialCounts} current="watches" {showQuickCompare} {showBenchmarks} counts={loading ? undefined : { watches: tabCounts.watches, watchAlerts: tabCounts.watchAlerts }} />
	<ProjectTabPanel>
		<div class="space-y-6">
			<div>
				<h2 class="section-title">Watches</h2>
				<p class="mt-1 max-w-2xl text-sm text-ink-muted">Know when a model you chose or approved changes, or a better one arrives.</p>
				{#if schedule && !loading}
					<div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
						<p>
							{#if archived}
								Scheduled checks are paused because this project is archived.
							{:else if schedule.paused}
								Scheduled checks are paused for your organization.
							{:else}
								Checks run {schedule.schedule} · {schedule.lastRunAt ? `last run ${formatRun(schedule.lastRunAt)}` : "not run yet"}{#if showQuickCompare && access}{` · ${runCostLabel(answerChecks, access.creditsPerCheck)}`}{/if}
							{/if}
						</p>
						{#if access?.canEditSchedule}
							<button type="button" class="link" aria-expanded={editingSchedule} aria-controls="watch-schedule" onclick={() => (editingSchedule = !editingSchedule)}>
								{editingSchedule ? "Close schedule" : "Change schedule"}
							</button>
						{/if}
					</div>
				{/if}
				<details class="mt-1 text-sm text-ink-muted">
					<summary class="link cursor-pointer">How watches work</summary>
					<p class="mt-2 max-w-2xl">
						<strong class="font-medium text-ink">Answer</strong> asks the chosen model your prompt again and alerts you when its answer changes; each check is paid.
						<strong class="font-medium text-ink">New models</strong> is free and tells you when a matching model at the same price or less arrives.
						<strong class="font-medium text-ink">Model changes</strong> follows an approved model's price, availability, terms and cheaper alternatives.
					</p>
				</details>
				{#if editingSchedule}
					<div id="watch-schedule" class="panel panel--muted mt-3 max-w-2xl">
						<DriftOrgSettings {orgId} onsaved={(config) => { if (schedule) schedule = { ...schedule, schedule: config.schedule }; }} />
					</div>
				{/if}
			</div>

			{#if loading}
				<p role="status" class="text-sm text-ink-subtle">Loading watches…</p>
			{:else if error}
				<div role="alert" class="notice notice--danger px-4 py-3 text-sm">
					{error}
					<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
				</div>
			{:else if !showBenchmarks && !showQuickCompare}
				<p class="text-sm text-ink-muted">Watches aren't turned on for you. {NO_ACCESS_REASON}</p>
			{:else if unavailable?.code === "FEATURE_DISABLED"}
				<p class="text-sm text-ink-muted">
					Drift monitoring is off for your organization. An admin can turn it on to watch model choices and approved models.
				</p>
			{:else}
				{#if linked && !linked.rowKey}
					<p class="notice notice--info px-4 py-3 text-sm" role="status">The alert you opened isn't about anything watched here now. It may have been settled, or its model choice changed.</p>
				{/if}
				{#if overdue && schedule}
					<p class="notice notice--warning px-4 py-3 text-sm" role="status">
						The {schedule.schedule} check is late{schedule.lastRunAt ? "" : ": it hasn't run since watching started"}. Nothing is being checked until it runs. Ask whoever runs this WiseStackAI installation to check its scheduler.
					</p>
				{/if}
				{#if choices.length === 0 && approved.length === 0}
					<div class="panel border-dashed p-6 text-center">
						<h3 class="text-sm font-semibold text-ink">Nothing to watch yet</h3>
						{#if showQuickCompare}
							<p class="mx-auto mt-1 max-w-md text-sm text-ink-muted">Open a comparison and choose a model. It then appears here, ready to watch.</p>
							<a class="btn btn--secondary btn--sm mt-4" href={FIND_ROUTES.projectQuickCompare(projectId)}>Open Comparisons</a>
						{:else}
							<p class="mx-auto mt-1 max-w-md text-sm text-ink-muted">Approve a model from a benchmark. It then appears here, ready to watch.</p>
						{/if}
					</div>
				{/if}
				{#if attentionChoices.length + attentionApproved.length > 0}
					<section class="space-y-2" aria-labelledby="watch-attention-title">
						<h3 id="watch-attention-title" class="eyebrow">Needs a look{waiting.length > 0 ? ` (${waiting.length})` : ""}</h3>
						{#each attentionChoices as row (row.quickCompareId)}{@render choiceRow(row)}{/each}
						{#each attentionApproved as benchmark (benchmark._id)}{@render approvedRow(benchmark)}{/each}
					</section>
				{/if}
				{#if otherChoices.length > 0}
					<section class="space-y-2" aria-labelledby="choice-watches-title">
						<h3 id="choice-watches-title" class="eyebrow">{attentionChoices.length > 0 ? "Other model choices" : "Model choices"} · {watchedChoices} of {choices.length} watched</h3>
						{#each otherChoices as row (row.quickCompareId)}{@render choiceRow(row)}{/each}
					</section>
				{/if}
				{#if otherApproved.length > 0}
					<section class="space-y-2" aria-labelledby="approved-watches-title">
						<h3 id="approved-watches-title" class="eyebrow">{attentionApproved.length > 0 ? "Other approved models" : "Approved models"} · {watchedApproved} of {approved.length} watched</h3>
						{#each otherApproved as benchmark (benchmark._id)}{@render approvedRow(benchmark)}{/each}
					</section>
				{/if}
			{/if}
		</div>
	</ProjectTabPanel>
</FindModelsProjectLayout>

{#snippet choiceRow(row: ChoiceRow)}
	{@const key = choiceRowKey(row.quickCompareId)}
	{@const isLinked = linked?.rowKey === key}
	{#if access}
		<div id={key}>
			<ChoiceWatchPanel
				{orgId}
				quickCompareId={row.quickCompareId}
				choice={row}
				initial={{ watch: row.watch, access }}
				comparisonHref={FIND_ROUTES.projectQuickCompareDetail(projectId, row.quickCompareId)}
				collapsible
				defaultOpen={isLinked || (row.watch !== null && watchAttention(row.watch).includes("answer-changed"))}
				linkedAlert={isLinked ? linked?.alert : null}
				onchange={updateChoiceWatch}
			/>
		</div>
	{/if}
{/snippet}

{#snippet approvedRow(benchmark: ProjectBenchmark)}
	{@const key = approvedRowKey(benchmark._id)}
	{@const isLinked = linked?.rowKey === key}
	<div id={key}>
		<DriftWatchPanel
			{orgId}
			benchmarkId={benchmark._id}
			{projectId}
			hasSavedModel={true}
			driftWatch={benchmark.driftWatch}
			savedModel={savedModel(benchmark)}
			onupdated={(watch) => updateWatch(benchmark._id, watch)}
			collapsible
			defaultOpen={isLinked}
			highlighted={isLinked}
			alerts={approvedAlerts.filter((alert) => isApprovalAlert(benchmark, alert))}
			onalert={updateAlert}
			canConfigure={access?.canConfigureApproved ?? true}
			canSettleAlerts={access?.canSettleAlerts ?? false}
			withoutBenchmark={benchmark.kind === "decision"}
		/>
	</div>
{/snippet}
