<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { quickComparePromptDraftKey, quickComparePromptReturnPath } from "../../lib/find/quick-compare-prompt-return";
	import {
		getPromptTemplate,
		listPromptTemplates,
		promptPreview,
		promptSharingWord,
		type PromptTemplateRecord,
	} from "../../lib/prompt-template-api";

	interface Props {
		orgId: string;
		workspaceId: string;
		disabled?: boolean;
		text: string;
		templateId?: string | null;
		templateName?: string | null;
		baseline?: string | null;
		onapply: (prompt: { id: string; name: string; body: string; version?: number }) => void;
		onclear: () => void;
		ondraft: (body: string) => void;
	}

	let {
		orgId,
		workspaceId,
		disabled = false,
		text,
		templateId = null,
		templateName = null,
		baseline = null,
		onapply,
		onclear,
		ondraft,
	}: Props = $props();

	let canRead = $state(false);
	let canCreate = $state(false);
	type PromptTab = "search" | "in" | "shared";

	let query = $state("");
	let appliedQuery = $state("");
	let tab = $state<PromptTab>("in");
	let phase = $state<"loading" | "ready">("loading");
	let error = $state<string | null>(null);
	let selectError = $state<string | null>(null);
	let teamDirectoryError = $state(false);
	let inItems = $state<PromptTemplateRecord[]>([]);
	let inTotal = $state(0);
	let sharedItems = $state<PromptTemplateRecord[]>([]);
	let sharedTotal = $state(0);
	let searchItems = $state<PromptTemplateRecord[]>([]);
	let searchTotal = $state(0);
	let searchPhase = $state<"idle" | "loading" | "ready">("idle");
	let searchError = $state<string | null>(null);
	let inMoreState = $state<"idle" | "loading" | "error">("idle");
	let sharedMoreState = $state<"idle" | "loading" | "error">("idle");
	let searchMoreState = $state<"idle" | "loading" | "error">("idle");
	let searchInput = $state<HTMLInputElement | null>(null);
	let pending = $state<PromptTemplateRecord | null>(null);
	let groupSeq = 0;
	let searchSeq = 0;
	let hydrated = false;

	const edited = $derived(Boolean(templateId) && text.trim() !== (baseline ?? "").trim());
	const searchQuery = $derived(appliedQuery.trim());
	const createHref = $derived(
		FIND_ROUTES.promptNew({
			presetId: workspaceId,
			returnTo: FIND_ROUTES.workspaceQuickCompareNew(workspaceId),
		}),
	);

	$effect(() => {
		if (!orgId) return;
		let cancelled = false;
		void fetch(`/api/orgs/${orgId}/prompt-templates/access`)
			.then((res) => (res.ok ? res.json() : null))
			.then((data: { canRead?: boolean; canCreate?: boolean } | null) => {
				if (cancelled || !data) return;
				canRead = Boolean(data.canRead);
				canCreate = Boolean(data.canCreate);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		const next = query;
		const handle = setTimeout(() => {
			appliedQuery = next;
		}, 200);
		return () => clearTimeout(handle);
	});

	$effect(() => {
		if (!canRead) return;
		void loadGroups();
	});

	$effect(() => {
		if (!canRead) return;
		const q = searchQuery;
		if (!q) {
			searchItems = [];
			searchTotal = 0;
			searchPhase = "idle";
			searchError = null;
			return;
		}
		void loadSearch(q);
	});

	$effect(() => {
		if (hydrated || typeof window === "undefined") return;
		hydrated = true;
		const params = new URLSearchParams(window.location.search);
		const promptId = params.get("promptId");
		if (promptId) {
			void getPromptTemplate(orgId, promptId)
				.then((item) => {
					onapply({ id: item.id, name: item.name, body: item.body, version: item.version });
					clearDraft();
					const url = new URL(window.location.href);
					url.searchParams.delete("promptId");
					const next = `${url.pathname}${url.search}${url.hash}`;
					window.history.replaceState({}, "", next);
				})
				.catch(() => {
					selectError = "That prompt is no longer available.";
				});
			return;
		}
		if (!quickComparePromptReturnPath(workspaceId, window.location.pathname)) return;
		try {
			const draft = sessionStorage.getItem(quickComparePromptDraftKey(workspaceId));
			if (draft && !text.trim()) ondraft(draft);
		} catch {
			/* storage unavailable */
		}
	});

	async function loadGroups() {
		const seq = ++groupSeq;
		phase = "loading";
		error = null;
		inMoreState = "idle";
		sharedMoreState = "idle";
		try {
			const base = { limit: 20, offset: 0 };
			const [local, shared] = await Promise.all([
				listPromptTemplates(orgId, { ...base, presetId: workspaceId }),
				listPromptTemplates(orgId, { ...base, excludePresetId: workspaceId }),
			]);
			if (seq !== groupSeq) return;
			inItems = local.items;
			inTotal = local.total;
			sharedItems = shared.items;
			sharedTotal = shared.total;
			teamDirectoryError = local.teamDirectoryError || shared.teamDirectoryError;
			phase = "ready";
		} catch {
			if (seq !== groupSeq) return;
			error = "Couldn't load prompts.";
			phase = "ready";
		}
	}

	async function loadSearch(q: string) {
		const seq = ++searchSeq;
		searchPhase = "loading";
		searchError = null;
		searchMoreState = "idle";
		try {
			const page = await listPromptTemplates(orgId, { q, limit: 20, offset: 0 });
			if (seq !== searchSeq) return;
			searchItems = page.items;
			searchTotal = page.total;
			if (page.teamDirectoryError) teamDirectoryError = true;
			searchPhase = "ready";
		} catch {
			if (seq !== searchSeq) return;
			searchError = "Couldn't load prompts.";
			searchPhase = "ready";
		}
	}

	async function showMore(group: "in" | "shared" | "search") {
		const seq = group === "search" ? searchSeq : groupSeq;
		if (group === "in") inMoreState = "loading";
		else if (group === "shared") sharedMoreState = "loading";
		else searchMoreState = "loading";
		try {
			const page = await listPromptTemplates(orgId, {
				limit: 20,
				offset: group === "in" ? inItems.length : group === "shared" ? sharedItems.length : searchItems.length,
				...(group === "search"
					? { q: searchQuery }
					: group === "in"
						? { presetId: workspaceId }
						: { excludePresetId: workspaceId }),
			});
			if ((group === "search" ? searchSeq : groupSeq) !== seq) return;
			if (group === "in") {
				inItems = [...inItems, ...page.items];
				inTotal = page.total;
				inMoreState = "idle";
			} else if (group === "shared") {
				sharedItems = [...sharedItems, ...page.items];
				sharedTotal = page.total;
				sharedMoreState = "idle";
			} else {
				searchItems = [...searchItems, ...page.items];
				searchTotal = page.total;
				searchMoreState = "idle";
			}
		} catch {
			if ((group === "search" ? searchSeq : groupSeq) !== seq) return;
			if (group === "in") inMoreState = "error";
			else if (group === "shared") sharedMoreState = "error";
			else searchMoreState = "error";
		}
	}

	function selectTab(next: PromptTab) {
		tab = next;
		if (next === "search") queueMicrotask(() => searchInput?.focus());
	}

	function onTabKeydown(event: KeyboardEvent) {
		const order: PromptTab[] = ["search", "in", "shared"];
		const index = order.indexOf(tab);
		if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
		event.preventDefault();
		const delta = event.key === "ArrowRight" ? 1 : -1;
		const next = order[(index + delta + order.length) % order.length];
		tab = next;
		queueMicrotask(() => document.getElementById(`matcher-prompt-tab-${next}`)?.focus());
	}

	function choose(item: PromptTemplateRecord) {
		if (templateId === item.id && text.trim() === item.body.trim()) return;
		if (text.trim() && text.trim() !== item.body.trim()) {
			pending = item;
			return;
		}
		apply(item);
	}

	function apply(item: PromptTemplateRecord) {
		onapply({ id: item.id, name: item.name, body: item.body });
		pending = null;
		clearDraft();
	}

	function clearDraft() {
		try {
			sessionStorage.removeItem(quickComparePromptDraftKey(workspaceId));
		} catch {
			/* storage unavailable */
		}
	}

	function stashDraft() {
		try {
			const draft = text.trim();
			if (draft) sessionStorage.setItem(quickComparePromptDraftKey(workspaceId), text);
			else sessionStorage.removeItem(quickComparePromptDraftKey(workspaceId));
		} catch {
			/* storage unavailable */
		}
	}

	function moreLabel(shown: number, total: number, state: "idle" | "loading" | "error"): string {
		if (state === "loading") return "Loading…";
		if (state === "error") return "Couldn't load more. Try again.";
		return `Show more (${shown} of ${total})`;
	}
</script>

{#snippet promptRow(item: PromptTemplateRecord, linkName: boolean)}
	<button
		type="button"
		class="data-row data-row--3"
		disabled={disabled}
		aria-pressed={templateId === item.id}
		onclick={() => choose(item)}
	>
		<span class={linkName ? "data-row-link" : "data-row-title"} title={item.name}>{item.name}</span>
		<span class="data-row-preview">{promptPreview(item)}</span>
		<span class="data-row-note">{promptSharingWord(item)}</span>
	</button>
{/snippet}

{#snippet moreButton(group: "in" | "shared" | "search", shown: number, total: number, state: "idle" | "loading" | "error")}
	{#if shown < total || state === "error"}
		<div class="card-footer">
			<button
				type="button"
				class="btn btn--secondary min-h-11"
				disabled={state === "loading" || disabled}
				onclick={() => showMore(group)}
			>
				{moreLabel(shown, total, state)}
			</button>
		</div>
	{/if}
{/snippet}

{#snippet promptList(
	items: PromptTemplateRecord[],
	group: "in" | "shared" | "search",
	total: number,
	state: "idle" | "loading" | "error",
	emptyText: string,
	linkNames: boolean,
)}
	{#if items.length === 0}
		<div class="card-body">
			<p class="text-sm text-slate-500">{emptyText}</p>
		</div>
	{:else}
		<div class="max-h-64 overflow-y-auto">
			{#each items as item (item.id)}
				{@render promptRow(item, linkNames || item.presetId === workspaceId)}
			{/each}
		</div>
		{@render moreButton(group, items.length, total, state)}
	{/if}
{/snippet}

{#if canRead}
	<div class="page-stack">
		<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
			<p class="text-sm text-slate-600 dark:text-slate-300">Choose a saved prompt, or write one below.</p>
			{#if canCreate}
				<a class="text-sm font-medium text-primary hover:underline" href={createHref} onclick={stashDraft}>
					Create a new prompt
				</a>
			{/if}
		</div>

		{#if teamDirectoryError}
			<div class="card card-body" role="alert">
				<p class="text-sm text-slate-700 dark:text-slate-200">Couldn't load team prompts.</p>
			</div>
		{/if}
		{#if selectError}
			<div class="card card-body" role="alert">
				<p class="text-sm text-slate-700 dark:text-slate-200">{selectError}</p>
			</div>
		{/if}
		{#if pending}
			<div class="card card-body">
				<p class="text-sm text-slate-900 dark:text-white">
					Replace the prompt you typed with "{pending.name}"?
				</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<button type="button" class="btn btn--secondary min-h-11" onclick={() => (pending = null)}>Cancel</button>
					<button type="button" class="btn btn--primary min-h-11" onclick={() => pending && apply(pending)}>
						Replace
					</button>
				</div>
			</div>
		{/if}

		<section class="card overflow-hidden">
			<div class="tab-list" role="tablist" aria-label="Prompts" onkeydown={onTabKeydown}>
				<button
					type="button"
					class="tab"
					role="tab"
					id="matcher-prompt-tab-search"
					aria-selected={tab === "search"}
					aria-controls="matcher-prompt-panel-search"
					tabindex={tab === "search" ? 0 : -1}
					onclick={() => selectTab("search")}
				>
					Search
				</button>
				<button
					type="button"
					class="tab"
					role="tab"
					id="matcher-prompt-tab-in"
					aria-selected={tab === "in"}
					aria-controls="matcher-prompt-panel-in"
					tabindex={tab === "in" ? 0 : -1}
					onclick={() => selectTab("in")}
				>
					In this workspace
					{#if phase === "ready"}
						<span class="badge badge--neutral">{inTotal}</span>
					{/if}
				</button>
				<button
					type="button"
					class="tab"
					role="tab"
					id="matcher-prompt-tab-shared"
					aria-selected={tab === "shared"}
					aria-controls="matcher-prompt-panel-shared"
					tabindex={tab === "shared" ? 0 : -1}
					onclick={() => selectTab("shared")}
				>
					Shared with you
					{#if phase === "ready"}
						<span class="badge badge--neutral">{sharedTotal}</span>
					{/if}
				</button>
			</div>

			{#if tab === "search"}
				<div id="matcher-prompt-panel-search" role="tabpanel" aria-labelledby="matcher-prompt-tab-search">
					<div class="card-body">
						<label class="form-label" for="matcher-prompt-search">Search prompts</label>
						<input
							id="matcher-prompt-search"
							class="form-input mt-1.5"
							placeholder="Search by name or text"
							bind:value={query}
							bind:this={searchInput}
							disabled={disabled}
							onkeydown={(event) => {
								if (event.key === "Enter") event.preventDefault();
							}}
						/>
						{#if !searchQuery}
							<p class="mt-3 text-sm text-slate-500">Search by name or text.</p>
						{:else if searchPhase === "loading"}
							<p class="mt-3 text-sm text-slate-500">Searching…</p>
						{:else if searchError}
							<p class="mt-3 text-sm text-slate-700 dark:text-slate-200" role="alert">{searchError}</p>
						{:else if searchItems.length === 0}
							<p class="mt-3 text-sm text-slate-700 dark:text-slate-200">No prompts match.</p>
						{/if}
					</div>
					{#if searchQuery && searchPhase === "ready" && !searchError && searchItems.length > 0}
						<div class="max-h-64 overflow-y-auto border-t border-slate-200 dark:border-gray-700">
							{#each searchItems as item (item.id)}
								{@render promptRow(item, item.presetId === workspaceId)}
							{/each}
						</div>
						{@render moreButton("search", searchItems.length, searchTotal, searchMoreState)}
					{/if}
				</div>
			{:else if tab === "in"}
				<div id="matcher-prompt-panel-in" role="tabpanel" aria-labelledby="matcher-prompt-tab-in">
					{#if phase === "loading"}
						<div class="card-body">
							<p class="text-sm text-slate-500">Loading prompts…</p>
						</div>
					{:else if error}
						<div class="card-body flex flex-wrap items-center gap-3" role="alert">
							<p class="text-sm text-slate-700 dark:text-slate-200">{error}</p>
							<button type="button" class="btn btn--secondary min-h-11" onclick={() => loadGroups()}>Retry</button>
						</div>
					{:else}
						{@render promptList(
							inItems,
							"in",
							inTotal,
							inMoreState,
							"Nothing saved in this workspace yet.",
							true,
						)}
					{/if}
				</div>
			{:else}
				<div id="matcher-prompt-panel-shared" role="tabpanel" aria-labelledby="matcher-prompt-tab-shared">
					{#if phase === "loading"}
						<div class="card-body">
							<p class="text-sm text-slate-500">Loading prompts…</p>
						</div>
					{:else if error}
						<div class="card-body flex flex-wrap items-center gap-3" role="alert">
							<p class="text-sm text-slate-700 dark:text-slate-200">{error}</p>
							<button type="button" class="btn btn--secondary min-h-11" onclick={() => loadGroups()}>Retry</button>
						</div>
					{:else}
						{@render promptList(
							sharedItems,
							"shared",
							sharedTotal,
							sharedMoreState,
							"Nothing shared with you yet.",
							false,
						)}
					{/if}
				</div>
			{/if}
		</section>

		{#if templateId && templateName}
			<p class="text-sm text-slate-600 dark:text-slate-300">
				{edited ? `Edited from ${templateName}` : `Using ${templateName}`}
				<button
					type="button"
					class="ml-2 font-medium text-slate-700 underline dark:text-slate-200"
					onclick={onclear}
				>
					Clear
				</button>
			</p>
		{/if}
	</div>
{/if}
