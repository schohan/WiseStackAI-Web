<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		listPromptTemplates,
		promptPreview,
		promptSharingWord,
		promptTimeAgo,
		type PromptTemplateRecord,
		type PromptVisibility,
	} from "../../lib/prompt-template-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		canRead?: boolean;
		canCreate?: boolean;
	}

	type Chip = "mine" | "team" | "org";

	let {
		orgId,
		workspaceId,
		activeTeamId,
		activeTeamName,
		canRead = false,
		canCreate = false,
	}: Props = $props();

	let workspaceName = $state<string | undefined>(undefined);
	let query = $state("");
	let appliedQuery = $state("");
	let chip = $state<Chip | null>(null);
	let phase = $state<"loading" | "searching" | "ready">("loading");
	let error = $state<string | null>(null);
	let teamDirectoryError = $state(false);
	let inItems = $state<PromptTemplateRecord[]>([]);
	let inTotal = $state(0);
	let sharedItems = $state<PromptTemplateRecord[]>([]);
	let sharedTotal = $state(0);
	let flatItems = $state<PromptTemplateRecord[]>([]);
	let flatTotal = $state(0);
	let inMoreState = $state<"idle" | "loading" | "error">("idle");
	let sharedMoreState = $state<"idle" | "loading" | "error">("idle");
	let flatMoreState = $state<"idle" | "loading" | "error">("idle");
	let started = false;
	let loadSeq = 0;

	const filtering = $derived(appliedQuery.trim().length > 0 || chip !== null);
	const fullEmpty = $derived(
		phase === "ready" && !error && !filtering && inTotal === 0 && sharedTotal === 0,
	);

	$effect(() => {
		const next = query;
		const handle = setTimeout(() => {
			appliedQuery = next;
		}, 200);
		return () => clearTimeout(handle);
	});

	$effect(() => {
		if (!canRead) return;
		appliedQuery;
		chip;
		void reload();
	});

	$effect(() => {
		if (phase !== "ready" || typeof window === "undefined") return;
		const id = new URLSearchParams(window.location.search).get("focus");
		if (!id) return;
		const row = document.querySelector<HTMLElement>(`[data-prompt-id="${CSS.escape(id)}"]`);
		row?.focus();
	});

	async function reload() {
		const seq = ++loadSeq;
		phase = started ? "searching" : "loading";
		error = null;
		inMoreState = "idle";
		sharedMoreState = "idle";
		flatMoreState = "idle";
		try {
			const workspacePromise = fetchWorkspace(orgId, workspaceId).catch(() => null);
			if (chip) {
				const page = await listPromptTemplates(orgId, listQuery(0));
				if (seq !== loadSeq) return;
				flatItems = page.items;
				flatTotal = page.total;
				teamDirectoryError = page.teamDirectoryError;
			} else {
				const [local, shared, workspace] = await Promise.all([
					listPromptTemplates(orgId, listQuery(0, "in")),
					listPromptTemplates(orgId, listQuery(0, "shared")),
					workspacePromise,
				]);
				if (seq !== loadSeq) return;
				inItems = local.items;
				inTotal = local.total;
				sharedItems = shared.items;
				sharedTotal = shared.total;
				teamDirectoryError = local.teamDirectoryError || shared.teamDirectoryError;
				if (workspace?.workspace?.name) workspaceName = workspace.workspace.name;
				started = true;
				phase = "ready";
				return;
			}
			const workspace = await workspacePromise;
			if (seq !== loadSeq) return;
			if (workspace?.workspace?.name) workspaceName = workspace.workspace.name;
			started = true;
			phase = "ready";
		} catch {
			if (seq !== loadSeq) return;
			error = "Couldn't load prompts.";
			phase = "ready";
			started = true;
		}
	}

	function listQuery(offset: number, group?: "in" | "shared") {
		const q = appliedQuery.trim();
		const queryParams: {
			q?: string;
			limit: number;
			offset: number;
			mine?: boolean;
			visibility?: PromptVisibility;
			presetId?: string;
			excludePresetId?: string;
		} = { limit: 50, offset };
		if (q) queryParams.q = q;
		if (chip === "mine") queryParams.mine = true;
		else if (chip === "team") queryParams.visibility = "team";
		else if (chip === "org") queryParams.visibility = "org";
		else if (group === "in") queryParams.presetId = workspaceId;
		else if (group === "shared") queryParams.excludePresetId = workspaceId;
		return queryParams;
	}

	async function showMore(group: "in" | "shared" | "flat") {
		const seq = loadSeq;
		if (group === "in") inMoreState = "loading";
		else if (group === "shared") sharedMoreState = "loading";
		else flatMoreState = "loading";
		try {
			const offset =
				group === "in" ? inItems.length : group === "shared" ? sharedItems.length : flatItems.length;
			const page = await listPromptTemplates(
				orgId,
				listQuery(offset, group === "flat" ? undefined : group),
			);
			if (seq !== loadSeq) return;
			if (group === "in") {
				inItems = [...inItems, ...page.items];
				inTotal = page.total;
				inMoreState = "idle";
			} else if (group === "shared") {
				sharedItems = [...sharedItems, ...page.items];
				sharedTotal = page.total;
				sharedMoreState = "idle";
			} else {
				flatItems = [...flatItems, ...page.items];
				flatTotal = page.total;
				flatMoreState = "idle";
			}
		} catch {
			if (seq !== loadSeq) return;
			if (group === "in") inMoreState = "error";
			else if (group === "shared") sharedMoreState = "error";
			else flatMoreState = "error";
		}
	}

	function clearFilters() {
		query = "";
		appliedQuery = "";
		chip = null;
	}

	function moreLabel(shown: number, total: number, state: "idle" | "loading" | "error"): string {
		if (state === "loading") return "Loading…";
		if (state === "error") return "Couldn't load more. Try again.";
		return `Show more (${shown} of ${total})`;
	}
</script>

{#snippet row(item: PromptTemplateRecord)}
	<a
		href={FIND_ROUTES.workspacePrompt(workspaceId, item.id)}
		data-prompt-id={item.id}
		class="data-row"
	>
		<span class="data-row-title" title={item.name}>
			{item.name}
		</span>
		<span class="data-row-meta">
			{promptSharingWord(item)} · {promptTimeAgo(item.updatedAt)}
		</span>
		<span class="data-row-preview">{promptPreview(item)}</span>
		<span class="data-row-aside">{promptSharingWord(item)}</span>
		<span class="data-row-end">{promptTimeAgo(item.updatedAt)}</span>
	</a>
{/snippet}

{#snippet listHead()}
	<div class="data-list-head" aria-hidden="true">
		<span>Name</span>
		<span>Preview</span>
		<span>Sharing</span>
		<span class="data-row-end">Updated</span>
	</div>
{/snippet}

{#snippet moreButton(group: "in" | "shared" | "flat", shown: number, total: number, state: "idle" | "loading" | "error")}
	{#if shown < total || state === "error"}
		<div class="card-footer">
			<button
				type="button"
				class="btn btn--secondary min-h-11"
				disabled={state === "loading"}
				onclick={() => showMore(group)}
			>
				{moreLabel(shown, total, state)}
			</button>
		</div>
	{/if}
{/snippet}

{#snippet groupSection(
	title: string,
	empty: string,
	items: PromptTemplateRecord[],
	group: "in" | "shared",
	total: number,
	state: "idle" | "loading" | "error",
)}
	<section class="card overflow-hidden" aria-label={title}>
		<div class="card-header flex items-center justify-between gap-3">
			<h3 class="card-title">{title}</h3>
			{#if total > 0}
				<span class="badge badge--neutral">{total}</span>
			{/if}
		</div>
		{#if items.length === 0}
			<div class="card-body">
				<p class="text-sm text-slate-500">{empty}</p>
			</div>
		{:else}
			{@render listHead()}
			{#each items as item (item.id)}
				{@render row(item)}
			{/each}
			{@render moreButton(group, items.length, total, state)}
		{/if}
	</section>
{/snippet}

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	{workspaceName}
	hidePageHeader
>
	<WorkspaceTabPanel>
		{#if !canRead}
			<div class="card card-body">
				<p class="text-sm text-slate-700 dark:text-slate-200">You don't have access to prompts.</p>
			</div>
		{:else}
			<div class="page-stack">
				<header class="page-header">
					<div class="min-w-0">
						<h2 class="page-title">Prompts</h2>
						<p class="page-lede">Reusable text for Try this model and Model Matcher.</p>
					</div>
					{#if canCreate}
						<a class="btn btn--primary min-h-11 shrink-0" href={FIND_ROUTES.workspacePromptNew(workspaceId)}>
							New prompt
						</a>
					{/if}
				</header>

				<section class="card" aria-label="Find prompts">
					<div class="card-body">
						<div class="max-w-xl">
							<label class="form-label" for="prompt-search">Search prompts</label>
							<input
								id="prompt-search"
								class="form-input mt-1.5"
								placeholder="Search by name or text"
								bind:value={query}
							/>
						</div>
						<div class="chip-row" role="group" aria-label="Filter prompts">
							{#each [{ id: "mine", label: "Mine" }, { id: "team", label: "Team" }, { id: "org", label: "Organization" }] as option (option.id)}
								<button
									type="button"
									class="chip"
									aria-pressed={chip === option.id}
									onclick={() => (chip = chip === option.id ? null : (option.id as Chip))}
								>
									{option.label}
								</button>
							{/each}
							{#if chip}
								<button type="button" class="chip-clear" onclick={clearFilters}>
									Clear filter
								</button>
							{/if}
						</div>
					</div>
				</section>

				{#if teamDirectoryError}
					<div class="card card-body flex flex-wrap items-center gap-3" role="alert">
						<p class="text-sm text-slate-700 dark:text-slate-200">Couldn't load team prompts.</p>
						<button type="button" class="btn btn--secondary min-h-11" onclick={() => reload()}>Retry</button>
					</div>
				{/if}

				{#if phase === "loading"}
					<div class="card card-body">
						<p class="text-sm text-slate-500">Loading prompts…</p>
					</div>
				{:else if phase === "searching"}
					<div class="card card-body">
						<p class="text-sm text-slate-500">Searching…</p>
					</div>
				{:else if error}
					<div class="card card-body flex flex-wrap items-center gap-3" role="alert">
						<p class="text-sm text-slate-700 dark:text-slate-200">{error}</p>
						<button type="button" class="btn btn--secondary min-h-11" onclick={() => reload()}>Retry</button>
					</div>
				{:else if filtering && (chip ? flatTotal === 0 : inTotal === 0 && sharedTotal === 0)}
					<div class="card card-body">
						<p class="text-sm text-slate-700 dark:text-slate-200">No prompts match.</p>
						<button type="button" class="btn btn--secondary mt-3 min-h-11" onclick={clearFilters}>Clear</button>
					</div>
				{:else if fullEmpty}
					<div class="card card-body">
						<p class="text-sm text-slate-700 dark:text-slate-200">You don't have any prompts yet.</p>
						<p class="mt-1 text-sm text-slate-500">Save one here, or write it while you try a model.</p>
					</div>
				{:else if chip}
					<section class="card overflow-hidden" aria-label="Results">
						<div class="card-header flex items-center justify-between gap-3">
							<h3 class="card-title">Results</h3>
							<span class="badge badge--neutral">{flatTotal}</span>
						</div>
						{@render listHead()}
						{#each flatItems as item (item.id)}
							{@render row(item)}
						{/each}
						{@render moreButton("flat", flatItems.length, flatTotal, flatMoreState)}
					</section>
				{:else}
					{@render groupSection(
						"In this workspace",
						"Nothing saved in this workspace yet.",
						inItems,
						"in",
						inTotal,
						inMoreState,
					)}
					{@render groupSection(
						"Shared with you",
						"Nothing shared with you yet.",
						sharedItems,
						"shared",
						sharedTotal,
						sharedMoreState,
					)}
				{/if}
			</div>
		{/if}
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
