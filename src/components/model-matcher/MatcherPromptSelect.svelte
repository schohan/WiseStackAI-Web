<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { matcherPromptDraftKey, matcherPromptReturnPath } from "../../lib/find/matcher-prompt-return";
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
		onapply: (prompt: { id: string; name: string; body: string }) => void;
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
	let query = $state("");
	let appliedQuery = $state("");
	let phase = $state<"idle" | "loading" | "searching" | "ready">("idle");
	let error = $state<string | null>(null);
	let selectError = $state<string | null>(null);
	let teamDirectoryError = $state(false);
	let inItems = $state<PromptTemplateRecord[]>([]);
	let inTotal = $state(0);
	let sharedItems = $state<PromptTemplateRecord[]>([]);
	let sharedTotal = $state(0);
	let inMoreState = $state<"idle" | "loading" | "error">("idle");
	let sharedMoreState = $state<"idle" | "loading" | "error">("idle");
	let pending = $state<PromptTemplateRecord | null>(null);
	let started = false;
	let loadSeq = 0;
	let hydrated = false;

	const edited = $derived(Boolean(templateId) && text.trim() !== (baseline ?? "").trim());
	const filtering = $derived(appliedQuery.trim().length > 0);
	const empty = $derived(phase === "ready" && !error && inTotal === 0 && sharedTotal === 0);
	const createHref = $derived(
		`${FIND_ROUTES.workspacePromptNew(workspaceId)}?returnTo=${encodeURIComponent(FIND_ROUTES.workspaceModelMatcherNew(workspaceId))}`,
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
		appliedQuery;
		void reload();
	});

	$effect(() => {
		if (hydrated || typeof window === "undefined") return;
		hydrated = true;
		const params = new URLSearchParams(window.location.search);
		const promptId = params.get("promptId");
		if (promptId) {
			void getPromptTemplate(orgId, promptId)
				.then((item) => {
					onapply({ id: item.id, name: item.name, body: item.body });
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
		if (!matcherPromptReturnPath(workspaceId, window.location.pathname)) return;
		try {
			const draft = sessionStorage.getItem(matcherPromptDraftKey(workspaceId));
			if (draft && !text.trim()) ondraft(draft);
		} catch {
			/* storage unavailable */
		}
	});

	async function reload() {
		const seq = ++loadSeq;
		phase = started ? "searching" : "loading";
		error = null;
		inMoreState = "idle";
		sharedMoreState = "idle";
		try {
			const q = appliedQuery.trim();
			const base = { q: q || undefined, limit: 20, offset: 0 };
			const [local, shared] = await Promise.all([
				listPromptTemplates(orgId, { ...base, presetId: workspaceId }),
				listPromptTemplates(orgId, { ...base, excludePresetId: workspaceId }),
			]);
			if (seq !== loadSeq) return;
			inItems = local.items;
			inTotal = local.total;
			sharedItems = shared.items;
			sharedTotal = shared.total;
			teamDirectoryError = local.teamDirectoryError || shared.teamDirectoryError;
			started = true;
			phase = "ready";
		} catch {
			if (seq !== loadSeq) return;
			error = "Couldn't load prompts.";
			phase = "ready";
			started = true;
		}
	}

	async function showMore(group: "in" | "shared") {
		const seq = loadSeq;
		if (group === "in") inMoreState = "loading";
		else sharedMoreState = "loading";
		try {
			const q = appliedQuery.trim();
			const page = await listPromptTemplates(orgId, {
				q: q || undefined,
				limit: 20,
				offset: group === "in" ? inItems.length : sharedItems.length,
				...(group === "in" ? { presetId: workspaceId } : { excludePresetId: workspaceId }),
			});
			if (seq !== loadSeq) return;
			if (group === "in") {
				inItems = [...inItems, ...page.items];
				inTotal = page.total;
				inMoreState = "idle";
			} else {
				sharedItems = [...sharedItems, ...page.items];
				sharedTotal = page.total;
				sharedMoreState = "idle";
			}
		} catch {
			if (seq !== loadSeq) return;
			if (group === "in") inMoreState = "error";
			else sharedMoreState = "error";
		}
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
			sessionStorage.removeItem(matcherPromptDraftKey(workspaceId));
		} catch {
			/* storage unavailable */
		}
	}

	function stashDraft() {
		try {
			const draft = text.trim();
			if (draft) sessionStorage.setItem(matcherPromptDraftKey(workspaceId), text);
			else sessionStorage.removeItem(matcherPromptDraftKey(workspaceId));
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

{#snippet promptRow(item: PromptTemplateRecord)}
	<li>
		<button
			type="button"
			class="flex min-h-11 w-full flex-col items-start justify-center gap-0.5 border-b border-slate-100 py-2 text-left hover:bg-slate-50 disabled:opacity-60 dark:border-gray-800 dark:hover:bg-gray-800/60 lg:flex-row lg:items-center lg:gap-4 {templateId ===
			item.id
				? 'bg-brand-50 dark:bg-brand-950/40'
				: ''}"
			disabled={disabled}
			aria-pressed={templateId === item.id}
			onclick={() => choose(item)}
		>
			<span class="truncate text-sm font-medium text-slate-900 dark:text-white" title={item.name}>
				{item.name}
			</span>
			<span class="truncate text-xs text-slate-500 lg:min-w-0 lg:flex-1">{promptPreview(item)}</span>
			<span class="shrink-0 text-xs text-slate-500">{promptSharingWord(item)}</span>
		</button>
	</li>
{/snippet}

{#snippet moreButton(group: "in" | "shared", shown: number, total: number, state: "idle" | "loading" | "error")}
	{#if shown < total || state === "error"}
		<button
			type="button"
			class="btn btn--ghost mt-1 min-h-11 px-0"
			disabled={state === "loading" || disabled}
			onclick={() => showMore(group)}
		>
			{moreLabel(shown, total, state)}
		</button>
	{/if}
{/snippet}

{#if canRead}
	<div class="mb-3">
		<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
			<p class="text-sm text-slate-600 dark:text-slate-300">Choose a saved prompt, or write one below.</p>
			{#if canCreate}
				<a class="min-h-11 text-sm font-medium text-primary hover:underline" href={createHref} onclick={stashDraft}>
					Create a new prompt
				</a>
			{/if}
		</div>

		{#if phase === "loading" || phase === "idle"}
			<p class="mt-2 text-sm text-slate-500">Loading prompts…</p>
		{:else if error}
			<p class="mt-2 text-sm text-slate-700 dark:text-slate-200" role="alert">
				{error}
				<button type="button" class="btn btn--ghost min-h-11" onclick={() => reload()}>Retry</button>
			</p>
		{:else}
			{#if phase === "searching"}
				<p class="mt-2 text-sm text-slate-500">Searching…</p>
			{/if}
			{#if !empty || filtering}
				<div class="mt-2 max-w-xl">
					<label class="form-label" for="matcher-prompt-search">Search prompts</label>
					<input
						id="matcher-prompt-search"
						class="form-input"
						placeholder="Search by name or text"
						bind:value={query}
						disabled={disabled}
						onkeydown={(event) => {
							if (event.key === "Enter") event.preventDefault();
						}}
					/>
				</div>
			{/if}
			{#if teamDirectoryError}
				<p class="mt-2 text-sm text-slate-700 dark:text-slate-200" role="alert">Couldn't load team prompts.</p>
			{/if}
			{#if selectError}
				<p class="mt-2 text-sm text-slate-700 dark:text-slate-200" role="alert">{selectError}</p>
			{/if}
			{#if pending}
				<div class="mt-3">
					<p class="text-sm text-slate-900 dark:text-white">
						Replace the prompt you typed with "{pending.name}"?
					</p>
					<div class="mt-2 flex gap-2">
						<button type="button" class="btn btn--secondary min-h-11" onclick={() => (pending = null)}>Cancel</button>
						<button type="button" class="btn btn--primary min-h-11" onclick={() => pending && apply(pending)}>
							Replace
						</button>
					</div>
				</div>
			{/if}
			{#if empty && !filtering}
				<p class="mt-2 text-sm text-slate-500">You don't have any prompts yet.</p>
			{:else if filtering && empty}
				<p class="mt-3 text-sm text-slate-700 dark:text-slate-200">No prompts match.</p>
			{:else}
				<div class="mt-3 max-h-80 overflow-y-auto">
					<section>
						<h3 class="text-sm font-medium text-slate-700 dark:text-slate-200">In this workspace</h3>
						{#if inItems.length === 0}
							<p class="mt-2 text-sm text-slate-500">Nothing saved in this workspace yet.</p>
						{:else}
							<ul class="mt-1">
								{#each inItems as item (item.id)}
									{@render promptRow(item)}
								{/each}
							</ul>
							{@render moreButton("in", inItems.length, inTotal, inMoreState)}
						{/if}
					</section>
					<section class="mt-4">
						<h3 class="text-sm font-medium text-slate-700 dark:text-slate-200">Shared with you</h3>
						{#if sharedItems.length === 0}
							<p class="mt-2 text-sm text-slate-500">Nothing shared with you yet.</p>
						{:else}
							<ul class="mt-1">
								{#each sharedItems as item (item.id)}
									{@render promptRow(item)}
								{/each}
							</ul>
							{@render moreButton("shared", sharedItems.length, sharedTotal, sharedMoreState)}
						{/if}
					</section>
				</div>
			{/if}
		{/if}

		{#if templateId && templateName}
			<p class="mt-2 text-xs text-slate-500">
				{edited ? `Edited from ${templateName}` : `From ${templateName}`}
				<button
					type="button"
					class="ml-2 min-h-11 text-xs font-medium text-slate-600 underline dark:text-slate-300"
					onclick={onclear}
				>
					Clear
				</button>
			</p>
		{/if}
	</div>
{/if}
