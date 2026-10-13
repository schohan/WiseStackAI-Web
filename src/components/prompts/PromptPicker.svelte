<script lang="ts">
	import {
		createPromptTemplate,
		listPromptTemplates,
		PromptApiError,
		promptPreview,
		promptSharingWord,
		type PromptTemplateRecord,
		type PromptVisibility,
	} from "../../lib/prompt-template-api";

	interface TeamOption {
		id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		presetId?: string | null;
		disabled?: boolean;
		text: string;
		teams?: TeamOption[];
		activeTeamId?: string;
		templateId?: string | null;
		templateName?: string | null;
		baseline?: string | null;
		onapply: (prompt: { id: string; name: string; body: string }) => void;
		onclear: () => void;
	}

	let {
		orgId,
		presetId = null,
		disabled = false,
		text,
		teams = [],
		activeTeamId,
		templateId = null,
		templateName = null,
		baseline = null,
		onapply,
		onclear,
	}: Props = $props();

	let canRead = $state(false);
	let canCreate = $state(false);
	let open = $state(false);
	let mode = $state<"list" | "create" | "save">("list");
	let query = $state("");
	let items = $state<PromptTemplateRecord[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let activeIndex = $state(0);
	let pending = $state<PromptTemplateRecord | null>(null);
	let opener = $state<HTMLButtonElement | null>(null);
	let dialogEl = $state<HTMLDivElement | null>(null);
	let searchEl = $state<HTMLInputElement | null>(null);
	let name = $state("");
	let body = $state("");
	let description = $state("");
	let visibility = $state<PromptVisibility>("private");
	let teamId = $state("");
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let nameError = $state<string | null>(null);

	const edited = $derived(
		Boolean(templateId) && text.trim() !== (baseline ?? "").trim(),
	);
	const teamOptions = $derived(teams);
	const selectedTeamName = $derived(teamOptions.find((team) => team.id === teamId)?.name ?? "");
	const teamOptionLabel = $derived(
		selectedTeamName
			? `Team — visible to everyone on ${selectedTeamName}`
			: "Team — visible to everyone on this team",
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
		if (!open || mode !== "list") return;
		const next = query;
		const handle = setTimeout(() => {
			void load(next);
		}, 200);
		return () => clearTimeout(handle);
	});

	$effect(() => {
		if (!open || typeof window === "undefined") return;
		const handle = window.setTimeout(() => {
			if (mode === "list") searchEl?.focus();
			else dialogEl?.querySelector<HTMLElement>("input, textarea, button")?.focus();
		}, 0);
		return () => window.clearTimeout(handle);
	});

	async function load(q: string) {
		loading = true;
		error = null;
		try {
			const collected: PromptTemplateRecord[] = [];
			let offset = 0;
			let total = 0;
			do {
				const page = await listPromptTemplates(orgId, {
					q: q.trim() || undefined,
					limit: 50,
					offset,
				});
				collected.push(...page.items);
				total = page.total;
				offset += page.items.length;
				if (page.items.length === 0) break;
			} while (collected.length < total && offset < 500);
			items = collected;
			activeIndex = 0;
		} catch {
			error = "Couldn't load prompts.";
		} finally {
			loading = false;
		}
	}

	function openPicker() {
		mode = "list";
		query = "";
		pending = null;
		loading = true;
		error = null;
		saveError = null;
		open = true;
	}

	function openSave() {
		mode = "save";
		name = firstLine(text).slice(0, 60);
		body = text;
		description = "";
		visibility = "private";
		teamId = teamOptions.find((team) => team.id === activeTeamId)?.id ?? teamOptions[0]?.id ?? "";
		saveError = null;
		nameError = null;
		open = true;
	}

	function openCreate() {
		mode = "create";
		name = firstLine(text).slice(0, 60);
		body = text;
		description = "";
		visibility = "private";
		teamId = teamOptions.find((team) => team.id === activeTeamId)?.id ?? teamOptions[0]?.id ?? "";
		saveError = null;
		nameError = null;
	}

	function close() {
		open = false;
		pending = null;
		opener?.focus();
	}

	function firstLine(value: string): string {
		const line = value.split(/\r?\n/).find((entry) => entry.trim()) ?? "";
		return line.trim();
	}

	function choose(item: PromptTemplateRecord) {
		if (text.trim()) {
			pending = item;
			return;
		}
		apply(item);
	}

	function apply(item: { id: string; name: string; body: string }) {
		onapply(item);
		pending = null;
		close();
	}

	async function saveNew() {
		if (!name.trim() || !body.trim() || body.length > 8000) return;
		saving = true;
		saveError = null;
		nameError = null;
		try {
			const created = await createPromptTemplate(orgId, {
				name,
				body,
				description,
				visibility,
				teamId: visibility === "team" ? teamId : null,
				presetId,
			});
			apply(created);
		} catch (err) {
			if (err instanceof PromptApiError && err.code === "NAME_CONFLICT") nameError = err.message;
			else saveError = err instanceof Error ? err.message : "Couldn't save this prompt.";
		} finally {
			saving = false;
		}
	}

	function onDialogKey(event: KeyboardEvent) {
		if (event.key === "Escape") {
			event.preventDefault();
			if (pending) {
				pending = null;
				return;
			}
			if (mode === "create") {
				mode = "list";
				return;
			}
			close();
			return;
		}
		if (mode === "list" && !pending) {
			if (event.key === "ArrowDown") {
				event.preventDefault();
				activeIndex = Math.min(items.length - 1, activeIndex + 1);
			} else if (event.key === "ArrowUp") {
				event.preventDefault();
				activeIndex = Math.max(0, activeIndex - 1);
			} else if (event.key === "Enter" && items[activeIndex] && event.target === searchEl) {
				event.preventDefault();
				choose(items[activeIndex]);
			}
		}
		if (event.key !== "Tab" || !dialogEl) return;
		const focusable = [...dialogEl.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]")].filter(
			(el) => !el.hasAttribute("disabled"),
		);
		if (focusable.length === 0) return;
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first?.focus();
		}
	}
</script>

{#if canRead}
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
		<button
			type="button"
			class="btn btn--ghost min-h-11 px-0 shadow-none"
			bind:this={opener}
			disabled={disabled}
			onclick={openPicker}
		>
			Use a saved prompt
		</button>
		{#if canCreate && text.trim()}
			<button
				type="button"
				class="btn btn--ghost min-h-11 px-0 shadow-none"
				disabled={disabled}
				onclick={openSave}
			>
				Save prompt
			</button>
		{/if}
	</div>
	{#if templateId && templateName}
		<p class="text-xs text-slate-500">
			{edited ? `Edited from ${templateName}` : `From ${templateName}`}
			<button type="button" class="ml-2 min-h-11 text-xs font-medium text-slate-600 underline dark:text-slate-300" onclick={onclear}>
				Clear
			</button>
		</p>
	{/if}
{/if}

{#if open}
	<div class="fixed inset-0 z-50 flex lg:items-center lg:justify-center">
		<button type="button" class="absolute inset-0 bg-black/50" aria-label="Close" onclick={close}></button>
		<div
			bind:this={dialogEl}
			class="relative z-10 flex h-full w-full flex-col bg-white dark:bg-gray-900 lg:h-auto lg:max-h-[80vh] lg:max-w-lg lg:rounded-lg lg:border lg:border-slate-200 lg:shadow-xl dark:lg:border-gray-700"
			role="dialog"
			aria-modal="true"
			aria-labelledby="saved-prompt-title"
			tabindex="-1"
			onkeydown={onDialogKey}
		>
			<div class="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-gray-700">
				<h2 id="saved-prompt-title" class="text-sm font-semibold text-slate-900 dark:text-white">
					{mode === "list" ? "Use a saved prompt" : mode === "create" ? "New prompt" : "Save prompt"}
				</h2>
				<button type="button" class="btn btn--ghost min-h-11" onclick={close}>Close</button>
			</div>
			<div class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
				{#if mode === "list" && !pending}
					<label class="form-label" for="saved-prompt-search">Search prompts</label>
					<input
						id="saved-prompt-search"
						class="form-input"
						placeholder="Search by name or text"
						bind:value={query}
						bind:this={searchEl}
					/>
					{#if loading}
						<p class="mt-4 text-sm text-slate-500">Loading prompts…</p>
					{:else if error}
						<p class="mt-4 text-sm text-slate-700 dark:text-slate-200" role="alert">{error}</p>
						<button type="button" class="btn btn--ghost mt-2 min-h-11" onclick={() => load(query)}>Retry</button>
					{:else if items.length === 0}
						<p class="mt-4 text-sm text-slate-700 dark:text-slate-200">No saved prompts yet.</p>
						{#if canCreate}
							<button type="button" class="btn btn--primary mt-3 min-h-11" onclick={openCreate}>New prompt</button>
						{/if}
					{:else}
						<ul class="mt-3">
							{#each items as item, index (item.id)}
								<li>
									<button
										type="button"
										class="flex min-h-11 w-full flex-col items-start justify-center py-2 text-left {index === activeIndex
											? 'bg-brand-50 dark:bg-brand-950/40'
											: ''}"
										onclick={() => choose(item)}
									>
										<span class="text-sm font-medium text-slate-900 dark:text-white">{item.name}</span>
										<span class="text-xs text-slate-500">
											{promptSharingWord(item)} · {promptPreview(item)}
										</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				{:else if pending}
					<p class="text-sm text-slate-900 dark:text-white">
						Replace the prompt you typed with "{pending.name}"?
					</p>
					<div class="mt-4 flex justify-end gap-2">
						<button type="button" class="btn btn--secondary min-h-11" onclick={() => (pending = null)}>Cancel</button>
						<button type="button" class="btn btn--primary min-h-11" onclick={() => pending && apply(pending)}>
							Replace
						</button>
					</div>
				{:else}
					<form
						onsubmit={(event) => {
							event.preventDefault();
							void saveNew();
						}}
					>
						<div class="form-group">
							<label class="form-label" for="save-prompt-name">Name</label>
							<input id="save-prompt-name" class="form-input" maxlength="80" bind:value={name} required />
							{#if nameError}
								<p class="text-xs text-danger" role="alert">{nameError}</p>
							{/if}
						</div>
						<div class="form-group mt-3">
							<label class="form-label" for="save-prompt-body">Prompt</label>
							<textarea id="save-prompt-body" class="form-input" rows="6" bind:value={body}></textarea>
						</div>
						<div class="form-group mt-3">
							<label class="form-label" for="save-prompt-description">When to use this (optional)</label>
							<input id="save-prompt-description" class="form-input" maxlength="280" bind:value={description} />
						</div>
						<div class="form-group mt-3">
							<label class="form-label" for="save-prompt-sharing">Sharing</label>
							<select id="save-prompt-sharing" class="form-input" bind:value={visibility}>
								<option value="private">Private — only you</option>
								<option value="team" disabled={teamOptions.length === 0}>{teamOptionLabel}</option>
								<option value="org">Organization — visible org-wide</option>
							</select>
							{#if teamOptions.length === 0}
								<p class="text-xs text-slate-500">Select a team to share with a team.</p>
							{/if}
						</div>
						{#if visibility === "team"}
							<div class="form-group mt-3">
								<label class="form-label" for="save-prompt-team">Team</label>
								<select id="save-prompt-team" class="form-input" bind:value={teamId}>
									{#each teamOptions as team (team.id)}
										<option value={team.id}>{team.name}</option>
									{/each}
								</select>
							</div>
						{/if}
						{#if saveError}
							<p class="mt-3 text-sm text-danger" role="alert">{saveError}</p>
						{/if}
						<div class="mt-4 flex justify-end gap-2">
							<button
								type="button"
								class="btn btn--ghost min-h-11"
								onclick={() => (mode === "create" ? (mode = "list") : close())}
							>
								Cancel
							</button>
							<button type="submit" class="btn btn--primary min-h-11" disabled={saving || !name.trim() || !body.trim()}>
								{saving ? "Saving…" : "Save"}
							</button>
						</div>
					</form>
				{/if}
			</div>
		</div>
	</div>
{/if}
