<script lang="ts">
	import FindModelsWorkspaceLayout from "../find/FindModelsWorkspaceLayout.svelte";
	import WorkspaceTabPanel from "../find/WorkspaceTabPanel.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { matcherPromptDraftKey, matcherPromptReturnPath } from "../../lib/find/matcher-prompt-return";
	import { fetchWorkspace } from "../../lib/find/workspace-api";
	import {
		createPromptTemplate,
		deletePromptTemplate,
		duplicatePromptTemplate,
		getPromptTemplate,
		PromptApiError,
		promptSharingWord,
		updatePromptTemplate,
		type PromptTemplateRecord,
		type PromptVisibility,
	} from "../../lib/prompt-template-api";

	interface TeamOption {
		id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		workspaceId: string;
		activeTeamId?: string;
		activeTeamName?: string;
		teams?: TeamOption[];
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
		workspaceId,
		activeTeamId,
		activeTeamName,
		teams = [],
		canRead = false,
		canCreate = false,
		mode,
		promptId,
	}: Props = $props();

	const bodyMax = 8000;
	const listHref = FIND_ROUTES.workspacePrompts(workspaceId);
	let returnPath = $state<string | null>(null);
	const leaveHref = $derived(returnPath ?? listHref);

	let workspaceName = $state<string | undefined>(undefined);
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
	let visibility = $state<PromptVisibility>("private");
	let teamId = $state("");
	let loadedTeamName = $state<string | null>(null);
	let canEdit = $state(mode === "new");
	let adminPrivateNote = $state(false);
	let loadedName = $state("");
	let initialVisibility = $state<PromptVisibility>("private");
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
	const teamOptions = $derived.by(() => {
		const options = [...teams];
		if (teamId && loadedTeamName && !options.some((team) => team.id === teamId)) {
			options.unshift({ id: teamId, name: loadedTeamName });
		}
		return options;
	});
	const selectedTeamName = $derived(
		teamOptions.find((team) => team.id === teamId)?.name ?? activeTeamName ?? "",
	);
	const teamOptionLabel = $derived(
		selectedTeamName
			? `Team — visible to everyone on ${selectedTeamName}`
			: "Team — visible to everyone on this team",
	);
	const breadcrumbLabel = $derived(mode === "edit" ? loadedName || "Prompt" : undefined);
	const dirty = $derived(!leaving && !readOnly && !loading && snapshot() !== savedSnapshot);

	function snapshot(): string {
		return JSON.stringify({
			name,
			body,
			description,
			visibility,
			teamId: visibility === "team" ? teamId : "",
		});
	}

	let formReady = false;

	$effect(() => {
		if (mode !== "new" || formReady) return;
		formReady = true;
		teamId = teams.find((team) => team.id === activeTeamId)?.id ?? teams[0]?.id ?? "";
		if (typeof window !== "undefined") {
			returnPath = matcherPromptReturnPath(workspaceId, new URLSearchParams(window.location.search).get("returnTo"));
			if (returnPath) {
				try {
					const draft = sessionStorage.getItem(matcherPromptDraftKey(workspaceId));
					if (draft) body = draft;
				} catch {
					/* storage unavailable */
				}
			}
		}
		savedSnapshot = snapshot();
		void fetchWorkspace(orgId, workspaceId)
			.then((result) => {
				workspaceName = result.workspace.name;
			})
			.catch(() => undefined);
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
				const [prompt, workspace] = await Promise.all([
					getPromptTemplate(orgId, promptId),
					fetchWorkspace(orgId, workspaceId).catch(() => null),
				]);
				if (cancelled) return;
				applyPrompt(prompt);
				if (workspace?.workspace?.name) workspaceName = workspace.workspace.name;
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
		visibility = prompt.visibility;
		initialVisibility = prompt.visibility;
		teamId = prompt.teamId ?? teams.find((team) => team.id === activeTeamId)?.id ?? teams[0]?.id ?? "";
		loadedTeamName = prompt.teamName;
		canEdit = prompt.canEdit;
		adminPrivateNote = prompt.adminPrivateNote;
		savedSnapshot = JSON.stringify({
			name: prompt.name,
			body: prompt.body,
			description: prompt.description ?? "",
			visibility: prompt.visibility,
			teamId: prompt.visibility === "team" ? (prompt.teamId ?? "") : "",
		});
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
				sessionStorage.removeItem(matcherPromptDraftKey(workspaceId));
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
		const input = {
			name,
			body,
			description,
			visibility,
			teamId: visibility === "team" ? teamId : null,
			presetId: mode === "new" ? workspaceId : undefined,
		};
		try {
			const saved =
				mode === "new" || !promptId
					? await createPromptTemplate(orgId, input)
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
		if (mode === "edit" && initialVisibility !== "private" && visibility === "private") {
			confirm = {
				message: `Only you will be able to use "${name.trim()}" after this. People who already ran it keep their copy of the text.`,
				confirmLabel: "Save",
				cancelLabel: "Cancel",
				onConfirm: () => {
					confirm = null;
					void persist();
				},
			};
			return;
		}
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
			const copy = await duplicatePromptTemplate(orgId, promptId, workspaceId);
			leaving = true;
			const params = new URLSearchParams({ duplicatedFrom: loadedName || name });
			window.location.href = `${FIND_ROUTES.workspacePrompt(workspaceId, copy.id)}?${params.toString()}`;
		} catch {
			duplicating = false;
			duplicateError = "Couldn't duplicate this prompt.";
		}
	}

	function readOnlyLine(): string {
		const scope = visibility === "org" ? "your organization" : "your team";
		if (!canCreate) return `Shared with ${scope}. You can read this prompt.`;
		return `Shared with ${scope}. You can read this. Duplicate it to make your own copy.`;
	}
</script>

<FindModelsWorkspaceLayout
	{orgId}
	{workspaceId}
	{activeTeamId}
	{activeTeamName}
	{workspaceName}
	breadcrumbLabel={breadcrumbLabel}
	hidePageHeader
>
	<WorkspaceTabPanel>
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
					<p class="mb-4 text-sm text-slate-500">Saving returns you to the new match.</p>
				{/if}
				{#if readOnly}
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">{name}</h2>
					<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">{readOnlyLine()}</p>
					<p class="mt-3 text-xs text-slate-500">
						{promptSharingWord({ visibility, teamName: loadedTeamName })}
					</p>
					<label class="form-label mt-4" for="prompt-body">Prompt</label>
					<textarea id="prompt-body" class="form-input" rows="8" readonly value={body}></textarea>
					{#if description.trim()}
						<p class="form-label mt-4">When to use this</p>
						<p class="text-sm text-slate-700 dark:text-slate-200">{description}</p>
					{/if}
					<div class="mt-6 flex flex-wrap gap-2">
						{#if canCreate}
							<button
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
					{#if adminPrivateNote}
						<p class="mb-4 text-sm text-slate-600 dark:text-slate-300">
							Private to its creator. You can edit this because you manage the organization.
						</p>
					{/if}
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
						<div class="form-group mt-4">
							<label class="form-label" for="prompt-sharing">Sharing</label>
							<select id="prompt-sharing" class="form-input" bind:value={visibility} disabled={saving}>
								<option value="private">Private — only you</option>
								<option value="team" disabled={teamOptions.length === 0}>{teamOptionLabel}</option>
								<option value="org">Organization — visible org-wide</option>
							</select>
							{#if teamOptions.length === 0}
								<p class="text-xs text-slate-500">Select a team to share with a team.</p>
							{/if}
						</div>
						{#if visibility === "team"}
							<div class="form-group mt-4">
								<label class="form-label" for="prompt-team">Team</label>
								<select id="prompt-team" class="form-input" bind:value={teamId} disabled={saving}>
									{#each teamOptions as team (team.id)}
										<option value={team.id}>{team.name}</option>
									{/each}
								</select>
							</div>
						{/if}
						<div class="mt-6 flex flex-wrap gap-2">
							<button type="submit" class="btn btn--primary min-h-11" disabled={!canSave}>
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
					{#if mode === "edit"}
						<div class="mt-8">
							<button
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
	</WorkspaceTabPanel>
</FindModelsWorkspaceLayout>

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
