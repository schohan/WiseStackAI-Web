<script lang="ts">
	/** A "Use a saved prompt" button, and the list it opens. */
	import { FIND_ROUTES } from "../../lib/find";
	import { quickComparePromptDraftKey, quickComparePromptReturnPath } from "../../lib/find/quick-compare-prompt-return";
	import {
		getPromptTemplate,
		listPromptTemplates,
		promptPreview,
		promptTimeAgo,
		type PromptTemplateRecord,
	} from "../../lib/prompt-template-api";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";

	interface Props {
		orgId: string;
		projectId: string;
		/** Id of the prompt text field, which gets focus after a choice. */
		fieldId: string;
		disabled?: boolean;
		text: string;
		templateId?: string | null;
		onapply: (prompt: { id: string; name: string; body: string; version: number }) => void;
		ondraft: (body: string) => void;
		/** The prompt named in the URL couldn't be loaded; the message is shown here. */
		onproblem?: () => void;
	}

	let { orgId, projectId, fieldId, disabled = false, text, templateId = null, onapply, ondraft, onproblem }: Props = $props();

	const PAGE_SIZE = 20;
	const panelId = $props.id();

	let canRead = $state(false);
	let canCreate = $state(false);
	let open = $state(false);
	let query = $state("");
	let items = $state<PromptTemplateRecord[]>([]);
	let total = $state(0);
	let phase = $state<"idle" | "loading" | "ready" | "error">("idle");
	let moreState = $state<"idle" | "loading" | "error">("idle");
	let selectError = $state<string | null>(null);
	let pending = $state<PromptTemplateRecord | null>(null);
	let confirmOpen = $state(false);
	/** The search the shown rows answer. */
	let loadedQuery = "";
	let seq = 0;
	let hydrated = false;

	const createHref = $derived(
		FIND_ROUTES.promptNew(projectId, { returnTo: FIND_ROUTES.projectQuickCompareNew(projectId) }),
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

	// Load when the list opens, and again a moment after the search changes.
	$effect(() => {
		if (!open) return;
		const q = query.trim();
		const handle = setTimeout(() => void load(q), q ? 200 : 0);
		return () => clearTimeout(handle);
	});

	$effect(() => {
		if (hydrated || typeof window === "undefined") return;
		hydrated = true;
		const promptId = new URLSearchParams(window.location.search).get("promptId");
		if (promptId) {
			void getPromptTemplate(orgId, promptId)
				.then((item) => {
					apply(item);
					const url = new URL(window.location.href);
					url.searchParams.delete("promptId");
					window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
				})
				.catch(() => {
					selectError = "That prompt is no longer available.";
					onproblem?.();
				});
			return;
		}
		if (!quickComparePromptReturnPath(projectId, window.location.pathname)) return;
		try {
			const draft = sessionStorage.getItem(quickComparePromptDraftKey(projectId));
			if (draft && !text.trim()) ondraft(draft);
		} catch {
			/* storage unavailable */
		}
	});

	async function load(q: string) {
		const current = ++seq;
		phase = "loading";
		moreState = "idle";
		try {
			const page = await listPromptTemplates(orgId, { projectId, limit: PAGE_SIZE, offset: 0, ...(q ? { q } : {}) });
			if (current !== seq) return;
			items = page.items;
			total = page.total;
			loadedQuery = q;
			phase = "ready";
		} catch {
			if (current === seq) phase = "error";
		}
	}

	async function showMore() {
		const current = seq;
		moreState = "loading";
		try {
			const page = await listPromptTemplates(orgId, {
				projectId,
				limit: PAGE_SIZE,
				offset: items.length,
				...(loadedQuery ? { q: loadedQuery } : {}),
			});
			if (current !== seq) return;
			items = [...items, ...page.items];
			total = page.total;
			moreState = "idle";
		} catch {
			if (current === seq) moreState = "error";
		}
	}

	function choose(item: PromptTemplateRecord) {
		if (text.trim() && text.trim() !== item.body.trim()) {
			pending = item;
			confirmOpen = true;
			return;
		}
		choosePrompt(item);
	}

	function choosePrompt(item: PromptTemplateRecord) {
		confirmOpen = false;
		pending = null;
		open = false;
		apply(item);
		queueMicrotask(() => document.getElementById(fieldId)?.focus());
	}

	function apply(item: PromptTemplateRecord) {
		selectError = null;
		onapply({ id: item.id, name: item.name, body: item.body, version: item.version });
		try {
			sessionStorage.removeItem(quickComparePromptDraftKey(projectId));
		} catch {
			/* storage unavailable */
		}
	}

	function stashDraft() {
		try {
			if (text.trim()) sessionStorage.setItem(quickComparePromptDraftKey(projectId), text);
			else sessionStorage.removeItem(quickComparePromptDraftKey(projectId));
		} catch {
			/* storage unavailable */
		}
	}
</script>

<!-- The height is kept for the button, which shows once access is known. -->
<div class="flex min-h-9 flex-wrap items-center justify-between gap-2">
	<p class="form-label">Saved prompt</p>
	{#if canRead}
		<button
			type="button"
			class="btn btn--secondary btn--sm"
			aria-expanded={open}
			aria-controls={panelId}
			{disabled}
			onclick={() => (open = !open)}
		>
			{open ? "Hide saved prompts" : "Use a saved prompt"}
		</button>
	{/if}
</div>

{#if selectError}
	<p class="mt-2 text-sm text-danger" role="alert">{selectError}</p>
{/if}

<div id={panelId} hidden={!open}>
	{#if open}
		<section class="mt-2 overflow-hidden rounded-card border border-line" aria-label="Saved prompts">
			<div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface-muted p-3">
				<div class="min-w-48 flex-1">
					<input
						type="search"
						class="form-input"
						aria-label="Search saved prompts"
						placeholder="Search by name or text"
						bind:value={query}
						{disabled}
						onkeydown={(event) => {
							if (event.key === "Enter") event.preventDefault();
						}}
					/>
				</div>
				{#if canCreate}
					<a class="link text-sm" href={createHref} onclick={stashDraft}>Create a new prompt</a>
				{/if}
			</div>
			{#if phase === "error"}
				<div class="flex flex-wrap items-center gap-3 p-4" role="alert">
					<p class="text-sm text-ink-muted">Couldn't load prompts.</p>
					<button type="button" class="btn btn--secondary btn--sm" onclick={() => load(query.trim())}>Retry</button>
				</div>
			{:else if phase !== "ready" && items.length === 0}
				<p class="p-4 text-sm text-ink-subtle">Loading prompts…</p>
			{:else if items.length === 0}
				<p class="p-4 text-sm text-ink-subtle">{loadedQuery ? "No prompts match." : "Nothing saved in this project yet."}</p>
			{:else}
				<div class="max-h-64 overflow-y-auto">
					{#each items as item (item.id)}
						<button
							type="button"
							class="data-row data-row--3"
							{disabled}
							aria-pressed={templateId === item.id}
							onclick={() => choose(item)}
						>
							<span class="data-row-link" title={item.name}>{item.name}</span>
							<span class="data-row-preview">{promptPreview(item)}</span>
							<span class="data-row-note">{promptTimeAgo(item.updatedAt)}</span>
						</button>
					{/each}
				</div>
				{#if items.length < total}
					<div class="border-t border-line p-3">
						<button type="button" class="btn btn--secondary btn--sm" disabled={moreState === "loading" || disabled} onclick={showMore}>
							{moreState === "loading"
								? "Loading…"
								: moreState === "error"
									? "Couldn't load more. Try again."
									: `Show more (${items.length} of ${total})`}
						</button>
					</div>
				{/if}
			{/if}
		</section>
	{/if}
</div>

<ConfirmDialog
	bind:open={confirmOpen}
	title="Replace the prompt?"
	confirmLabel="Replace"
	onconfirm={() => pending && choosePrompt(pending)}
>
	The text you have now will be replaced with “{pending?.name}”.
</ConfirmDialog>
