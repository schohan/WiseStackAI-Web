<script lang="ts">
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { listWorkspaceEvaluations, fetchEvaluationsAccess, type EvaluationsAccess } from "../../lib/find/evaluation-api";
	import {
		FIND_ROUTES,
		isArchivedWorkspace,
		startEvaluationHref,
		type ScenarioWorkspace,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import {
		fetchModelMatcherAccess,
		listWorkspaceModelMatchers,
		type ModelMatcherAccess,
		type ModelMatcherRecord,
	} from "../../lib/model-matcher-api";
	import { workspaceOpenHref } from "../../lib/find/workspace-nav";
	import {
		buildWorkspaceHomeActivity,
		formatWorkspaceHomeDate,
		formatWorkspaceRelativeTime,
		type WorkspaceHomeActivity,
	} from "../../lib/find/workspace-home";

	interface Props {
		orgId: string;
		workspaceId: string;
	}

	let { orgId, workspaceId }: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let matches = $state<ModelMatcherRecord[]>([]);
	let matcherAccess = $state<ModelMatcherAccess>({
		enabled: false,
		canRead: false,
		canRun: false,
	});
	let evaluationAccess = $state<EvaluationsAccess>({
		enabled: false,
		canRead: false,
		canRun: false,
	});
	let loading = $state(true);
	let error = $state<string | null>(null);

	const showMatcher = $derived(matcherAccess.enabled && matcherAccess.canRead);
	const showEvaluations = $derived(evaluationAccess.enabled && evaluationAccess.canRead);
	const canStartMatch = $derived(matcherAccess.enabled && matcherAccess.canRun);
	const canRunEvaluations = $derived(evaluationAccess.enabled && evaluationAccess.canRun);
	const sectionAccess = $derived({
		modelMatcher: showMatcher,
		evaluations: showEvaluations,
	});
	const openHref = $derived(workspaceOpenHref(workspaceId, sectionAccess));
	const startCardCount = $derived((showMatcher ? 1 : 0) + (showEvaluations ? 1 : 0));
	const startGridClass = $derived(
		startCardCount >= 3 ? "sm:grid-cols-2 lg:grid-cols-3" : startCardCount === 2 ? "sm:grid-cols-2" : "",
	);
	const activity = $derived(
		buildWorkspaceHomeActivity(workspaceId, evaluations, showMatcher ? matches : []),
	);
	const hasWork = $derived(evaluations.length > 0 || (showMatcher && matches.length > 0));
	const archived = $derived(workspace ? isArchivedWorkspace(workspace) : false);
	const continueItem = $derived(activity.inProgress[0] ?? null);
	const recentItems = $derived(
		[...activity.inProgress, ...activity.recent].filter((item) => item.id !== continueItem?.id),
	);
	const updatedLabel = $derived(
		workspace ? formatWorkspaceRelativeTime(workspace.updatedAt) : "",
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals, access, evaluationsAccess] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceEvaluations(orgId, workspaceId),
				fetchModelMatcherAccess(orgId),
				fetchEvaluationsAccess(orgId).catch(() => ({
					enabled: false,
					canRead: false,
					canRun: false,
				})),
			]);
			workspace = ws;
			evaluations = evals;
			matcherAccess = access;
			evaluationAccess = evaluationsAccess;
			matches =
				access.enabled && access.canRead
					? await listWorkspaceModelMatchers(orgId, workspaceId).catch(() => [])
					: [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
			evaluations = [];
			matches = [];
			evaluationAccess = { enabled: false, canRead: false, canRun: false };
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void workspaceId;
		void load();
	});
</script>

{#snippet sectionCard(href: string, title: string, body: string)}
	<a
		{href}
		class="group flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 no-underline hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900/40 dark:hover:border-brand-700"
	>
		<span class="min-w-0">
			<span class="block text-sm font-semibold text-slate-900 group-hover:text-brand-700 dark:text-white dark:group-hover:text-brand-300">
				{title}
			</span>
			<span class="mt-1 block text-sm text-slate-600 dark:text-slate-300">{body}</span>
		</span>
		<svg class="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-brand-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
		</svg>
	</a>
{/snippet}

{#snippet activityCard(item: WorkspaceHomeActivity, highlight = false)}
	{@const updated = formatWorkspaceRelativeTime(item.at)}
	{@const created = formatWorkspaceHomeDate(item.createdAt)}
	<a
		href={item.href}
		class="block rounded-xl border p-4 {highlight
			? 'border-brand-300 bg-brand-50/40 dark:border-brand-800 dark:bg-brand-950/20'
			: 'border-slate-200 bg-white hover:border-slate-300 dark:border-gray-700 dark:bg-gray-900/40 dark:hover:border-gray-600'}"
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

<div class="card overflow-hidden">
	{#if loading}
		<div class="space-y-3 p-5">
			<div class="h-4 w-24 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-6 w-1/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="h-4 w-2/3 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			<div class="mt-4 h-24 bg-slate-100 dark:bg-gray-800 rounded-xl animate-pulse"></div>
		</div>
	{:else if error}
		<div class="p-5">
			<p class="text-sm text-danger mb-3">{error}</p>
			<button type="button" class="btn btn--secondary text-sm" onclick={load}>Retry</button>
		</div>
	{:else if workspace}
		<div class="p-5 sm:p-6">
			<div class="min-w-0">
				{#if updatedLabel}
					<p class="text-xs text-slate-500 dark:text-slate-400">Updated {updatedLabel}</p>
				{/if}
				<h2 class="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
					<a href={openHref} class="hover:text-brand-700 hover:underline dark:hover:text-brand-300">
						{workspace.name}
					</a>
				</h2>
				{#if workspace.description}
					<p class="mt-2 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
						{workspace.description}
					</p>
				{:else}
					<p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
						Match a prompt across models, or evaluate them on a labeled dataset.
					</p>
				{/if}
			</div>

			{#if archived}
				<div class="mt-4 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 px-4 py-3">
					<p class="text-sm text-slate-700 dark:text-slate-300">
						This workspace is archived. Historical evaluations and reports remain available for reference.
					</p>
				</div>
			{/if}

			{#if continueItem}
				<section class="mt-6" aria-label="Continue">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Continue</h3>
					<div class="mt-3">
						{@render activityCard(continueItem, true)}
					</div>
				</section>
			{:else if !hasWork && !archived && startCardCount > 0}
				<section class="mt-6 grid gap-3 {startGridClass}" aria-label="Start here">
					{#if showMatcher}
						{@render sectionCard(
							canStartMatch
								? FIND_ROUTES.workspaceModelMatcherNew(workspaceId)
								: FIND_ROUTES.workspaceModelMatcher(workspaceId),
							"Model Matcher",
							"Run one prompt on the models you pick and keep the winner.",
						)}
					{/if}
					{#if showEvaluations}
						{@render sectionCard(
							canRunEvaluations
								? startEvaluationHref(workspaceId)
								: FIND_ROUTES.workspaceEvaluations(workspaceId),
							"Evaluations",
							"Compare models against labeled examples for this scenario.",
						)}
					{/if}
				</section>
			{/if}

			{#if recentItems.length > 0}
				<section class="mt-6" aria-label="Recent activity">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Recent</h3>
					<ul class="mt-3 space-y-3">
						{#each recentItems as item (item.id)}
							<li>
								{@render activityCard(item)}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if hasWork && (showMatcher || showEvaluations)}
				<div class="mt-4 flex flex-wrap gap-x-4 gap-y-2">
					{#if showEvaluations}
						<a
							href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
							class="text-sm font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300"
						>
							All evaluations
						</a>
						{#if canRunEvaluations && !archived}
							<a
								href={startEvaluationHref(workspaceId)}
								class="text-sm font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300"
							>
								New evaluation
							</a>
						{/if}
					{/if}
					{#if showMatcher}
						<a
							href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
							class="text-sm font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300"
						>
							All matches
						</a>
						{#if canStartMatch && !archived}
							<a
								href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)}
								class="text-sm font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300"
							>
								New match
							</a>
						{/if}
					{/if}
				</div>
			{/if}

		</div>
	{/if}
</div>
