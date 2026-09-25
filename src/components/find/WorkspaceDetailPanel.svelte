<script lang="ts">
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";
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
	import {
		buildWorkspaceHomeActivity,
		championModelLabel,
		championTierLabel,
		formatWorkspaceHomeDate,
		formatWorkspaceRelativeTime,
		latestChampion,
		type WorkspaceHomeActivity,
	} from "../../lib/find/workspace-home";

	interface Props {
		orgId: string;
		workspaceId: string;
	}

	let { orgId, workspaceId }: Props = $props();

	const RECENT_LIMIT = 5;

	let workspace = $state<ScenarioWorkspace | null>(null);
	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let matches = $state<ModelMatcherRecord[]>([]);
	let matcherAccess = $state<ModelMatcherAccess>({
		enabled: false,
		canRead: false,
		canRun: false,
	});
	let loading = $state(true);
	let error = $state<string | null>(null);

	const showMatcher = $derived(matcherAccess.enabled && matcherAccess.canRead);
	const canStartMatch = $derived(matcherAccess.enabled && matcherAccess.canRun);
	const champion = $derived(latestChampion(evaluations));
	const activity = $derived(
		buildWorkspaceHomeActivity(workspaceId, evaluations, showMatcher ? matches : []),
	);
	const hasWork = $derived(evaluations.length > 0 || (showMatcher && matches.length > 0));
	const archived = $derived(workspace ? isArchivedWorkspace(workspace) : false);
	const continueItem = $derived(champion ? null : (activity.inProgress[0] ?? null));
	const recentItems = $derived(
		[...activity.inProgress, ...activity.recent]
			.filter((item) => item.id !== continueItem?.id)
			.slice(0, RECENT_LIMIT),
	);
	const updatedLabel = $derived(
		workspace ? formatWorkspaceRelativeTime(workspace.updatedAt) : "",
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals, access] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceEvaluations(orgId, workspaceId),
				fetchModelMatcherAccess(orgId),
			]);
			workspace = ws;
			evaluations = evals;
			matcherAccess = access;
			matches =
				access.enabled && access.canRead
					? await listWorkspaceModelMatchers(orgId, workspaceId).catch(() => [])
					: [];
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
		void workspaceId;
		void load();
	});
</script>

{#snippet activityRow(item: WorkspaceHomeActivity)}
	{@const when = formatWorkspaceRelativeTime(item.at)}
	<a
		href={item.href}
		class="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50"
		aria-label="{item.kindLabel}: {item.name}"
	>
		<span class="badge {item.statusClass} text-xs shrink-0">{item.statusLabel}</span>
		<span class="min-w-0 flex-1">
			<span class="block truncate text-sm font-medium text-slate-900 dark:text-white">{item.name}</span>
			<span class="block text-xs text-slate-500 dark:text-slate-400">{item.kindLabel}</span>
		</span>
		{#if when}
			<time class="shrink-0 text-xs text-slate-400 dark:text-slate-500" datetime={item.at}>{when}</time>
		{/if}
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
			<div class="flex flex-wrap items-start justify-between gap-4">
				<div class="min-w-0 flex-1">
					{#if updatedLabel}
						<p class="text-xs text-slate-500 dark:text-slate-400">Updated {updatedLabel}</p>
					{/if}
					<h2 class="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
						{workspace.name}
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
				{#if !archived}
					<div class="flex flex-wrap items-center gap-2 shrink-0">
						{#if canStartMatch}
							<a
								href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)}
								class="btn btn--secondary text-sm whitespace-nowrap"
							>
								New match
							</a>
						{/if}
						<a
							href={startEvaluationHref(workspaceId)}
							class="btn btn--primary text-sm whitespace-nowrap"
						>
							New evaluation
						</a>
					</div>
				{/if}
			</div>

			{#if archived}
				<div class="mt-4 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 px-4 py-3">
					<p class="text-sm text-slate-700 dark:text-slate-300">
						This workspace is archived. Historical evaluations and reports remain available for reference.
					</p>
				</div>
			{/if}

			{#if champion?.championSelection}
				{@const modelName = championModelLabel(champion)}
				{@const tier = championTierLabel(champion.championSelection.tier)}
				{@const savedOn = formatWorkspaceHomeDate(champion.championSelection.acceptedAt)}
				{@const watching = Boolean(champion.driftWatch?.enabled)}
				<section class="mt-6" aria-label="Current model">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Current model</h3>
					<a
						href={FIND_ROUTES.workspaceEvaluationDetail(workspaceId, champion._id)}
						class="mt-3 flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 hover:border-brand-300 dark:hover:border-brand-700"
					>
						<span class="min-w-0">
							<span class="block text-lg font-semibold text-slate-900 dark:text-white">
								{modelName ?? tier}
							</span>
							<span class="mt-1 block text-sm text-slate-600 dark:text-slate-300">
								{#if modelName}
									{tier}
									<span aria-hidden="true"> · </span>
								{/if}
								{champion.name}
							</span>
							{#if savedOn}
								<span class="mt-1 block text-xs text-slate-500 dark:text-slate-400">Saved {savedOn}</span>
							{/if}
						</span>
						<span
							class="badge text-xs shrink-0 {watching
								? 'badge--success'
								: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300'}"
						>
							{watching ? "Watching" : "Not watching"}
						</span>
					</a>
				</section>
			{:else if continueItem}
				<section class="mt-6" aria-label="Continue">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Continue</h3>
					<ul class="mt-3 divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
						<li>
							{@render activityRow(continueItem)}
						</li>
					</ul>
				</section>
			{:else if !hasWork && !archived}
				<section
					class="mt-6 grid gap-4 {canStartMatch ? 'sm:grid-cols-2' : ''}"
					aria-label="Start here"
				>
					{#if canStartMatch}
						<a
							href={FIND_ROUTES.workspaceModelMatcherNew(workspaceId)}
							class="block rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 hover:border-brand-300 dark:hover:border-brand-700"
						>
							<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Match a prompt</h3>
							<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
								Run one prompt on the models you pick and keep the winner.
							</p>
						</a>
					{/if}
					<a
						href={startEvaluationHref(workspaceId)}
						class="block rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-4 hover:border-brand-300 dark:hover:border-brand-700"
					>
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Evaluate on a dataset</h3>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
							Compare models against labeled examples for this scenario. Evaluations need a dataset.
						</p>
					</a>
				</section>
			{/if}

			{#if recentItems.length > 0}
				<section class="mt-6" aria-label="Recent activity">
					<div class="flex items-start justify-between gap-3">
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Recent</h3>
						<div class="flex items-center gap-3 shrink-0">
							{#if showMatcher}
								<a
									href={FIND_ROUTES.workspaceModelMatcher(workspaceId)}
									class="text-xs font-medium text-primary hover:underline"
								>
									Model Matcher
								</a>
							{/if}
							<a
								href={FIND_ROUTES.workspaceEvaluations(workspaceId)}
								class="text-xs font-medium text-primary hover:underline"
							>
								Evaluations
							</a>
						</div>
					</div>
					<ul class="mt-3 divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
						{#each recentItems as item (item.id)}
							<li>
								{@render activityRow(item)}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<div class="mt-6 flex flex-wrap items-center gap-4">
				<a
					href={FIND_ROUTES.workspace(workspaceId)}
					class="text-sm font-medium text-primary hover:underline"
				>
					Open workspace
				</a>
				<a
					href={FIND_ROUTES.workspaceSettings(workspaceId)}
					class="text-sm font-medium text-primary hover:underline"
				>
					Settings
				</a>
			</div>
		</div>
	{/if}
</div>
