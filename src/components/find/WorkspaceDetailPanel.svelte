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
	import {
		fetchPromptAccess,
		getPromptTemplate,
		listPromptTemplates,
		promptSharingWord,
		type PromptAccess,
		type PromptTemplateRecord,
	} from "../../lib/prompt-template-api";
	import { workspaceOpenHref } from "../../lib/find/workspace-nav";
	import {
		buildWorkspaceHomeActivity,
		formatWorkspaceRelativeTime,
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
	let promptAccess = $state<PromptAccess>({ canRead: false, canCreate: false });
	let workspacePrompts = $state<PromptTemplateRecord[]>([]);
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
	const canReadPrompts = $derived(promptAccess.canRead);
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
		[...activity.inProgress, ...activity.recent]
			.filter((item) => item.id !== continueItem?.id)
			.slice(0, RECENT_LIMIT),
	);
	const updatedLabel = $derived(
		workspace ? formatWorkspaceRelativeTime(workspace.updatedAt) : "",
	);

	async function promptsSavedOrUsedHere(
		orgId: string,
		workspaceId: string,
		matches: ModelMatcherRecord[],
	): Promise<PromptTemplateRecord[]> {
		const saved = await listPromptTemplates(orgId, { presetId: workspaceId, limit: 5 }).catch(() => null);
		const items = [...(saved?.items ?? [])];
		const seen = new Set(items.map((item) => item.id));
		const usedIds: string[] = [];
		for (const match of matches) {
			const id = match.promptTemplateId;
			if (!id || seen.has(id) || usedIds.includes(id)) continue;
			usedIds.push(id);
			if (items.length + usedIds.length >= 5) break;
		}
		for (const id of usedIds) {
			if (items.length >= 5) break;
			try {
				const prompt = await getPromptTemplate(orgId, id);
				if (seen.has(prompt.id)) continue;
				seen.add(prompt.id);
				items.push(prompt);
			} catch {
				/* Deleted or no longer readable. The match keeps its own text. */
			}
		}
		return items.slice(0, 5);
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, evals, access, prompts, evaluationsAccess] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				listWorkspaceEvaluations(orgId, workspaceId),
				fetchModelMatcherAccess(orgId),
				fetchPromptAccess(orgId).catch(() => ({ canRead: false, canCreate: false })),
				fetchEvaluationsAccess(orgId).catch(() => ({
					enabled: false,
					canRead: false,
					canRun: false,
				})),
			]);
			workspace = ws;
			evaluations = evals;
			matcherAccess = access;
			promptAccess = prompts;
			evaluationAccess = evaluationsAccess;
			matches =
				access.enabled && access.canRead
					? await listWorkspaceModelMatchers(orgId, workspaceId).catch(() => [])
					: [];
			workspacePrompts = prompts.canRead
				? await promptsSavedOrUsedHere(orgId, workspaceId, matches)
				: [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load workspace";
			workspace = null;
			evaluations = [];
			matches = [];
			promptAccess = { canRead: false, canCreate: false };
			workspacePrompts = [];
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
					<ul class="mt-3 divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
						<li>
							{@render activityRow(continueItem)}
						</li>
					</ul>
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
					<ul class="mt-3 divide-y divide-slate-100 dark:divide-gray-800 rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden">
						{#each recentItems as item (item.id)}
							<li>
								{@render activityRow(item)}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if canReadPrompts}
				<section class="mt-6" aria-label="Prompts">
					<div class="flex items-center justify-between gap-3">
						<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Prompts</h3>
						<a
							href={FIND_ROUTES.prompts}
							class="text-sm font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300"
						>
							Open the prompt library
						</a>
					</div>
					<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
						Reusable text for Model Matcher and Try this model. Saved from this workspace, or used in a match here.
					</p>
					{#if workspacePrompts.length === 0}
						<p class="mt-3 text-sm text-slate-500">Nothing saved from this workspace yet.</p>
					{:else}
						<ul class="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-gray-800 dark:border-gray-700">
							{#each workspacePrompts as prompt (prompt.id)}
								<li>
									<a
										href={FIND_ROUTES.prompt(prompt.id)}
										class="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/50"
									>
										<span class="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 dark:text-white">
											{prompt.name}
										</span>
										<span class="shrink-0 text-xs text-slate-500">{promptSharingWord(prompt)}</span>
									</a>
								</li>
							{/each}
						</ul>
						<a
							href={FIND_ROUTES.promptsForWorkspace(workspaceId)}
							class="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300"
						>
							Saved from this workspace
						</a>
					{/if}
				</section>
			{/if}

		</div>
	{/if}
</div>
