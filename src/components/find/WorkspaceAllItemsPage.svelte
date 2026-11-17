<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		FIND_ROUTES,
		startEvaluationHref,
		type ScenarioWorkspace,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import {
		listWorkspaceModelMatchers,
		type ModelMatcherRecord,
	} from "../../lib/model-matcher-api";
	import {
		filterWorkspaceWorkItems,
		formatWorkspaceHomeDate,
		formatWorkspaceRelativeTime,
		listWorkspaceWorkItems,
		type WorkspaceHomeActivity,
		type WorkspaceWorkFilter,
	} from "../../lib/find/workspace-home";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showEvaluations: boolean;
		showMatcher: boolean;
		canRunEvaluations: boolean;
		canRunModelMatcher: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		showEvaluations,
		showMatcher,
		canRunEvaluations,
		canRunModelMatcher,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let matches = $state<ModelMatcherRecord[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let filter = $state<WorkspaceWorkFilter>("all");

	const canFilter = $derived(showEvaluations && showMatcher);
	const items = $derived(listWorkspaceWorkItems(workspaceId, evaluations, matches));
	const visible = $derived(
		filterWorkspaceWorkItems(items, canFilter ? filter : "all"),
	);

	function readFilter(): WorkspaceWorkFilter {
		if (typeof window === "undefined") return "all";
		const value = new URLSearchParams(window.location.search).get("show");
		if (value === "matches" && showMatcher) return "matches";
		if (value === "evaluations" && showEvaluations) return "evaluations";
		return "all";
	}

	function setFilter(next: WorkspaceWorkFilter) {
		filter = next;
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		if (next === "all") url.searchParams.delete("show");
		else url.searchParams.set("show", next);
		window.history.replaceState({}, "", url);
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals, matchRows] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				showEvaluations ? listWorkspaceEvaluations(orgId, workspaceId) : Promise.resolve([]),
				showMatcher ? listWorkspaceModelMatchers(orgId, workspaceId) : Promise.resolve([]),
			]);
			workspace = ws;
			evaluations = evals;
			matches = matchRows;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
			evaluations = [];
			matches = [];
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		orgId;
		workspaceId;
		filter = readFilter();
		void load();
	});

	function onWorkspaceNameChange(name: string) {
		if (workspace) workspace = { ...workspace, name };
	}
</script>

{#snippet itemCard(item: WorkspaceHomeActivity)}
	{@const updated = formatWorkspaceRelativeTime(item.at)}
	{@const created = formatWorkspaceHomeDate(item.createdAt)}
	<a
		href={item.href}
		class="block rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 dark:border-gray-700 dark:bg-gray-900/40 dark:hover:border-gray-600"
		aria-label="{item.kindLabel}: {item.name}, {item.statusLabel}"
	>
		<span class="flex flex-wrap items-center gap-2">
			<span class="badge text-xs">{item.kindLabel}</span>
			<span class="badge {item.statusClass} text-xs">{item.statusLabel}</span>
		</span>
		<span class="mt-2 block truncate text-sm font-semibold text-slate-900 dark:text-white">
			{item.name}
		</span>
		{#if item.creatorLabel}
			<span class="mt-1 block text-xs text-slate-500 dark:text-slate-400">
				Created by {item.creatorLabel}
			</span>
		{/if}
		<span class="mt-1 block text-xs text-slate-400 dark:text-slate-500">
			{#if updated}Updated {updated}{/if}
			{#if created}
				{#if updated}<span aria-hidden="true"> · </span>{/if}
				Created {created}
			{/if}
		</span>
	</a>
{/snippet}

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	onWorkspaceNameChange={onWorkspaceNameChange}
>
	{#if loading}
		<p class="text-sm text-slate-500">Loading…</p>
	{:else if error}
		<div class="card p-4 text-sm text-red-600 dark:text-red-400">{error}</div>
	{:else}
		<div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
			<div>
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">All items</h2>
				<p class="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
					{visible.length === 0
						? "Evaluations and model matches in this workspace."
						: `${visible.length} item${visible.length === 1 ? "" : "s"}, newest first.`}
				</p>
			</div>
			<div class="flex flex-wrap gap-2">
				{#if showEvaluations}
					<a href={FIND_ROUTES.workspaceEvaluations(workspaceId)} class="btn text-sm">
						Evaluations
					</a>
				{/if}
				{#if showMatcher}
					<a href={FIND_ROUTES.workspaceModelMatcher(workspaceId)} class="btn text-sm">
						Model Matcher
					</a>
				{/if}
				{#if showEvaluations && canRunEvaluations}
					<a href={startEvaluationHref(workspaceId)} class="btn btn--secondary text-sm">
						New evaluation
					</a>
				{/if}
				{#if showMatcher && canRunModelMatcher}
					<a href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)} class="btn btn--secondary text-sm">
						New match
					</a>
				{/if}
			</div>
		</div>

		{#if canFilter}
			<fieldset class="mb-4">
				<legend class="sr-only">Filter items</legend>
				<div class="flex flex-wrap gap-x-5 gap-y-2">
					<label class="inline-flex min-h-11 items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
						<input
							type="checkbox"
							class="h-4 w-4 rounded border-slate-300 text-brand-600"
							checked={filter === "all"}
							onchange={() => setFilter("all")}
						/>
						All
					</label>
					<label class="inline-flex min-h-11 items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
						<input
							type="checkbox"
							class="h-4 w-4 rounded border-slate-300 text-brand-600"
							checked={filter === "matches"}
							onchange={() => setFilter("matches")}
						/>
						Model matches
					</label>
					<label class="inline-flex min-h-11 items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
						<input
							type="checkbox"
							class="h-4 w-4 rounded border-slate-300 text-brand-600"
							checked={filter === "evaluations"}
							onchange={() => setFilter("evaluations")}
						/>
						Evaluations
					</label>
				</div>
			</fieldset>
		{/if}

		{#if visible.length === 0}
			<div class="rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-gray-700">
				<p class="text-sm font-medium text-slate-900 dark:text-white">
					{filter === "matches"
						? "No model matches yet"
						: filter === "evaluations"
							? "No evaluations yet"
							: "Nothing in this workspace yet"}
				</p>
				<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
					{filter === "matches"
						? "Start a new match. Examples are on that page."
						: filter === "evaluations"
							? "Start a new evaluation. Examples are on that page."
							: "Start a new match or evaluation. Examples are on those pages."}
				</p>
			</div>
		{:else}
			<ul class="space-y-3">
				{#each visible as item (item.id)}
					<li>
						{@render itemCard(item)}
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</FindModelsWorkspaceLayout>
