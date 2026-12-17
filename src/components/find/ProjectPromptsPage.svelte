<script lang="ts">
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import { FIND_ROUTES, type Project } from "../../lib/find";
	import { fetchProject, pinProjectPrompt, unpinProjectPrompt } from "../../lib/find/project-api";
	import { formatProjectHomeDate } from "../../lib/find/project-home";
	import {
		getPromptVersion,
		listPromptTemplates,
		type PromptTemplateRecord,
		type PromptVersionRecord,
	} from "../../lib/prompt-template-api";
	import { templateSlots } from "../../lib/prompt-template-render";
	import { matchesSearch, SEARCH_THRESHOLD } from "../../lib/find/project-tab-views";

	interface Props {
		orgId: string;
		projectId: string;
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
		projectId,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		showBenchmarks,
		canReadPrompts,
		canCreatePrompts,
		canPinPrompt,
	}: Props = $props();

	let project = $state<Project | null>(null);
	let prompts = $state<PromptTemplateRecord[]>([]);
	let total = $state(0);
	let pinned = $state<PromptVersionRecord | null>(null);
	let pinnedError = $state<string | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let busy = $state(false);
	let actionError = $state<string | null>(null);

	const pinnedSlots = $derived(pinned ? templateSlots(pinned.body) : []);
	let query = $state("");
	// The default prompt leads the list; the rest follow, most recently updated first.
	const others = $derived(
		prompts.filter((prompt) => !isPinned(prompt) && matchesSearch(query, [prompt.name, prompt.description, prompt.body])),
	);
	const pinnedMatches = $derived(!pinned || matchesSearch(query, [pinned.name, pinned.body]));

	async function loadPinned(ws: Project | null) {
		pinned = null;
		pinnedError = null;
		if (!ws?.pinnedPrompt || !canReadPrompts) return;
		try {
			pinned = await getPromptVersion(orgId, ws.pinnedPrompt.templateId, ws.pinnedPrompt.version);
		} catch (err) {
			pinnedError = err instanceof Error ? err.message : "The default prompt can't be loaded.";
		}
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ project: ws }, page] = await Promise.all([
				fetchProject(orgId, projectId),
				canReadPrompts
					? listPromptTemplates(orgId, { projectId: projectId, limit: 50 })
					: Promise.resolve({ items: [], total: 0 }),
			]);
			project = ws;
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
		projectId;
		void load();
	});

	async function pin(templateId: string, version: number, confirmMessage?: string) {
		if (busy || (confirmMessage && !confirm(confirmMessage))) return;
		busy = true;
		actionError = null;
		try {
			const pinnedPrompt = await pinProjectPrompt(orgId, projectId, { templateId, version });
			if (project) project = { ...project, pinnedPrompt };
			await loadPinned(project);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not set the default prompt";
		} finally {
			busy = false;
		}
	}

	async function unpin() {
		if (busy || !confirm("Clear the default prompt? New benchmarks and comparisons will start without a prompt. Existing benchmarks keep theirs.")) {
			return;
		}
		busy = true;
		actionError = null;
		try {
			await unpinProjectPrompt(orgId, projectId);
			if (project) project = { ...project, pinnedPrompt: undefined };
			pinned = null;
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not clear the default prompt";
		} finally {
			busy = false;
		}
	}

	function promptHref(id: string): string {
		return FIND_ROUTES.prompt(projectId, id);
	}

	function isPinned(prompt: PromptTemplateRecord): boolean {
		return project?.pinnedPrompt?.templateId === prompt.id;
	}
</script>

{#snippet actions()}
	{#if canReadPrompts}
		<div class="flex items-center gap-2">
			{#if canCreatePrompts}
				<a href={FIND_ROUTES.promptNew(projectId)} class="btn btn--primary text-sm">New prompt</a>
			{/if}
		</div>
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
	<ProjectTabs {orgId} {projectId} current="prompts" {showQuickCompare} {showBenchmarks} {actions} />
	<ProjectTabPanel>
		<section aria-labelledby="prompt-stage-title" class="space-y-4">
			<div>
				<h2 id="prompt-stage-title" class="section-title">Prompts</h2>
				<p class="mt-1 max-w-2xl text-sm text-ink-muted">The prompts this project sends. The default is where new comparisons and benchmarks start.</p>
				<details class="mt-1 max-w-2xl text-sm text-ink-muted">
					<summary class="link cursor-pointer">How prompts are used</summary>
					<p class="mt-2">
						Each comparison or benchmark can pick another prompt or version. An approval records the version it was tested on, so
						what you approve is what ships. Changing the default doesn't change existing benchmarks.
					</p>
				</details>
			</div>

			{#if actionError}
				<p role="alert" class="notice notice--danger">{actionError}</p>
			{/if}

			{#if !canReadPrompts}
				<p class="panel panel--muted text-sm text-ink-muted">You don't have access to prompts. Ask an org admin to turn this on for you.</p>
			{:else if loading}
				<p role="status" class="text-sm text-ink-subtle">Loading prompts…</p>
			{:else if error}
				<div role="alert" class="notice notice--danger">
					{error}
					<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
				</div>
			{:else if prompts.length === 0 && !pinned}
				<div class="rounded-card border border-dashed border-line px-6 py-8 text-center">
					<p class="text-sm font-medium text-ink">No prompts in this project yet</p>
					<p class="mt-1 text-sm text-ink-muted">
						{canCreatePrompts ? "Use New prompt to write the prompt your app will send, then make it the default." : "Someone who can create prompts can add one here."}
					</p>
				</div>
			{:else}
				{#if prompts.length > SEARCH_THRESHOLD || query}
					<input type="search" class="form-input w-full max-w-xs text-sm" placeholder="Search prompts" aria-label="Search prompts" bind:value={query} />
				{/if}
				{#if pinnedError}
					<p role="alert" class="notice notice--danger">{pinnedError}</p>
				{:else if !pinned}
					<p class="notice notice--info">No default prompt yet. New comparisons and benchmarks start empty until you choose one with <strong>Make default</strong>.</p>
				{/if}

				<ul aria-label="Prompts in this project" class="card divide-y divide-line overflow-hidden">
					{#if pinned && pinnedMatches}
						<li class="border-l-4 border-l-brand-500 bg-surface-accent px-4 py-3 dark:border-l-brand-400">
							<div class="flex flex-wrap items-start justify-between gap-3">
								<a href={promptHref(pinned.templateId)} class="min-w-0 hover:underline">
									<span class="block text-sm font-medium text-ink">{pinned.name}</span>
									<span class="block text-xs text-ink-subtle">
										{#if pinnedSlots.length > 0}
											Fills {pinnedSlots.map((slot) => `{{${slot}}}`).join(", ")} from each benchmark case
										{:else}
											No slots: sent as the system message, each case's input as the user message
										{/if}
									</span>
								</a>
								<span class="flex shrink-0 flex-wrap items-center gap-2">
									<span class="badge badge--success">Default v{pinned.version}</span>
									{#if canPinPrompt}
										<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={unpin}>Clear default</button>
									{/if}
								</span>
							</div>
							{#if pinned.currentVersion > pinned.version}
								<div class="notice notice--warning mt-2 flex flex-wrap items-center justify-between gap-2">
									<span>v{pinned.currentVersion} exists. New benchmarks and comparisons still start with v{pinned.version}.</span>
									{#if canPinPrompt}
										<button
											type="button"
											class="btn btn--secondary btn--sm"
											disabled={busy}
											onclick={() =>
												pin(
													pinned!.templateId,
													pinned!.currentVersion,
													`Make v${pinned!.currentVersion} the default? New benchmarks and comparisons will start with it. Existing benchmarks keep their version.`,
												)}
										>
											Make v{pinned.currentVersion} the default
										</button>
									{/if}
								</div>
							{/if}
							<details class="mt-2">
								<summary class="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">Show the prompt text</summary>
								<pre class="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface p-3 text-sm text-ink">{pinned.body}</pre>
								<p class="mt-1 text-xs text-ink-subtle">A run stops before it starts if the dataset's cases don't provide the slots.</p>
							</details>
						</li>
					{/if}
					{#each others as prompt (prompt.id)}
						<li class="flex items-start justify-between gap-4 px-4 py-3">
							<a href={promptHref(prompt.id)} class="min-w-0 hover:underline">
								<span class="block truncate text-sm font-medium text-ink">
									{prompt.name}
									<span class="ml-1 text-xs font-normal text-ink-subtle">v{prompt.version}</span>
								</span>
								<span class="block truncate text-sm text-ink-muted">{prompt.description?.trim() || prompt.body.slice(0, 140)}</span>
								<span class="block text-xs text-ink-subtle">Updated {formatProjectHomeDate(prompt.updatedAt)}</span>
							</a>
							{#if canPinPrompt}
								<button
									type="button"
									class="btn btn--secondary btn--sm shrink-0"
									disabled={busy}
									onclick={() =>
										pin(
											prompt.id,
											prompt.version,
											project?.pinnedPrompt ? `Make "${prompt.name}" the default instead? New benchmarks and comparisons will start with it.` : undefined,
										)}
								>
									Make default
								</button>
							{/if}
						</li>
					{/each}
					{#if others.length === 0 && !(pinned && pinnedMatches)}
						<li class="px-4 py-3 text-sm text-ink-muted">
							No prompts match. <button type="button" class="link" onclick={() => (query = "")}>Show all</button>
						</li>
					{/if}
				</ul>
				{#if total > prompts.length}
					<p class="text-sm text-ink-subtle">Showing the {prompts.length} most recently updated of {total}.</p>
				{/if}
			{/if}
		</section>
	</ProjectTabPanel>
</FindModelsProjectLayout>
