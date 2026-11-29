<script lang="ts">
	import FindModelsWorkspaceLayout from "./FindModelsWorkspaceLayout.svelte";
	import WorkspaceStageBar from "./WorkspaceStageBar.svelte";
	import WorkspaceTabPanel from "./WorkspaceTabPanel.svelte";
	import { FIND_ROUTES, type ScenarioWorkspace } from "../../lib/find";
	import { fetchWorkspace, pinWorkspacePrompt, unpinWorkspacePrompt } from "../../lib/find/workspace-api";
	import { formatWorkspaceHomeDate } from "../../lib/find/workspace-home";
	import {
		getPromptVersion,
		listPromptTemplates,
		type PromptTemplateRecord,
		type PromptVersionRecord,
	} from "../../lib/prompt-template-api";
	import { templateSlots } from "../../lib/prompt-template-render";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		canReadPrompts: boolean;
		canCreatePrompts: boolean;
		canPinPrompt: boolean;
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
		canPinPrompt,
	}: Props = $props();

	let workspace = $state<ScenarioWorkspace | null>(null);
	let prompts = $state<PromptTemplateRecord[]>([]);
	let total = $state(0);
	let pinned = $state<PromptVersionRecord | null>(null);
	let pinnedError = $state<string | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let busy = $state(false);
	let actionError = $state<string | null>(null);

	const pinnedSlots = $derived(pinned ? templateSlots(pinned.body) : []);

	async function loadPinned(ws: ScenarioWorkspace | null) {
		pinned = null;
		pinnedError = null;
		if (!ws?.pinnedPrompt || !canReadPrompts) return;
		try {
			pinned = await getPromptVersion(orgId, ws.pinnedPrompt.templateId, ws.pinnedPrompt.version);
		} catch (err) {
			pinnedError = err instanceof Error ? err.message : "The pinned prompt can't be loaded.";
		}
	}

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
			await loadPinned(ws);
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

	async function pin(templateId: string, version: number, confirmMessage?: string) {
		if (busy || (confirmMessage && !confirm(confirmMessage))) return;
		busy = true;
		actionError = null;
		try {
			const pinnedPrompt = await pinWorkspacePrompt(orgId, workspaceId, { templateId, version });
			if (workspace) workspace = { ...workspace, pinnedPrompt };
			await loadPinned(workspace);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not pin the prompt";
		} finally {
			busy = false;
		}
	}

	async function unpin() {
		if (busy || !confirm("Unpin this prompt? New Quick Compares and benchmark runs won't use a workspace prompt until you pin one.")) {
			return;
		}
		busy = true;
		actionError = null;
		try {
			await unpinWorkspacePrompt(orgId, workspaceId);
			if (workspace) workspace = { ...workspace, pinnedPrompt: undefined };
			pinned = null;
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not unpin the prompt";
		} finally {
			busy = false;
		}
	}

	function promptHref(id: string): string {
		return `${FIND_ROUTES.prompt(id)}?workspace=${encodeURIComponent(workspaceId)}`;
	}

	function isPinned(prompt: PromptTemplateRecord): boolean {
		return workspace?.pinnedPrompt?.templateId === prompt.id;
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
	<WorkspaceStageBar
		{orgId}
		{workspaceId}
		current="prompt"
		{showQuickCompare}
		{showBenchmarks}
		hasPinnedPrompt={Boolean(workspace?.pinnedPrompt)}
		{actions}
	/>
	<WorkspaceTabPanel>
		<section aria-labelledby="prompt-stage-title" class="space-y-4">
			<div>
				<h2 id="prompt-stage-title" class="text-base font-semibold text-slate-900 dark:text-white">Prompt</h2>
				<p class="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
					Pin the prompt your app will send. Every Quick Compare and benchmark run in this workspace uses the pinned
					version, and an approval records it, so what you approve is what ships.
				</p>
			</div>

			{#if actionError}
				<p role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{actionError}</p>
			{/if}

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
			{:else}
				<section aria-labelledby="pinned-prompt-title" class="card p-4">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<h3 id="pinned-prompt-title" class="text-sm font-semibold text-slate-900 dark:text-white">Pinned prompt</h3>
						{#if pinned && canPinPrompt}
							<div class="flex flex-wrap gap-2">
								<a href={promptHref(pinned.templateId)} class="btn btn--ghost text-sm">Edit in library</a>
								<button type="button" class="btn btn--ghost text-sm" disabled={busy} onclick={unpin}>Unpin</button>
							</div>
						{/if}
					</div>
					{#if pinnedError}
						<p role="alert" class="mt-2 text-sm text-red-700 dark:text-red-300">{pinnedError}</p>
					{:else if !pinned}
						<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">
							No prompt pinned yet. Pin one below, or create one with <strong>New prompt</strong>.
						</p>
					{:else}
						<p class="mt-2 text-sm font-medium text-slate-900 dark:text-white">
							{pinned.name}
							<span class="badge ml-2">v{pinned.version}</span>
						</p>
						{#if pinned.currentVersion > pinned.version}
							<div class="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
								<span>Version {pinned.currentVersion} of this prompt exists. Runs here still use v{pinned.version}.</span>
								{#if canPinPrompt}
									<button
										type="button"
										class="btn btn--secondary text-sm"
										disabled={busy}
										onclick={() =>
											pin(
												pinned!.templateId,
												pinned!.currentVersion,
												`Move the pin to v${pinned!.currentVersion}? New runs will use it. Results from v${pinned!.version} stay labelled with that version.`,
											)}
									>
										Move pin to v{pinned.currentVersion}
									</button>
								{/if}
							</div>
						{/if}
						<pre class="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm text-slate-800 dark:bg-gray-800 dark:text-slate-200">{pinned.body}</pre>
						<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
							{#if pinnedSlots.length > 0}
								Fills {pinnedSlots.map((slot) => `{{${slot}}}`).join(", ")} from each benchmark case. A run stops before it starts if
								the dataset's cases don't provide these.
							{:else}
								No slots: benchmark runs send this as the system message and each case's input as the user message.
							{/if}
						</p>
					{/if}
				</section>

				{#if prompts.length === 0}
					<div class="rounded-xl border border-dashed border-slate-300 px-6 py-8 text-center dark:border-gray-700">
						<p class="text-sm font-medium text-slate-900 dark:text-white">No prompts saved from this workspace yet</p>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
							Write the prompt your app will send, or open the library and pin one from there.
						</p>
						{#if canCreatePrompts}
							<a href={FIND_ROUTES.promptNew({ presetId: workspaceId })} class="btn btn--secondary mt-4 text-sm">New prompt</a>
						{/if}
					</div>
				{:else}
					<ul aria-label="Prompts saved from this workspace" class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900">
						{#each prompts as prompt (prompt.id)}
							<li class="flex items-start justify-between gap-4 px-4 py-3">
								<a href={promptHref(prompt.id)} class="min-w-0 hover:underline">
									<span class="block truncate text-sm font-medium text-slate-900 dark:text-white">
										{prompt.name}
										<span class="ml-1 text-xs font-normal text-slate-500">v{prompt.version}</span>
									</span>
									<span class="block truncate text-sm text-slate-600 dark:text-slate-300">
										{prompt.description?.trim() || prompt.body.slice(0, 140)}
									</span>
									<span class="block text-xs text-slate-500 dark:text-slate-400">Updated {formatWorkspaceHomeDate(prompt.updatedAt)}</span>
								</a>
								{#if isPinned(prompt)}
									<span class="badge badge--success shrink-0">Pinned v{workspace?.pinnedPrompt?.version}</span>
								{:else if canPinPrompt}
									<button
										type="button"
										class="btn btn--secondary shrink-0 text-sm"
										disabled={busy}
										onclick={() =>
											pin(
												prompt.id,
												prompt.version,
												workspace?.pinnedPrompt ? `Pin "${prompt.name}" instead? New runs will use it.` : undefined,
											)}
									>
										Pin
									</button>
								{/if}
							</li>
						{/each}
					</ul>
					{#if total > prompts.length}
						<a href={FIND_ROUTES.promptsForWorkspace(workspaceId)} class="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
							See all {total} in the library
						</a>
					{/if}
				{/if}
			{/if}
		</section>
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
