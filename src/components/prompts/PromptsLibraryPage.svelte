<script lang="ts">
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
		workspaceId?: string | null;
		canRead?: boolean;
		canCreate?: boolean;
	}

	type Chip = "mine" | "team" | "org";

	let {
		orgId,
		workspaceId = null,
		canRead = false,
		canCreate = false,
	}: Props = $props();

	let workspaceName = $state<string | null>(null);
	let query = $state("");
	let appliedQuery = $state("");
	let chip = $state<Chip | null>(null);
	let phase = $state<"loading" | "searching" | "ready">("loading");
	let error = $state<string | null>(null);
	let teamDirectoryError = $state(false);
	let items = $state<PromptTemplateRecord[]>([]);
	let total = $state(0);
	let moreState = $state<"idle" | "loading" | "error">("idle");
	let started = false;
	let loadSeq = 0;

	const filtering = $derived(appliedQuery.trim().length > 0 || chip !== null);
	const fullEmpty = $derived(phase === "ready" && !error && !filtering && total === 0 && !workspaceId);
	const newHref = $derived(
		workspaceId ? FIND_ROUTES.promptNew({ presetId: workspaceId }) : FIND_ROUTES.promptNew(),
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
		workspaceId;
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
		moreState = "idle";
		try {
			const [page, workspace] = await Promise.all([
				listPromptTemplates(orgId, listQuery(0)),
				workspaceId ? fetchWorkspace(orgId, workspaceId).catch(() => null) : Promise.resolve(null),
			]);
			if (seq !== loadSeq) return;
			items = page.items;
			total = page.total;
			teamDirectoryError = page.teamDirectoryError;
			workspaceName = workspace?.workspace?.name ?? null;
			started = true;
			phase = "ready";
		} catch {
			if (seq !== loadSeq) return;
			error = "Couldn't load prompts.";
			phase = "ready";
			started = true;
		}
	}

	function listQuery(offset: number) {
		const q = appliedQuery.trim();
		const queryParams: {
			q?: string;
			limit: number;
			offset: number;
			mine?: boolean;
			visibility?: PromptVisibility;
			presetId?: string;
		} = { limit: 50, offset };
		if (q) queryParams.q = q;
		if (chip === "mine") queryParams.mine = true;
		else if (chip === "team") queryParams.visibility = "team";
		else if (chip === "org") queryParams.visibility = "org";
		if (workspaceId) queryParams.presetId = workspaceId;
		return queryParams;
	}

	function promptHref(id: string): string {
		if (!workspaceId) return FIND_ROUTES.prompt(id);
		return `${FIND_ROUTES.prompt(id)}?workspace=${encodeURIComponent(workspaceId)}`;
	}

	async function showMore() {
		const seq = loadSeq;
		moreState = "loading";
		try {
			const page = await listPromptTemplates(orgId, listQuery(items.length));
			if (seq !== loadSeq) return;
			items = [...items, ...page.items];
			total = page.total;
			moreState = "idle";
		} catch {
			if (seq !== loadSeq) return;
			moreState = "error";
		}
	}

	function clearFilters() {
		query = "";
		appliedQuery = "";
		chip = null;
	}

	function moreLabel(shown: number, count: number, state: "idle" | "loading" | "error"): string {
		if (state === "loading") return "Loading…";
		if (state === "error") return "Couldn't load more. Try again.";
		return `Show more (${shown} of ${count})`;
	}
</script>

{#snippet row(item: PromptTemplateRecord)}
	<a href={promptHref(item.id)} data-prompt-id={item.id} class="data-row">
		<span class="data-row-title" title={item.name}>{item.name}</span>
		<span class="data-row-meta">{promptSharingWord(item)} · {promptTimeAgo(item.updatedAt)}</span>
		<span class="data-row-preview">{promptPreview(item)}</span>
		<span class="data-row-aside">{promptSharingWord(item)}</span>
		<span class="data-row-end">{promptTimeAgo(item.updatedAt)}</span>
	</a>
{/snippet}

<div class="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
	{#if !canRead}
		<div class="card card-body">
			<p class="text-sm text-slate-700 dark:text-slate-200">You don't have access to prompts.</p>
		</div>
	{:else}
		<div class="page-stack">
			<header class="page-header">
				<div class="min-w-0">
					<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Prompts</h1>
					{#if workspaceId}
						<p class="page-lede">
							Saved from {workspaceName ?? "this workspace"}. These prompts live in the organization library.
						</p>
						<a class="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300" href={FIND_ROUTES.prompts}>
							Show all prompts
						</a>
					{:else}
						<p class="page-lede">Reusable text for Try this model and Model Matcher.</p>
					{/if}
				</div>
				{#if canCreate}
					<a class="btn btn--primary min-h-11 shrink-0" href={newHref}>New prompt</a>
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
							<button type="button" class="chip-clear" onclick={clearFilters}>Clear filter</button>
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
			{:else if filtering && total === 0}
				<div class="card card-body">
					<p class="text-sm text-slate-700 dark:text-slate-200">No prompts match.</p>
					<button type="button" class="btn btn--secondary mt-3 min-h-11" onclick={clearFilters}>Clear</button>
				</div>
			{:else if fullEmpty}
				<div class="card card-body">
					<p class="text-sm text-slate-700 dark:text-slate-200">You don't have any prompts yet.</p>
					<p class="mt-1 text-sm text-slate-500">Save one here, or write it while you try a model.</p>
				</div>
			{:else if workspaceId && total === 0}
				<div class="card card-body">
					<p class="text-sm text-slate-500">Nothing saved from this workspace yet.</p>
				</div>
			{:else}
				<section class="card overflow-hidden" aria-label={workspaceId ? "Saved from this workspace" : "Prompts"}>
					<div class="card-header flex items-center justify-between gap-3">
						<h2 class="card-title">{workspaceId ? "Saved from this workspace" : "All prompts"}</h2>
						{#if total > 0}
							<span class="badge badge--neutral">{total}</span>
						{/if}
					</div>
					<div class="data-list-head" aria-hidden="true">
						<span>Name</span>
						<span>Preview</span>
						<span>Sharing</span>
						<span class="data-row-end">Updated</span>
					</div>
					{#each items as item (item.id)}
						{@render row(item)}
					{/each}
					{#if items.length < total || moreState === "error"}
						<div class="card-footer">
							<button
								type="button"
								class="btn btn--secondary min-h-11"
								disabled={moreState === "loading"}
								onclick={showMore}
							>
								{moreLabel(items.length, total, moreState)}
							</button>
						</div>
					{/if}
				</section>
			{/if}
		</div>
	{/if}
</div>
