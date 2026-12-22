<script lang="ts">
	/** Write, read or change one of a project's prompts, with its versions. */
	import { onMount } from "svelte";
	import FindModelsProjectLayout from "../find/FindModelsProjectLayout.svelte";
	import ProjectTabs from "../find/ProjectTabs.svelte";
	import ProjectTabPanel from "../find/ProjectTabPanel.svelte";
	import OutputDiff from "../drift/OutputDiff.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import PromptSlotHelp from "./PromptSlotHelp.svelte";
	import PromptVersions from "./PromptVersions.svelte";
	import { FIND_ROUTES, type Project } from "../../lib/find";
	import { fetchProject, pinProjectPrompt } from "../../lib/find/project-api";
	import { quickComparePromptDraftKey, quickComparePromptReturnPath } from "../../lib/find/quick-compare-prompt-return";
	import {
		createPromptTemplate,
		deletePromptTemplate,
		duplicatePromptTemplate,
		fetchPromptUsage,
		getPromptTemplate,
		PromptApiError,
		updatePromptTemplate,
		type PromptTemplateRecord,
		type PromptUsageRecord,
	} from "../../lib/prompt-template-api";
	import type { ProjectTabCounts } from "../../lib/find/project-tab-views";

	interface Props {
		orgId: string;
		/** Project the prompt belongs to. */
		projectId: string;
		initialCounts: ProjectTabCounts;
		activeTeamId?: string;
		activeTeamName?: string;
		showQuickCompare: boolean;
		showBenchmarks: boolean;
		canRead?: boolean;
		canCreate?: boolean;
		/** May set the project's default prompt. */
		canPin?: boolean;
		mode: "new" | "edit";
		promptId?: string;
	}

	interface Asking {
		title: string;
		text: string;
		label: string;
		tone: "default" | "danger";
		run: () => void;
	}

	let {
		orgId,
		projectId,
		initialCounts,
		activeTeamId,
		activeTeamName,
		showQuickCompare,
		showBenchmarks,
		canRead = false,
		canCreate = false,
		canPin = false,
		mode,
		promptId,
	}: Props = $props();

	const bodyMax = 8000;
	const listHref = $derived(FIND_ROUTES.projectPrompts(projectId));
	let returnPath = $state<string | null>(null);

	let project = $state<Project | null>(null);
	/** The prompt as last loaded or saved. */
	let prompt = $state<PromptTemplateRecord | null>(null);
	/** Version the edit started from; saving is refused when someone saved a newer one. */
	let baseVersion = $state(1);
	let loading = $state(mode === "edit");
	let loadError = $state<string | null>(null);
	let missing = $state(false);

	let name = $state("");
	let body = $state("");
	let description = $state("");
	let savedSnapshot = $state("");
	let leaving = $state(false);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let nameError = $state<string | null>(null);
	/** Someone else's version, saved while this one was being edited. */
	let theirs = $state<PromptTemplateRecord | null>(null);
	let showTheirs = $state(false);

	let busy = $state(false);
	let actionError = $state<string | null>(null);
	let usage = $state<PromptUsageRecord | null>(null);
	let asking = $state<Asking | null>(null);
	let askOpen = $state(false);

	let nameInput = $state<HTMLInputElement | null>(null);
	let bodyInput = $state<HTMLTextAreaElement | null>(null);
	let duplicatedFrom = $state<string | null>(null);
	let initialVersion = $state<number | null>(null);

	const readOnly = $derived(mode === "edit" && prompt?.canEdit !== true);
	const overLimit = $derived(body.length > bodyMax);
	const snapshot = $derived(JSON.stringify([name.trim(), body.trim(), description.trim()]));
	const changed = $derived(!readOnly && !loading && snapshot !== savedSnapshot);
	const dirty = $derived(changed && !leaving);
	const newText = $derived(mode === "edit" && prompt !== null && body.trim() !== prompt.body.trim());
	const canSave = $derived(changed && name.trim() !== "" && body.trim() !== "" && !overLimit && !saving && !theirs);
	const title = $derived(mode === "new" ? "New prompt" : (prompt?.name ?? "Prompt"));
	const defaultVersion = $derived(promptId && project?.pinnedPrompt?.templateId === promptId ? project.pinnedPrompt.version : null);
	const blocked = $derived(usage !== null && usage.defaults.length + usage.benchmarks.length > 0);

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		duplicatedFrom = params.get("duplicatedFrom");
		initialVersion = Number(params.get("version")) || null;
		if (mode === "new") {
			returnPath = quickComparePromptReturnPath(projectId, params.get("returnTo"));
			savedSnapshot = JSON.stringify(["", "", ""]);
			try {
				const draft = returnPath && sessionStorage.getItem(quickComparePromptDraftKey(projectId));
				if (draft) body = draft;
			} catch {
				/* storage unavailable */
			}
		} else if (canRead) {
			void load();
		}
		void fetchProject(orgId, projectId)
			.then((result) => (project = result.project))
			.catch(() => {
				/* The prompt works without the project's name and default. */
			});
	});

	async function load() {
		if (!promptId) return;
		loading = true;
		loadError = null;
		missing = false;
		try {
			const loaded = await getPromptTemplate(orgId, promptId);
			if (loaded.projectId !== projectId) missing = true;
			else applyPrompt(loaded);
		} catch (err) {
			if (err instanceof PromptApiError && err.status === 404) missing = true;
			else loadError = "Couldn't load this prompt.";
		} finally {
			loading = false;
		}
		if (duplicatedFrom) queueMicrotask(() => nameInput?.focus());
	}

	function applyPrompt(next: PromptTemplateRecord) {
		prompt = next;
		baseVersion = next.version;
		name = next.name;
		body = next.body;
		description = next.description ?? "";
		savedSnapshot = JSON.stringify([next.name.trim(), next.body.trim(), (next.description ?? "").trim()]);
		theirs = null;
		showTheirs = false;
	}

	function ask(next: Asking) {
		asking = next;
		askOpen = true;
	}

	function leave(href: string) {
		leaving = true;
		window.location.href = href;
	}

	function requestLeave(href: string) {
		if (!dirty) return leave(href);
		ask({
			title: "Discard your changes?",
			text: "Your changes to this prompt aren't saved.",
			label: "Discard",
			tone: "danger",
			run: () => leave(href),
		});
	}

	/** Links ask with the app's own dialog; closing or reloading the tab gets the browser's. */
	function guardLinks(event: MouseEvent) {
		if (!dirty || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
		const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
		if (!anchor || anchor.target === "_blank" || anchor.getAttribute("href")?.startsWith("#")) return;
		event.preventDefault();
		event.stopPropagation();
		requestLeave(anchor.href);
	}

	function backAfterSave(saved: PromptTemplateRecord) {
		if (returnPath && mode === "new") {
			try {
				sessionStorage.removeItem(quickComparePromptDraftKey(projectId));
			} catch {
				/* storage unavailable */
			}
			return leave(`${returnPath}?promptId=${encodeURIComponent(saved.id)}`);
		}
		const params = new URLSearchParams({ focus: saved.id });
		if (mode === "new") params.set("saved", "new");
		else params.set("saved", newText ? `v${saved.version}` : "details");
		leave(`${listHref}?${params.toString()}`);
	}

	async function save() {
		if (!canSave) return;
		saving = true;
		saveError = null;
		nameError = null;
		try {
			const saved =
				mode === "new" || !promptId
					? await createPromptTemplate(orgId, projectId, { name, body, description })
					: await updatePromptTemplate(orgId, promptId, { name, description, ...(newText ? { body, baseVersion } : {}) });
			backAfterSave(saved);
		} catch (err) {
			saving = false;
			if (err instanceof PromptApiError && err.code === "NAME_CONFLICT") nameError = err.message;
			else if (err instanceof PromptApiError && err.code === "VERSION_CONFLICT") await loadTheirs(err.message);
			else saveError = err instanceof Error ? err.message : "Couldn't save this prompt.";
		}
	}

	async function loadTheirs(message: string) {
		try {
			theirs = await getPromptTemplate(orgId, promptId!);
		} catch {
			saveError = `${message} Your text is still here. Try saving again.`;
		}
	}

	/** Keep this text: it becomes the version after theirs. */
	function keepMine() {
		if (!theirs) return;
		prompt = theirs;
		baseVersion = theirs.version;
		theirs = null;
		showTheirs = false;
		void save();
	}

	function reuse(version: number, text: string) {
		const apply = () => {
			body = text;
			askOpen = false;
			bodyInput?.scrollIntoView({ block: "center" });
			bodyInput?.focus({ preventScroll: true });
		};
		if (!newText) return apply();
		ask({
			title: `Replace your text with v${version}?`,
			text: "The text you typed isn't saved and will be lost.",
			label: "Replace",
			tone: "danger",
			run: apply,
		});
	}

	async function makeDefault() {
		if (!promptId || !prompt || busy) return;
		busy = true;
		actionError = null;
		try {
			const pinnedPrompt = await pinProjectPrompt(orgId, projectId, { templateId: promptId, version: prompt.version });
			if (project) project = { ...project, pinnedPrompt };
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not set the default prompt";
		} finally {
			busy = false;
		}
	}

	async function askDelete() {
		if (!promptId || busy) return;
		busy = true;
		actionError = null;
		usage = null;
		try {
			usage = await fetchPromptUsage(orgId, promptId);
			if (blocked) return;
			ask({
				title: `Delete "${prompt?.name ?? name}"?`,
				text: "All its versions are deleted. Runs that already used it keep their text.",
				label: "Delete",
				tone: "danger",
				run: () => void remove(),
			});
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Couldn't check what uses this prompt.";
		} finally {
			busy = false;
		}
	}

	async function remove() {
		if (!promptId) return;
		busy = true;
		try {
			await deletePromptTemplate(orgId, promptId);
			leave(listHref);
		} catch (err) {
			askOpen = false;
			busy = false;
			actionError = err instanceof Error ? err.message : "Couldn't delete this prompt.";
		}
	}

	async function duplicate() {
		if (!promptId || !canCreate || busy) return;
		busy = true;
		actionError = null;
		try {
			const copy = await duplicatePromptTemplate(orgId, promptId);
			const params = new URLSearchParams({ duplicatedFrom: prompt?.name ?? name });
			leave(`${FIND_ROUTES.prompt(projectId, copy.id)}?${params.toString()}`);
		} catch {
			busy = false;
			actionError = "Couldn't duplicate this prompt.";
		}
	}
</script>

<svelte:window onbeforeunload={(event) => { if (dirty) event.preventDefault(); }} />
<svelte:document onclickcapture={guardLinks} />

<FindModelsProjectLayout
	{orgId}
	{projectId}
	{activeTeamId}
	{activeTeamName}
	projectName={project?.name}
	breadcrumbTrail={[{ label: "Prompts", href: listHref }, { label: title }]}
	mobileBackLink={{ label: "Prompts", href: listHref }}
>
	<ProjectTabs {projectId} {initialCounts} current="prompts" {showQuickCompare} {showBenchmarks} />
	<ProjectTabPanel>
		<div class="max-w-3xl">
			{#if !canRead}
				<p class="panel panel--muted text-sm text-ink-muted">You don't have access to prompts. Ask an org admin to turn this on for you.</p>
			{:else if mode === "new" && !canCreate}
				<p class="panel panel--muted text-sm text-ink-muted">You can view prompts, not create them. <a class="link" href={listHref}>Back to prompts</a></p>
			{:else if loading}
				<p class="text-sm text-ink-subtle" role="status">Loading prompt…</p>
			{:else if missing}
				<p class="panel panel--muted text-sm text-ink-muted">This prompt isn't in this project. <a class="link" href={listHref}>Back to prompts</a></p>
			{:else if loadError}
				<p class="notice notice--danger text-sm" role="alert">
					{loadError} <button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
				</p>
			{:else}
				<div class="space-y-8">
					<div class="space-y-4">
						<div>
							<h1 class="page-title wrap-anywhere">{title}</h1>
							<div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
								{#if prompt}
									<span>v{prompt.version}{prompt.createdByName ? ` · by ${prompt.createdByName}` : ""}</span>
									{#if defaultVersion !== null}
										<span class="badge badge--success">Project default{defaultVersion === prompt.version ? "" : `: v${defaultVersion}`}</span>
									{/if}
									{#if canPin && project && defaultVersion !== prompt.version}
										<button type="button" class="link" disabled={busy} onclick={makeDefault}>Make v{prompt.version} the project's default</button>
									{/if}
								{:else}
									<span>Everyone who can open this project can use it.</span>
								{/if}
							</div>
							{#if duplicatedFrom}<p class="mt-1 text-sm text-ink-muted">Duplicated from {duplicatedFrom}.</p>{/if}
							{#if mode === "new" && returnPath}<p class="mt-1 text-sm text-ink-muted">Saving returns you to your new comparison.</p>{/if}
						</div>

						{#if readOnly}
							<p class="text-sm text-ink-muted">
								Only {prompt?.createdByName ?? "its author"} or an organization admin can edit this prompt.{canCreate ? " Duplicate it to make your own." : ""}
							</p>
							{#if description.trim()}<p class="text-sm text-ink">{description}</p>{/if}
							<pre class="panel panel--muted max-h-[32rem] overflow-auto whitespace-pre-wrap wrap-anywhere font-sans text-sm text-ink">{body}</pre>
							{#if canCreate}
								<button type="button" class="btn btn--primary" aria-busy={busy} disabled={busy} onclick={duplicate}>Duplicate</button>
							{/if}
						{:else}
							<form class="space-y-4" onsubmit={(event) => { event.preventDefault(); void save(); }}>
								<div>
									<label class="form-label mb-1 block" for="prompt-name">Name</label>
									<input
										id="prompt-name"
										class="form-input"
										placeholder="e.g. Support refund policy"
										maxlength="80"
										bind:value={name}
										bind:this={nameInput}
										disabled={saving}
										aria-invalid={nameError ? "true" : undefined}
										aria-describedby={nameError ? "prompt-name-error" : undefined}
										required
									/>
									{#if nameError}<p id="prompt-name-error" class="text-error" role="alert">{nameError}</p>{/if}
								</div>
								<div>
									<label class="form-label mb-1 block" for="prompt-body">Prompt</label>
									<textarea
										id="prompt-body"
										class="form-input"
										rows="12"
										placeholder="The text to send to the model."
										bind:value={body}
										bind:this={bodyInput}
										disabled={saving}
										aria-describedby="prompt-body-help"
									></textarea>
									<div id="prompt-body-help" class="mt-1 flex items-start justify-between gap-4">
										<PromptSlotHelp {body} />
										<p class="shrink-0 text-xs {overLimit ? 'text-danger' : 'text-ink-subtle'}">{body.length.toLocaleString()} / 8,000</p>
									</div>
								</div>
								<div>
									<label class="form-label mb-1 block" for="prompt-description">When to use this (optional)</label>
									<input
										id="prompt-description"
										class="form-input"
										placeholder="Short note for teammates. Not sent to the model."
										maxlength="280"
										bind:value={description}
										disabled={saving}
									/>
								</div>

								{#if theirs}
									<div class="notice notice--warning space-y-3 text-sm" role="alert">
										<p><span class="font-semibold">Someone saved v{theirs.version} while you were editing.</span> Your text is still here and not saved.</p>
										{#if showTheirs}<OutputDiff baseline={theirs.body} latest={body} baselineLabel="v{theirs.version}" latestLabel="Your text" />{/if}
										<div class="flex flex-wrap gap-2">
											<button type="button" class="btn btn--secondary btn--sm" onclick={() => (showTheirs = !showTheirs)}>{showTheirs ? "Hide the difference" : "Show the difference"}</button>
											<button type="button" class="btn btn--secondary btn--sm" onclick={keepMine}>Save mine as v{theirs.version + 1}</button>
											<button type="button" class="btn btn--secondary btn--sm" onclick={() => theirs && applyPrompt(theirs)}>Use v{theirs.version} and drop mine</button>
										</div>
									</div>
								{/if}
								{#if saveError}<p class="notice notice--danger text-sm" role="alert">{saveError}</p>{/if}

								<div class="flex flex-wrap items-center gap-3">
									<button type="submit" class="btn btn--primary" aria-busy={saving} disabled={!canSave}>
										{saving ? "Saving…" : newText && prompt ? `Save as v${prompt.version + 1}` : "Save"}
									</button>
									<button type="button" class="btn btn--ghost" disabled={saving} onclick={() => requestLeave(returnPath ?? listHref)}>Cancel</button>
									{#if newText && defaultVersion !== null && !saving}
										<p class="text-sm text-ink-muted">The project's default stays v{defaultVersion} until you change it.</p>
									{/if}
								</div>
							</form>
						{/if}
						{#if actionError}<p class="notice notice--danger text-sm" role="alert">{actionError}</p>{/if}
					</div>

					{#if prompt}
						<PromptVersions {orgId} {prompt} {defaultVersion} {initialVersion} onuse={readOnly ? undefined : reuse} />
						{#if !readOnly}
							<div class="border-t border-line pt-5">
								<button type="button" class="btn btn--ghost text-danger" aria-busy={busy} disabled={busy || saving} onclick={askDelete}>Delete prompt…</button>
								{#if usage && blocked}
									<div class="notice notice--warning mt-3 text-sm" role="status">
										<p class="font-medium">This prompt can't be deleted yet:</p>
										<ul class="mt-1 list-disc space-y-1 pl-5">
											{#each usage.defaults as use (use.id)}
												<li>It's the default prompt of {use.name} (v{use.version}). <a class="font-medium underline" href={FIND_ROUTES.projectPrompts(use.id)}>Choose another default or clear it</a></li>
											{/each}
											{#each usage.benchmarks as use (use.id)}
												<li>The benchmark <a class="font-medium underline" href={FIND_ROUTES.projectBenchmarkDetail(projectId, use.id)}>{use.name}</a> sends v{use.version}. Pick another prompt there.</li>
											{/each}
										</ul>
									</div>
								{/if}
							</div>
						{/if}
					{/if}
				</div>
			{/if}
		</div>
	</ProjectTabPanel>
</FindModelsProjectLayout>

{#if asking}
	<ConfirmDialog bind:open={askOpen} title={asking.title} confirmLabel={asking.label} tone={asking.tone} {busy} onconfirm={asking.run}>
		{asking.text}
	</ConfirmDialog>
{/if}
