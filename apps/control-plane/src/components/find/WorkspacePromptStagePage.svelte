<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceStageBar from "./WorkspaceStageBar.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import { FIND_ROUTES, type ScenarioWorkspace } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import { formatWorkspaceHomeDate } from "../../lib/find/workspace-home";
	import { listPromptTemplates, type PromptTemplateRecord } from "../../lib/prompt-template-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		canReadPrompts: boolean;
		canCreatePrompts: boolean;
	}

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		showBenchmarks,
		canReadPrompts,
		canCreatePrompts,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let prompts = $state<PromptTemplateRecord[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ workspace: ws }, page] = await Promise.all([
				fetchWorkspace(orgId, workspaceId),
				canReadPrompts
					? listPromptTemplates(orgId, { presetId: workspaceId, limit: 50 })
					: Promise.resolve({ items: [], total: 0, teamDirectoryError: false }),
			]);
			workspace = ws;
			prompts = page.items;
			total = page.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load prompts";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		orgId;
		workspaceId;
		void load();
	});

	function promptHref(id: string): string {
		return `${FIND_ROUTES.prompt(id)}?workspace=${encodeURIComponent(workspaceId)}`;
	}
</script>

{#snippet actions()}
	{#if canReadPrompts}
		<div class="flex items-center gap-2">
			<a href={FIND_ROUTES.promptsForWorkspace(workspaceId)} class="btn btn--ghost text-sm">Open library</a>
			{#if canCreatePrompts}
				<a href={FIND_ROUTES.promptNew({ presetId: workspaceId })} class="btn btn--primary text-sm">New prompt</a>
			{/if}
		</div>
	{/if}
{/snippet}

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	workspaceName={workspace?.name}
	workspaceDescription={workspace?.description}
	chrome="overview"
>
	<WorkspaceStageBar {orgId} {workspaceId} current="prompt" {showQuickCompare} {showBenchmarks} {actions} />
	<WorkspaceTabPanel>
		<section aria-labelledby="prompt-stage-title" class="space-y-4">
			<div>
				<h2 id="prompt-stage-title" class="text-base font-semibold text-slate-900 dark:text-white">Prompt</h2>
				<p class="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
					The prompt you test across models. Prompts saved here live in your organization's prompt library,
					so other workspaces can reuse them.
				</p>
			</div>

			{#if !canReadPrompts}
				<p class="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-gray-700 dark:bg-gray-900 dark:text-slate-300">
					You don't have access to prompts. Ask an org admin to turn this on for you.
				</p>
			{:else if loading}
				<p role="status" class="text-sm text-slate-500">Loading prompts…</p>
			{:else if error}
				<div role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
					{error}
					<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
				</div>
			{:else if prompts.length === 0}
				<div class="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-gray-700">
					<p class="text-sm font-medium text-slate-900 dark:text-white">No prompts saved from this workspace yet</p>
					<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
						Write the prompt your app will send, or pick one from the library when you run a Quick Compare.
					</p>
					{#if canCreatePrompts}
						<a href={FIND_ROUTES.promptNew({ presetId: workspaceId })} class="btn btn--secondary mt-4 text-sm">New prompt</a>
					{/if}
				</div>
			{:else}
				<ul aria-label="Prompts saved from this workspace" class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900">
					{#each prompts as prompt (prompt.id)}
						<li>
							<a href={promptHref(prompt.id)} class="flex items-start justify-between gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800">
								<span class="min-w-0">
									<span class="block truncate text-sm font-medium text-slate-900 dark:text-white">{prompt.name}</span>
									<span class="block truncate text-sm text-slate-600 dark:text-slate-300">
										{prompt.description?.trim() || prompt.body.slice(0, 140)}
									</span>
								</span>
								<span class="shrink-0 text-xs text-slate-500 dark:text-slate-400">
									Updated {formatWorkspaceHomeDate(prompt.updatedAt)}
								</span>
							</a>
						</li>
					{/each}
				</ul>
				{#if total > prompts.length}
					<a href={FIND_ROUTES.promptsForWorkspace(workspaceId)} class="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
						See all {total} in the library
					</a>
				{/if}
			{/if}
		</section>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
