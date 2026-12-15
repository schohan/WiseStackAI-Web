<script lang="ts">
	/**
	 * Threaded discussion on a model decision: post, reply, resolve or reopen threads, edit or
	 * delete your own comments (earlier versions stay visible), and @mention members to notify them.
	 * `compact` starts collapsed behind a count, for use inside the approval panel.
	 */
	interface Comment {
		id: string;
		parentId: string | null;
		authorId: string;
		authorName: string;
		body: string;
		mentions: Array<{ id: string; name: string }>;
		edited: boolean;
		edits: Array<{ body: string; editedAt: string }>;
		resolved: boolean;
		resolvedByName: string | null;
		deleted: boolean;
		createdAt: string;
	}
	interface Member {
		id: string;
		name: string;
	}

	let { orgId, benchmarkId, compact = false }: { orgId: string; benchmarkId: string; compact?: boolean } = $props();
	const uid = $props.id();

	let comments = $state<Comment[]>([]);
	let unresolved = $state(0);
	let canWrite = $state(false);
	let currentUserId = $state("");
	let mentionable = $state<Member[]>([]);
	let loaded = $state(false);
	let expanded = $state(false);
	let showResolved = $state(false);
	let error = $state<string | null>(null);
	let busy = $state(false);

	let draft = $state("");
	let replyTo = $state<string | null>(null);
	let replyDraft = $state("");
	let editing = $state<string | null>(null);
	let editDraft = $state("");

	const base = $derived(`/api/orgs/${orgId}/decisions/${benchmarkId}/comments`);
	const threads = $derived(comments.filter((c) => !c.parentId));
	const visibleThreads = $derived(showResolved ? threads : threads.filter((t) => !t.resolved));
	const resolvedCount = $derived(threads.filter((t) => t.resolved).length);
	const open = $derived(!compact || expanded);

	function repliesOf(id: string) {
		return comments.filter((c) => c.parentId === id);
	}

	/** Members whose "@Name" appears in the text. */
	function mentionsIn(text: string): string[] {
		return mentionable.filter((m) => text.includes(`@${m.name}`)).map((m) => m.id);
	}

	/** The partial "@na" being typed at the end of the text, if any. */
	function mentionQuery(text: string): string | null {
		const match = /(?:^|\s)@([^\s@]{0,30})$/.exec(text);
		return match ? match[1].toLowerCase() : null;
	}

	function suggestions(text: string): Member[] {
		const q = mentionQuery(text);
		if (q === null) return [];
		return mentionable.filter((m) => m.id !== currentUserId && m.name.toLowerCase().includes(q)).slice(0, 5);
	}

	function insertMention(text: string, member: Member): string {
		return text.replace(/@([^\s@]{0,30})$/, `@${member.name} `);
	}

	async function load() {
		try {
			const res = await fetch(base);
			if (!res.ok) throw new Error("Could not load comments");
			const data = await res.json();
			comments = data.comments;
			unresolved = data.unresolved;
			canWrite = data.canWrite;
			currentUserId = data.currentUserId;
			mentionable = data.mentionable;
			error = null;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load comments";
		} finally {
			loaded = true;
		}
	}

	async function call(url: string, method: string, body?: Record<string, unknown>) {
		busy = true;
		error = null;
		try {
			const res = await fetch(url, {
				method,
				headers: body ? { "Content-Type": "application/json" } : undefined,
				body: body ? JSON.stringify(body) : undefined,
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "That didn't work. Try again.");
			await load();
			return true;
		} catch (err) {
			error = err instanceof Error ? err.message : "That didn't work. Try again.";
			return false;
		} finally {
			busy = false;
		}
	}

	async function post() {
		if (!draft.trim()) return;
		if (await call(base, "POST", { body: draft, mentions: mentionsIn(draft) })) draft = "";
	}

	async function reply(parentId: string) {
		if (!replyDraft.trim()) return;
		if (await call(base, "POST", { body: replyDraft, parentId, mentions: mentionsIn(replyDraft) })) {
			replyDraft = "";
			replyTo = null;
		}
	}

	async function saveEdit(id: string) {
		if (await call(`${base}/${id}`, "PATCH", { body: editDraft, mentions: mentionsIn(editDraft) })) editing = null;
	}

	function remove(id: string) {
		if (!confirm("Delete this comment? Replies stay, and the comment shows as deleted.")) return;
		void call(`${base}/${id}`, "DELETE");
	}

	function formatTime(iso: string) {
		return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
	}

	$effect(() => {
		void base;
		void load();
	});
</script>

{#snippet composer(value: string, set: (v: string) => void, label: string, submit: () => void, submitLabel: string, cancel?: () => void)}
	{@const options = suggestions(value)}
	<div class="relative mt-2">
		<label class="sr-only" for="{uid}-{label}">{label}</label>
		<textarea
			id="{uid}-{label}"
			class="form-input w-full text-sm"
			rows="2"
			placeholder="{label} — type @ to mention someone"
			{value}
			oninput={(e) => set((e.currentTarget as HTMLTextAreaElement).value)}
			disabled={busy}
		></textarea>
		{#if options.length > 0}
			<ul class="absolute z-10 mt-1 w-60 rounded-md border border-slate-200 bg-white text-sm shadow dark:border-gray-700 dark:bg-gray-900" aria-label="Mention suggestions">
				{#each options as member (member.id)}
					<li>
						<button type="button" class="block w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-gray-800" onclick={() => set(insertMention(value, member))}>
							{member.name}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="mt-1 flex gap-2">
			<button type="button" class="btn btn--secondary text-sm" disabled={busy || !value.trim()} onclick={submit}>{submitLabel}</button>
			{#if cancel}
				<button type="button" class="btn btn--ghost text-sm" disabled={busy} onclick={cancel}>Cancel</button>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet commentBody(comment: Comment)}
	<div class="flex flex-wrap items-baseline gap-x-2 text-xs text-slate-500 dark:text-slate-400">
		<span class="font-medium text-slate-800 dark:text-slate-100">{comment.authorName}</span>
		<time datetime={comment.createdAt}>{formatTime(comment.createdAt)}</time>
		{#if comment.edited && !comment.deleted}
			<details class="inline">
				<summary class="cursor-pointer">edited</summary>
				<ol class="mt-1 space-y-1 border-l border-slate-200 pl-2 dark:border-gray-700">
					{#each comment.edits as edit, i (i)}
						<li><span class="text-slate-400">{formatTime(edit.editedAt)}:</span> <span class="whitespace-pre-wrap">{edit.body}</span></li>
					{/each}
				</ol>
			</details>
		{/if}
	</div>
	{#if comment.deleted}
		<p class="mt-0.5 text-sm italic text-slate-500">Comment deleted.</p>
	{:else if editing === comment.id}
		{@render composer(editDraft, (v) => (editDraft = v), "Edit comment", () => void saveEdit(comment.id), "Save", () => (editing = null))}
	{:else}
		<p class="mt-0.5 whitespace-pre-wrap wrap-anywhere text-sm text-slate-800 dark:text-slate-100">{comment.body}</p>
		{#if canWrite && comment.authorId === currentUserId}
			<div class="mt-0.5 flex gap-3 text-xs">
				<button type="button" class="link" onclick={() => { editing = comment.id; editDraft = comment.body; }}>Edit</button>
				<button type="button" class="link" onclick={() => remove(comment.id)}>Delete</button>
			</div>
		{/if}
	{/if}
{/snippet}

<div class={compact ? "mt-4 border-t border-slate-200 pt-3 dark:border-gray-700" : ""}>
	{#if compact}
		<button type="button" class="flex items-center gap-2 text-sm font-medium" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
			<span>Discussion</span>
			{#if loaded}
				<span class="badge {unresolved > 0 ? 'badge--warning' : 'badge--neutral'} text-xs">
					{unresolved} unresolved
				</span>
			{/if}
			<span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
		</button>
	{:else}
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Discussion</h2>
			{#if loaded}<span class="badge {unresolved > 0 ? 'badge--warning' : 'badge--neutral'} text-xs">{unresolved} unresolved</span>{/if}
		</div>
	{/if}

	{#if open}
		{#if !loaded}
			<p class="mt-2 text-sm text-slate-500" role="status">Loading comments…</p>
		{:else}
			{#if threads.length === 0}
				<p class="mt-2 text-sm text-slate-500">No comments yet.</p>
			{/if}
			<ul class="mt-2 space-y-3">
				{#each visibleThreads as thread (thread.id)}
					<li class="rounded-lg border p-3 {thread.resolved ? 'border-slate-200 bg-slate-50 dark:border-gray-800 dark:bg-gray-900/40' : 'border-slate-200 dark:border-gray-700'}">
						{@render commentBody(thread)}
						{#if thread.resolved}
							<p class="mt-1 text-xs text-emerald-700 dark:text-emerald-400">Resolved{thread.resolvedByName ? ` by ${thread.resolvedByName}` : ""}</p>
						{/if}
						{#if repliesOf(thread.id).length > 0}
							<ul class="mt-2 space-y-2 border-l-2 border-slate-200 pl-3 dark:border-gray-700">
								{#each repliesOf(thread.id) as replyItem (replyItem.id)}
									<li>{@render commentBody(replyItem)}</li>
								{/each}
							</ul>
						{/if}
						{#if canWrite}
							{#if replyTo === thread.id}
								{@render composer(replyDraft, (v) => (replyDraft = v), "Reply", () => void reply(thread.id), "Reply", () => (replyTo = null))}
							{:else}
								<div class="mt-2 flex gap-3 text-xs">
									<button type="button" class="link" onclick={() => { replyTo = thread.id; replyDraft = ""; }}>Reply</button>
									{#if !thread.deleted}
										<button type="button" class="link" disabled={busy} onclick={() => void call(`${base}/${thread.id}`, "PATCH", { resolved: !thread.resolved })}>
											{thread.resolved ? "Reopen" : "Resolve"}
										</button>
									{/if}
								</div>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
			{#if resolvedCount > 0}
				<button type="button" class="link mt-2 text-xs" onclick={() => (showResolved = !showResolved)}>
					{showResolved ? "Hide" : "Show"} {resolvedCount} resolved {resolvedCount === 1 ? "thread" : "threads"}
				</button>
			{/if}
			{#if canWrite}
				{@render composer(draft, (v) => (draft = v), "Add a comment", () => void post(), "Comment")}
			{/if}
		{/if}
		{#if error}
			<p role="alert" class="mt-2 text-sm text-danger">{error}</p>
		{/if}
	{/if}
</div>
