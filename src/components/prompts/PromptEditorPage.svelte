<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import PromptPinPanel from "./PromptPinPanel.svelte";
	import { quickComparePromptDraftKey, quickComparePromptReturnPath } from "../../lib/find/quick-compare-prompt-return";
	import {
		createPromptTemplate,
		deletePromptTemplate,
		duplicatePromptTemplate,
		getPromptTemplate,
		PromptApiError,
		updatePromptTemplate,
		type PromptTemplateRecord,
	} from "../../lib/prompt-template-api";

	interface Props {
		orgId: string;
		/** Project the prompt belongs to. */
		projectId: string;
		canRead?: boolean;
		canCreate?: boolean;
		mode: "new" | "edit";
		promptId?: string;
	}

	interface ConfirmState {
		message: string;
		confirmLabel: string;
		cancelLabel: string;
		onConfirm: () => void;
	}

	let {
		orgId,
		projectId,
		canRead = false,
		canCreate = false,
		mode,
		promptId,
	}: Props = $props();

	const bodyMax = 8000;
	const listHref = $derived(FIND_ROUTES.projectPrompt(projectId));
	let returnPath = $state<string | null>(null);
	const leaveHref = $derived(returnPath ?? listHref);

	let loading = $state(mode === "edit");
	let loadError = $state<string | null>(null);
	let missing = $state(false);
	let saving = $state(false);
	let deleting = $state(false);
	let duplicating = $state(false);
	let saveError = $state<string | null>(null);
	let nameError = $state<string | null>(null);
	let deleteError = $state<string | null>(null);
	let duplicateError = $state<string | null>(null);
	let name = $state("");
	let body = $state("");
	let description = $state("");
	let canEdit = $state(mode === "new");
	let loadedName = $state("");
	let savedSnapshot = $state("");
	let leaving = $state(false);
	let confirm = $state<ConfirmState | null>(null);
	let nameInput = $state<HTMLInputElement | null>(null);
	let duplicatedFrom = $state<string | null>(null);

	const readOnly = $derived(mode === "edit" && !canEdit);
	const overLimit = $derived(body.length > bodyMax);
	const canSave = $derived(
		name.trim().length > 0 && body.trim().length > 0 && !overLimit && !saving && !readOnly,
	);
	const dirty = $derived(!leaving && !readOnly && !loading && snapshot() !== savedSnapshot);

	function snapshot(): string {
		return JSON.stringify({ name, body, description });
	}

	let formReady = false;

	$effect(() => {
		if (mode !== "new" || formReady) return;
		formReady = true;
		if (typeof window !== "undefined") {
			returnPath = quickComparePromptReturnPath(
				projectId,
				new URLSearchParams(window.location.search).get("returnTo"),
			);
			if (returnPath) {
				try {
					const draft = sessionStorage.getItem(quickComparePromptDraftKey(projectId));
					if (draft) body = draft;
				} catch {
					/* storage unavailable */
				}
			}
		}
		savedSnapshot = snapshot();
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		duplicatedFrom = new URLSearchParams(window.location.search).get("duplicatedFrom");
	});

	$effect(() => {
		if (!duplicatedFrom || !nameInput || loading) return;
		nameInput.focus();
	});

	$effect(() => {
		if (mode !== "edit" || !promptId || !canRead) return;
		let cancelled = false;
		loading = true;
		loadError = null;
		missing = false;
		void (async () => {
			try {
				const prompt = await getPromptTemplate(orgId, promptId);
				if (cancelled) return;
				applyPrompt(prompt);
				loading = false;
			} catch (err) {
				if (cancelled) return;
				loading = false;
				if (err instanceof PromptApiError && err.status === 404) missing = true;
				else loadError = "Couldn't load this prompt.";
			}
		})();
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (readOnly) return;
		const onClick = (event: MouseEvent) => {
			if (!dirty || confirm) return;
			const target = event.target;
			if (!(target instanceof Element)) return;
			const anchor = target.closest("a[href]");
			if (!(anchor instanceof HTMLAnchorElement)) return;
			const href = anchor.getAttribute("href");
			if (!href || href.startsWith("#") || anchor.target === "_blank") return;
			event.preventDefault();
			event.stopPropagation();
			requestLeave(anchor.href);
		};
		const onBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!dirty) return;
			event.preventDefault();
			event.returnValue = "";
		};
		document.addEventListener("click", onClick, true);
		window.addEventListener("beforeunload", onBeforeUnload);
		return () => {
			document.removeEventListener("click", onClick, true);
			window.removeEventListener("beforeunload", onBeforeUnload);
		};
	});

	function applyPrompt(prompt: PromptTemplateRecord) {
		name = prompt.name;
		loadedName = prompt.name;
		body = prompt.body;
		description = prompt.description ?? "";
		canEdit = prompt.canEdit;
		savedSnapshot = JSON.stringify({ name: prompt.name, body: prompt.body, description: prompt.description ?? "" });
	}

	function requestLeave(href: string) {
		if (!dirty) {
			window.location.href = href;
			return;
		}
		confirm = {
			message: "Discard unsaved changes to this prompt?",
			confirmLabel: "Discard",
			cancelLabel: "Keep editing",
			onConfirm: () => {
				leaving = true;
				window.location.href = href;
			},
		};
	}

	function goToList(focusId?: string) {
		leaving = true;
		if (focusId && returnPath && mode === "new") {
			try {
				sessionStorage.removeItem(quickComparePromptDraftKey(projectId));
			} catch {
				/* storage unavailable */
			}
			window.location.href = `${returnPath}?promptId=${encodeURIComponent(focusId)}`;
			return;
		}
		const href = focusId ? `${listHref}?focus=${encodeURIComponent(focusId)}` : listHref;
		window.location.href = href;
	}

	async function persist() {
		if (!canSave) return;
		saving = true;
		saveError = null;
		nameError = null;
		const input = { name, body, description };
		try {
			const saved =
				mode === "new" || !promptId
					? await createPromptTemplate(orgId, projectId, input)
					: await updatePromptTemplate(orgId, promptId, input);
			goToList(saved.id);
		} catch (err) {
			saving = false;
			if (err instanceof PromptApiError && err.code === "NAME_CONFLICT") {
				nameError = err.message;
			} else {
				saveError = err instanceof Error ? err.message : "Couldn't save this prompt.";
			}
		}
	}

	function save() {
		if (!canSave) return;
		void persist();
	}

	function askDelete() {
		confirm = {
			message: `Delete "${name.trim()}"? Runs that already used it keep their text.`,
			confirmLabel: "Delete",
			cancelLabel: "Cancel",
			onConfirm: () => {
				confirm = null;
				void remove();
			},
		};
	}

	async function remove() {
		if (!promptId) return;
		deleting = true;
		deleteError = null;
		try {
			await deletePromptTemplate(orgId, promptId);
			goToList();
		} catch (err) {
			deleting = false;
			deleteError = err instanceof Error ? err.message : "Couldn't delete this prompt.";
		}
	}

	async function duplicate() {
		if (!promptId || !canCreate) return;
		duplicating = true;
		duplicateError = null;
		try {
			const copy = await duplicatePromptTemplate(orgId, promptId);
			leaving = true;
			const params = new URLSearchParams({ duplicatedFrom: loadedName || name });
			window.location.href = `${FIND_ROUTES.prompt(projectId, copy.id)}?${params.toString()}`;
		} catch {
			duplicating = false;
			duplicateError = "Couldn't duplicate this prompt.";
		}
	}

	function readOnlyLine(): string {
		if (!canCreate) return "Shared with this project. You can read this prompt.";
		return "Shared with this project. You can read this. Duplicate it to make your own copy.";
	}
</script>

<div class="max-w-3xl">
	<p class="mb-4 text-sm">
		<a class="font-medium text-brand-700 hover:text-brand-600 dark:text-brand-300" href={listHref}>Project prompts</a>
	</p>
	{#if !canRead}
			<p class="text-sm text-slate-700 dark:text-slate-200">You don't have access to prompts.</p>
		{:else if mode === "new" && !canCreate}
			<p class="text-sm text-slate-700 dark:text-slate-200">You can view prompts, not create them.</p>
		{:else if loading}
			<p class="text-sm text-slate-500">Loading prompt…</p>
		{:else if missing}
			<p class="text-sm text-slate-700 dark:text-slate-200">This prompt is no longer available.</p>
			<a class="btn btn--ghost mt-3 min-h-11" href={listHref}>Back</a>
		{:else if loadError}
			<p class="text-sm text-slate-700 dark:text-slate-200" role="alert">{loadError}</p>
			<button type="button" class="btn btn--ghost mt-3 min-h-11" onclick={() => window.location.reload()}>
				Retry
			</button>
		{:else}
			<div class="max-w-3xl">
				{#if duplicatedFrom}
					<p class="mb-4 text-sm text-slate-600 dark:text-slate-300">Duplicated from {duplicatedFrom}.</p>
				{/if}
				{#if mode === "new" && returnPath}
					<p class="mb-4 text-sm text-slate-500">Saving returns you to the new Quick Compare.</p>
				{/if}
				{#if readOnly}
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">{name}</h2>
					<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">{readOnlyLine()}</p>
					<label class="form-label mt-4" for="prompt-body">Prompt</label>
					<textarea id="prompt-body" class="form-input" rows="8" readonly value={body}></textarea>
					{#if description.trim()}
						<p class="form-label mt-4">When to use this</p>
						<p class="text-sm text-slate-700 dark:text-slate-200">{description}</p>
					{/if}
					<div class="mt-6 flex flex-wrap gap-2">
						{#if canCreate}
							<button aria-busy={duplicating}
								type="button"
								class="btn btn--primary min-h-11"
								disabled={duplicating}
								onclick={duplicate}
							>
								{duplicating ? "Duplicating…" : "Duplicate"}
							</button>
						{/if}
						<a class="btn btn--ghost min-h-11" href={listHref}>Back</a>
					</div>
					{#if duplicateError}
						<p class="mt-3 text-sm text-danger" role="alert">{duplicateError}</p>
					{/if}
				{:else}
					<form
						onsubmit={(event) => {
							event.preventDefault();
							save();
						}}
					>
						<div class="form-group">
							<label class="form-label" for="prompt-name">Name</label>
							<input
								id="prompt-name"
								class="form-input"
								placeholder="e.g. Support refund policy"
								maxlength="80"
								bind:value={name}
								bind:this={nameInput}
								disabled={saving}
								required
							/>
							{#if nameError}
								<p class="text-xs text-danger" role="alert">{nameError}</p>
							{/if}
						</div>
						<div class="form-group mt-4">
							<label class="form-label" for="prompt-body">Prompt</label>
							<textarea
								id="prompt-body"
								class="form-input"
								rows="8"
								placeholder="The text you want to run."
								bind:value={body}
								disabled={saving}
							></textarea>
							<p class="text-xs {overLimit ? 'text-danger' : 'text-slate-500'}">{body.length} / 8,000</p>
							{#if overLimit}
								<p class="text-xs text-danger">8,000 character limit.</p>
							{/if}
						</div>
						<div class="form-group mt-4">
							<label class="form-label" for="prompt-description">When to use this (optional)</label>
							<input
								id="prompt-description"
								class="form-input"
								placeholder="Short note for teammates. Not sent to the model."
								maxlength="280"
								bind:value={description}
								disabled={saving}
							/>
						</div>
						<p class="mt-4 text-xs text-slate-500">Everyone who can open this project can use it.</p>
						<div class="mt-6 flex flex-wrap gap-2">
							<button aria-busy={saving} type="submit" class="btn btn--primary min-h-11" disabled={!canSave}>
								{saving ? "Saving…" : "Save"}
							</button>
							<button type="button" class="btn btn--ghost min-h-11" onclick={() => requestLeave(leaveHref)}>
								Cancel
							</button>
						</div>
						{#if saveError}
							<p class="mt-3 text-sm text-danger" role="alert">{saveError}</p>
						{/if}
					</form>
					{#if mode === "edit" && promptId}
						<PromptPinPanel {orgId} {promptId} {projectId} />
					{/if}
					{#if mode === "edit"}
						<div class="mt-8">
							<button aria-busy={deleting}
								type="button"
								class="btn btn--ghost min-h-11 px-0 text-danger"
								disabled={deleting || saving}
								onclick={askDelete}
							>
								{deleting ? "Deleting…" : "Delete prompt"}
							</button>
							{#if deleteError}
								<p class="mt-2 text-sm text-danger" role="alert">{deleteError}</p>
							{/if}
						</div>
					{/if}
				{/if}
			</div>
		{/if}
</div>

{#if confirm}
	<div
		class="modal"
		role="dialog"
		aria-modal="true"
		aria-labelledby="prompt-confirm-title"
		tabindex="-1"
		onclick={() => (confirm = null)}
		onkeydown={(event) => {
			if (event.key === "Escape") confirm = null;
		}}
	>
		<div class="modal-panel max-w-md p-6" role="document" onclick={(event) => event.stopPropagation()}>
			<p id="prompt-confirm-title" class="text-sm text-slate-900 dark:text-white">{confirm.message}</p>
			<div class="mt-4 flex justify-end gap-2">
				<button type="button" class="btn btn--secondary min-h-11" onclick={() => (confirm = null)}>
					{confirm.cancelLabel}
				</button>
				<button type="button" class="btn btn--primary min-h-11" onclick={confirm.onConfirm}>
					{confirm.confirmLabel}
				</button>
			</div>
		</div>
	</div>
{/if}
