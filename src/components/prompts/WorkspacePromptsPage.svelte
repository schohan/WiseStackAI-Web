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
		class="flex min-h-11 flex-col justify-center gap-0.5 border-b border-slate-100 py-2 no-underline hover:bg-slate-50 dark:border-gray-800 dark:hover:bg-gray-800/60 lg:flex-row lg:items-center lg:gap-4"
	>
		<span class="truncate text-sm font-medium text-slate-900 dark:text-white" title={item.name}>
			{item.name}
		</span>
		<span class="text-xs text-slate-500 lg:hidden">
			{promptSharingWord(item)} · {promptTimeAgo(item.updatedAt)}
		</span>
		<span class="truncate text-xs text-slate-500 lg:min-w-0 lg:flex-1">{promptPreview(item)}</span>
		<span class="hidden shrink-0 text-xs text-slate-500 lg:inline">{promptSharingWord(item)}</span>
		<span class="hidden shrink-0 text-xs text-slate-500 lg:inline">{promptTimeAgo(item.updatedAt)}</span>
	</a>
{/snippet}

{#snippet moreButton(group: "in" | "shared" | "flat", shown: number, total: number, state: "idle" | "loading" | "error")}
	{#if shown < total || state === "error"}
		<button
			type="button"
			class="btn btn--secondary mt-3 min-h-11"
			disabled={state === "loading"}
			onclick={() => showMore(group)}
		>
			{moreLabel(shown, total, state)}
		</button>
	{/if}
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
			<p class="text-sm text-slate-700 dark:text-slate-200">You don't have access to prompts.</p>
		{:else}
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Prompts</h2>
			<p class="mt-1 text-sm text-slate-500">Reusable text for Try this model and Model Matcher.</p>
			{#if canCreate}
				<a class="btn btn--primary mt-4 min-h-11" href={FIND_ROUTES.workspacePromptNew(workspaceId)}>
					New prompt
				</a>
			{/if}

			<div class="mt-4 max-w-xl">
				<label class="form-label" for="prompt-search">Search prompts</label>
				<input
					id="prompt-search"
					class="form-input"
					placeholder="Search by name or text"
					bind:value={query}
				/>
			</div>

			<div class="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filter prompts">
				{#each [{ id: "mine", label: "Mine" }, { id: "team", label: "Team" }, { id: "org", label: "Organization" }] as option (option.id)}
					<button
						type="button"
						class="min-h-11 rounded-full px-3 text-sm {chip === option.id
							? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300'
							: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-gray-800'}"
						aria-pressed={chip === option.id}
						onclick={() => (chip = chip === option.id ? null : (option.id as Chip))}
					>
						{option.label}
					</button>
				{/each}
				{#if chip}
					<button type="button" class="min-h-11 px-2 text-sm text-slate-600 dark:text-slate-300" onclick={clearFilters}>
						Clear filter
					</button>
				{/if}
			</div>

			{#if teamDirectoryError}
				<p class="mt-4 text-sm text-slate-700 dark:text-slate-200" role="alert">
					Couldn't load team prompts.
					<button type="button" class="btn btn--ghost min-h-11" onclick={() => reload()}>Retry</button>
				</p>
			{/if}

			<div class="mt-6">
				{#if phase === "loading"}
					<p class="text-sm text-slate-500">Loading prompts…</p>
				{:else if phase === "searching"}
					<p class="text-sm text-slate-500">Searching…</p>
				{:else if error}
					<p class="text-sm text-slate-700 dark:text-slate-200" role="alert">
						{error}
						<button type="button" class="btn btn--ghost min-h-11" onclick={() => reload()}>Retry</button>
					</p>
				{:else if filtering && (chip ? flatTotal === 0 : inTotal === 0 && sharedTotal === 0)}
					<p class="text-sm text-slate-700 dark:text-slate-200">No prompts match.</p>
					<button type="button" class="btn btn--ghost mt-2 min-h-11" onclick={clearFilters}>Clear</button>
				{:else if fullEmpty}
					<p class="text-sm text-slate-700 dark:text-slate-200">You don't have any prompts yet.</p>
					<p class="mt-1 text-sm text-slate-500">Save one here, or write it while you try a model.</p>
				{:else if chip}
					<div>
						{#each flatItems as item (item.id)}
							{@render row(item)}
						{/each}
						{@render moreButton("flat", flatItems.length, flatTotal, flatMoreState)}
					</div>
				{:else}
					<section>
						<h3 class="text-sm font-medium text-slate-700 dark:text-slate-200">In this workspace</h3>
						{#if inItems.length === 0}
							<p class="mt-2 text-sm text-slate-500">Nothing saved in this workspace yet.</p>
						{:else}
							<div class="mt-2">
								{#each inItems as item (item.id)}
									{@render row(item)}
								{/each}
								{@render moreButton("in", inItems.length, inTotal, inMoreState)}
							</div>
						{/if}
					</section>
					<section class="mt-6">
						<h3 class="text-sm font-medium text-slate-700 dark:text-slate-200">Shared with you</h3>
						{#if sharedItems.length === 0}
							<p class="mt-2 text-sm text-slate-500">Nothing shared with you yet.</p>
						{:else}
							<div class="mt-2">
								{#each sharedItems as item (item.id)}
									{@render row(item)}
								{/each}
								{@render moreButton("shared", sharedItems.length, sharedTotal, sharedMoreState)}
							</div>
						{/if}
					</section>
				{/if}
			</div>
		{/if}
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>
