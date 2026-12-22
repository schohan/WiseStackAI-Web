<script lang="ts">
	/** A project's prompts: the default new comparisons and benchmarks start from, then the rest. */
	import { onMount } from "svelte";
	import OutputDiff from "../drift/OutputDiff.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import FindModelsProjectLayout from "./FindModelsProjectLayout.svelte";
	import ProjectTabs from "./ProjectTabs.svelte";
	import ProjectTabPanel from "./ProjectTabPanel.svelte";
	import { FIND_ROUTES, type Project } from "../../lib/find";
	import { fetchProject, pinProjectPrompt, unpinProjectPrompt } from "../../lib/find/project-api";
	import { formatProjectHomeDate } from "../../lib/find/project-home";
	import {
		getPromptTemplate,
		getPromptVersion,
		listPromptTemplates,
		type PromptTemplateRecord,
		type PromptVersionRecord,
	} from "../../lib/prompt-template-api";
	import { templateSlots } from "../../lib/prompt-template-render";
	import { matchesSearch, SEARCH_THRESHOLD } from "../../lib/find/project-tab-views";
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
		canReadPrompts: boolean;
		canCreatePrompts: boolean;
		canPinPrompt: boolean;
	}

	let {
		orgId,
		projectId,
		initialCounts,
		heading,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		showBenchmarks,
		canReadPrompts,
		canCreatePrompts,
		canPinPrompt,
	}: Props = $props();

	const PAGE = 50;

	let project = $state<Project | null>(null);
	let prompts = $state<PromptTemplateRecord[]>([]);
	/** Prompts matching the search, and in the whole project. */
	let total = $state(0);
	let projectTotal = $state(0);
	/** The default: its prompt, and the text of the version chosen. Either can fail to load. */
	let defaultPrompt = $state<PromptTemplateRecord | null>(null);
	let pinned = $state<PromptVersionRecord | null>(null);
	let pinnedError = $state<string | null>(null);
	let loading = $state(true);
	let loadingMore = $state(false);
	let searching = $state(false);
	let error = $state<string | null>(null);
	let busy = $state(false);
	let actionError = $state<string | null>(null);
	let query = $state("");
	let comparing = $state(false);
	/** Prompt just saved in the editor: marked in the list, with what was saved. */
	let focusId = $state<string | null>(null);
	let savedAs = $state<string | null>(null);

	let asking = $state<{ title: string; text: string; label: string; run: () => Promise<void> } | null>(null);
	let askOpen = $state(false);

	const pin = $derived(project?.pinnedPrompt ?? null);
	// The default prompt leads the list; the rest follow, most recently updated first.
	const others = $derived(prompts.filter((prompt) => prompt.id !== pin?.templateId));
	const pinnedMatches = $derived(
		pin !== null && (!defaultPrompt || matchesSearch(query, [defaultPrompt.name, defaultPrompt.body, pinned?.body])),
	);
	const savedPrompt = $derived(focusId ? [defaultPrompt, ...prompts].find((prompt) => prompt?.id === focusId) : undefined);

	async function loadDefault(ws: Project | null) {
		defaultPrompt = null;
		pinned = null;
		pinnedError = null;
		comparing = false;
		if (!ws?.pinnedPrompt || !canReadPrompts) return;
		const { templateId, version } = ws.pinnedPrompt;
		const [record, text] = await Promise.allSettled([getPromptTemplate(orgId, templateId), getPromptVersion(orgId, templateId, version)]);
		if (record.status === "fulfilled") defaultPrompt = record.value;
		if (text.status === "fulfilled") pinned = text.value;
		else pinnedError = text.reason instanceof Error ? text.reason.message : "The default prompt can't be loaded.";
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const [{ project: ws }, page] = await Promise.all([
				fetchProject(orgId, projectId),
				canReadPrompts ? listPromptTemplates(orgId, { projectId, limit: PAGE }) : Promise.resolve({ items: [], total: 0 }),
			]);
			project = ws;
			prompts = page.items;
			total = projectTotal = page.total;
			await loadDefault(ws);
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

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		focusId = params.get("focus");
		savedAs = params.get("saved");
		// A reload shouldn't say it was saved again.
		if (focusId) window.history.replaceState(window.history.state, "", window.location.pathname);
	});

	// The server searches every prompt of the project, not only the ones shown.
	let request = 0;
	async function fetchPage(offset: number) {
		const mine = ++request;
		if (offset > 0) loadingMore = true;
		else searching = true;
		actionError = null;
		try {
			const page = await listPromptTemplates(orgId, { projectId, q: query.trim() || undefined, limit: PAGE, offset });
			if (mine !== request) return;
			const known = new Set(offset > 0 ? prompts.map((prompt) => prompt.id) : []);
			prompts = offset > 0 ? [...prompts, ...page.items.filter((item) => !known.has(item.id))] : page.items;
			total = page.total;
		} catch (err) {
			if (mine === request) actionError = err instanceof Error ? err.message : "Couldn't load prompts.";
		} finally {
			if (mine === request) loadingMore = searching = false;
		}
	}

	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	function search(now = false) {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => void fetchPage(0), now ? 0 : 250);
	}

	async function setDefault(templateId: string, version: number) {
		if (busy) return;
		busy = true;
		actionError = null;
		try {
			const pinnedPrompt = await pinProjectPrompt(orgId, projectId, { templateId, version });
			if (project) project = { ...project, pinnedPrompt };
			await loadDefault(project);
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not set the default prompt";
		} finally {
			busy = false;
			askOpen = false;
		}
	}

	async function clearDefault() {
		if (busy) return;
		busy = true;
		actionError = null;
		try {
			await unpinProjectPrompt(orgId, projectId);
			const was = defaultPrompt;
			if (project) project = { ...project, pinnedPrompt: undefined };
			defaultPrompt = null;
			pinned = null;
			pinnedError = null;
			if (was && !prompts.some((prompt) => prompt.id === was.id)) prompts = [was, ...prompts];
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not clear the default prompt";
		} finally {
			busy = false;
			askOpen = false;
		}
	}

	function ask(next: NonNullable<typeof asking>) {
		asking = next;
		askOpen = true;
	}

	function makeDefault(prompt: PromptTemplateRecord) {
		if (!pin) return void setDefault(prompt.id, prompt.version);
		const same = prompt.id === pin.templateId;
		ask({
			title: same ? `Make v${prompt.version} the default?` : `Make "${prompt.name}" the default?`,
			text: `New comparisons and benchmarks will start with it. Existing ones keep ${same ? "their version" : "their prompt"}.`,
			label: "Make default",
			run: () => setDefault(prompt.id, prompt.version),
		});
	}

	function askClear() {
		ask({
			title: "Clear the default prompt?",
			text: "New comparisons and benchmarks will start without a prompt. Existing ones keep theirs, and the prompt itself stays here.",
			label: "Clear default",
			run: clearDefault,
		});
	}

	function meta(prompt: PromptTemplateRecord): string {
		return [prompt.createdByName, `Updated ${formatProjectHomeDate(prompt.updatedAt)}`, prompt.canEdit ? "" : "View only"].filter(Boolean).join(" · ");
	}
</script>

{#snippet clearButton()}
	{#if canPinPrompt}<button type="button" class="btn btn--ghost btn--sm shrink-0" disabled={busy} onclick={askClear}>Clear default</button>{/if}
{/snippet}

{#snippet row(prompt: PromptTemplateRecord, version: number, text: string)}
	{@const slots = templateSlots(text)}
	<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
		<div class="min-w-0 flex-1 basis-64 space-y-1">
			<p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
				<a href={FIND_ROUTES.prompt(projectId, prompt.id)} class="min-w-0 font-medium text-ink wrap-anywhere hover:underline">{prompt.name}</a>
				<span class="text-xs text-ink-subtle">v{version}</span>
				{#if prompt.id === pin?.templateId}<span class="badge badge--success">Default</span>{/if}
				{#if prompt.id === focusId}<span class="badge badge--info">Just saved</span>{/if}
			</p>
			{#if prompt.description?.trim()}<p class="text-sm text-ink-subtle wrap-anywhere">{prompt.description}</p>{/if}
			{#if text.length > 160 || text.includes("\n")}
				<details class="group">
					<summary class="cursor-pointer list-none text-sm text-ink-muted hover:text-ink">
						<span class="line-clamp-2 wrap-anywhere group-open:hidden">{text}</span>
						<span class="text-xs font-medium underline"><span class="group-open:hidden">Show text</span><span class="hidden group-open:inline">Hide text</span></span>
					</summary>
					<pre class="panel panel--muted mt-2 max-h-72 overflow-auto whitespace-pre-wrap wrap-anywhere font-sans text-sm text-ink">{text}</pre>
				</details>
			{:else}
				<p class="text-sm text-ink-muted wrap-anywhere">{text}</p>
			{/if}
			<p class="text-xs text-ink-subtle">
				{meta(prompt)}{#if slots.length > 0}{" · "}{slots.length === 1 ? "Slot" : "Slots"}: {slots.map((slot) => `{{${slot}}}`).join(", ")}{/if}
			</p>
		</div>
		{#if prompt.id === pin?.templateId}
			{@render clearButton()}
		{:else if canPinPrompt}
			<button type="button" class="btn btn--secondary btn--sm shrink-0" disabled={busy} onclick={() => makeDefault(prompt)}>Make default</button>
		{/if}
	</div>
{/snippet}

{#snippet actions()}
	{#if canReadPrompts}
		{#if canCreatePrompts}<a href={FIND_ROUTES.promptNew(projectId)} class="btn btn--primary text-sm">New prompt</a>{/if}
	{/if}
{/snippet}

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name ?? heading.name}
	projectDescription={project ? project.description : heading.description}
	breadcrumbLabel="Prompts"
	chrome="overview"
>
	<ProjectTabs {projectId} {initialCounts} current="prompts" {showQuickCompare} {showBenchmarks} />
	<ProjectTabPanel>
		<section aria-labelledby="prompt-stage-title" class="space-y-4">
			<div class="flex flex-wrap items-start justify-between gap-3">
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
				{@render actions()}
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
			{:else if projectTotal === 0 && !pin}
				<div class="rounded-card border border-dashed border-line px-6 py-8 text-center">
					<p class="text-sm font-medium text-ink">No prompts in this project yet</p>
					<p class="mt-1 text-sm text-ink-muted">
						{canCreatePrompts ? "Use New prompt to write the prompt your app will send, then make it the default." : "Someone who can create prompts can add one here."}
					</p>
				</div>
			{:else}
				{#if savedPrompt}
					<p class="notice notice--success text-sm" role="status">
						{#if savedAs === "new"}"{savedPrompt.name}" was added.{:else if savedAs?.startsWith("v")}"{savedPrompt.name}" was saved as {savedAs}.{:else}"{savedPrompt.name}" was saved.{/if}
						{#if pin?.templateId === savedPrompt.id && pin.version < savedPrompt.version}The default is still v{pin.version}.{/if}
					</p>
				{/if}
				{#if projectTotal > SEARCH_THRESHOLD || query}
					<input
						type="search"
						class="form-input w-full max-w-xs text-sm"
						placeholder="Search names and text"
						aria-label="Search prompts"
						bind:value={query}
						oninput={() => search()}
					/>
				{/if}
				{#if !pin}
					<p class="notice notice--info">No default prompt yet. New comparisons and benchmarks start empty until you choose one{canPinPrompt ? " with " : "."}{#if canPinPrompt}<strong>Make default</strong>.{/if}</p>
				{/if}

				<ul aria-label="Prompts in this project" aria-busy={searching} class="card divide-y divide-line overflow-hidden">
					{#if pin && pinnedMatches}
						<li class="border-l-4 border-l-brand-500 bg-surface-accent px-4 py-3 dark:border-l-brand-400">
							{#if defaultPrompt && pinned}
								{@render row(defaultPrompt, pin.version, pinned.body)}
								{#if defaultPrompt.version > pin.version}
									<div class="notice notice--warning mt-3 space-y-3 text-sm">
										<p>v{defaultPrompt.version} is newer. New comparisons and benchmarks still start with v{pin.version}.</p>
										{#if comparing}
											<OutputDiff baseline={pinned.body} latest={defaultPrompt.body} baselineLabel="v{pin.version} (default)" latestLabel="v{defaultPrompt.version}" />
										{/if}
										<div class="flex flex-wrap gap-2">
											<button type="button" class="btn btn--secondary btn--sm" aria-expanded={comparing} onclick={() => (comparing = !comparing)}>{comparing ? "Hide what changed" : "See what changed"}</button>
											{#if canPinPrompt}
												<button type="button" class="btn btn--secondary btn--sm" disabled={busy} onclick={() => defaultPrompt && makeDefault(defaultPrompt)}>Make v{defaultPrompt.version} the default</button>
											{/if}
										</div>
									</div>
								{/if}
							{:else}
								<div class="flex flex-wrap items-start justify-between gap-3">
									<p class="flex flex-wrap items-center gap-2 text-sm">
										{#if defaultPrompt}<a href={FIND_ROUTES.prompt(projectId, defaultPrompt.id)} class="font-medium text-ink hover:underline">{defaultPrompt.name}</a>{:else}<span class="font-medium text-ink">Default prompt</span>{/if}
										<span class="text-xs text-ink-subtle">v{pin.version}</span>
										<span class="badge badge--danger">Can't be loaded</span>
									</p>
									{@render clearButton()}
								</div>
								<p class="mt-1 text-sm text-ink-muted" role="alert">
									{pinnedError ?? "Its details can't be loaded."} New comparisons and benchmarks may start without a prompt.
									<button type="button" class="link" onclick={() => loadDefault(project)}>Retry</button>
								</p>
							{/if}
						</li>
					{/if}
					{#each others as prompt (prompt.id)}
						<li class="px-4 py-3">
							{@render row(prompt, prompt.version, prompt.body)}
						</li>
					{/each}
					{#if others.length === 0 && !pinnedMatches}
						<li class="px-4 py-3 text-sm text-ink-muted" role="status">
							{#if searching}Searching…{:else}No prompts match. <button type="button" class="link" onclick={() => { query = ""; search(true); }}>Show all</button>{/if}
						</li>
					{/if}
				</ul>
				{#if total > prompts.length}
					<div class="flex flex-wrap items-center gap-3 text-sm text-ink-subtle">
						<span>Showing {prompts.length} of {total}{query.trim() ? " that match" : ""}, most recently updated first.</span>
						<button type="button" class="btn btn--secondary btn--sm" aria-busy={loadingMore} disabled={loadingMore} onclick={() => fetchPage(prompts.length)}>Show more</button>
					</div>
				{/if}
			{/if}
		</section>
	</ProjectTabPanel>
</FindModelsProjectLayout>

{#if asking}
	<ConfirmDialog bind:open={askOpen} title={asking.title} confirmLabel={asking.label} {busy} onconfirm={asking.run}>{asking.text}</ConfirmDialog>
{/if}
