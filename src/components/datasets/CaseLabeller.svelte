<script lang="ts">
	/**
	 * Review screen for field extraction records: the document on the left, its fields on the
	 * right. Saving stores what the person changed and marks the record reviewed. The open record
	 * is in the address (`?review=<id>`), so Back leaves the screen and a reload keeps the place.
	 */
	import { onMount, tick } from "svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import SegmentedControl from "../ui/SegmentedControl.svelte";
	import { expectedObject, type DatasetField } from "../../lib/dataset-task-types";
	import { documentText } from "./case-review";
	import { couldNotBeRead } from "./image-batch";
	import {
		emptyRow,
		expectedFromEdits,
		fieldEdits,
		fieldProblem,
		isBlank,
		isEdited,
		listColumns,
		nextToReview,
		rebaseEdits,
		type FieldEdit,
	} from "./labelling";

	interface LabelCase {
		id: string;
		input: unknown;
		expected?: { type: string; value?: unknown };
		files?: Array<{ fileId: string; name: string; mimeType: string }>;
		reviewed?: boolean;
		metadata?: unknown;
	}

	interface Props {
		orgId: string;
		datasetId: string;
		datasetName: string;
		version: number;
		fieldSchema: DatasetField[];
		onclose: () => void;
	}

	let { orgId, datasetId, datasetName, version, fieldSchema, onclose }: Props = $props();

	const PAGE = 100;
	let cases = $state<LabelCase[]>([]);
	let total = $state(0);
	/** Records to review in the whole version, and among those loaded, as counted while loading. */
	let toReviewAtLoad = $state(0);
	let loadedToReview = $state(0);
	/** The shown record's place in `cases`; -1 until there is one. */
	let index = $state(-1);
	let edits = $state<FieldEdit[]>([]);
	let loading = $state(true);
	let saving = $state(false);
	/** Moves on when the version had runs, so the first save starts the next one. */
	// svelte-ignore state_referenced_locally
	let savingTo = $state(version);
	let loadError = $state<string | null>(null);
	let error = $state<string | null>(null);
	/** Why the shown values differ from what the person last saw. */
	let conflict = $state<string | null>(null);
	let announcement = $state("");
	let finished = $state(false);
	let filter = $state<"review" | "all">("review");
	/** Unreadable values the person was shown once; saving the same ones again goes through. */
	let accepted = $state("");
	let headingElement = $state<HTMLElement | null>(null);

	let asking = $state(false);
	let afterDiscard: (() => void) | null = null;
	let leaving = false;
	let loadRun = 0;
	let loadingAll: Promise<void> = Promise.resolve();

	const current = $derived(cases[index] ?? null);
	const toReview = $derived(cases.filter((item) => item.reviewed === false).length + Math.max(0, toReviewAtLoad - loadedToReview));
	const dirty = $derived(edits.some(isEdited));
	const problems = $derived(edits.map(fieldProblem));
	const problemKey = $derived(edits.flatMap((edit, i) => (problems[i] ? [`${edit.name}=${edit.text}`] : [])).join("\n"));
	const listed = $derived(cases.flatMap((item, i) => (filter === "all" || item.reviewed === false ? [i] : [])));
	const previous = $derived(listed.filter((i) => i < index).at(-1));
	const next = $derived(listed.find((i) => i > index));

	function editsFor(item: LabelCase): FieldEdit[] {
		return fieldEdits(expectedObject(item) ?? {}, fieldSchema, listColumns(cases.map(expectedObject), fieldSchema));
	}

	function reviewAddress(id: string | null): URL {
		const url = new URL(window.location.href);
		if (id === null) url.searchParams.delete("review");
		else url.searchParams.set("review", id);
		return url;
	}

	function show(at: number) {
		index = at;
		error = null;
		conflict = null;
		accepted = "";
		finished = false;
		edits = cases[at] ? editsFor(cases[at]) : [];
		if (cases[at]) history.replaceState(history.state, "", reviewAddress(cases[at].id));
	}

	/** Shows a record and puts the reader at its start. */
	async function open(at: number, said = "") {
		show(at);
		announcement = `${said}Record ${at + 1} of ${total}`;
		await tick();
		headingElement?.scrollIntoView({ block: "start", behavior: "instant" });
		// On a touch screen a focused field would open the keyboard over the document.
		const first = window.matchMedia("(pointer: coarse)").matches ? null : document.getElementById("label-field-0");
		(first ?? headingElement)?.focus({ preventScroll: true });
	}

	/** Loads the version page by page, from where it stopped. `target` is shown as soon as it arrives. */
	async function load(target: string | null, restart = true) {
		const run = ++loadRun;
		loading = true;
		loadError = null;
		if (restart) {
			cases = [];
			index = -1;
			loadedToReview = 0;
		}
		try {
			for (;;) {
				const res = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}/versions?version=${savingTo}&skip=${cases.length}&limit=${PAGE}`);
				const data = (await res.json().catch(() => ({}))) as { samples?: LabelCase[]; total?: number; metadata?: { unreviewedCases?: number }; error?: string };
				if (run !== loadRun) return;
				if (!res.ok || !data.samples) throw new Error(data.error ?? "Couldn't load the records.");
				if (cases.length === 0) toReviewAtLoad = data.metadata?.unreviewedCases ?? 0;
				total = data.total ?? data.samples.length;
				loadedToReview += data.samples.filter((item) => item.reviewed === false).length;
				cases.push(...data.samples);
				const done = cases.length >= total || data.samples.length === 0;
				if (index < 0) {
					const named = target ? cases.findIndex((item) => item.id === target) : -1;
					const unreviewed = !target || done ? cases.findIndex((item) => item.reviewed === false) : -1;
					const at = named >= 0 ? named : unreviewed >= 0 ? unreviewed : done && cases.length > 0 ? 0 : -1;
					if (at >= 0) {
						filter = cases[at].reviewed === false ? "review" : "all";
						show(at);
						if (target && named < 0) conflict = "The record you opened isn't in this version any more.";
						await tick();
						headingElement?.focus({ preventScroll: true });
						if (run !== loadRun) return;
					}
				}
				if (done) break;
			}
		} catch (err) {
			if (run === loadRun) loadError = err instanceof Error ? err.message : "Couldn't load the records.";
		} finally {
			if (run === loadRun) loading = false;
		}
	}

	/** Shows the newer stored answer and puts the person's own changes back on top. */
	function keepEdits(mine: FieldEdit[], why: string) {
		const kept = mine.filter(isEdited).map((edit) => edit.name);
		edits = rebaseEdits(mine, editsFor(cases[index]));
		conflict = `${why} The newer values are shown${kept.length > 0 ? `, with your changes to ${kept.join(", ")} kept` : ""}. Check them, then save.`;
	}

	async function save() {
		if (!current || saving || asking || finished) return;
		if (problemKey && problemKey !== accepted) {
			accepted = problemKey;
			document.getElementById(`label-field-${problems.findIndex(Boolean)}`)?.focus();
			return;
		}
		saving = true;
		error = null;
		const at = index;
		const saved = current;
		const stored = expectedObject(saved);
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}/cases/${encodeURIComponent(saved.id)}`, {
				method: "PATCH",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					version: savingTo,
					from: saved.expected,
					// Without changes the stored answer is left exactly as it is.
					...(dirty || !stored ? { expectedValue: expectedFromEdits(stored ?? {}, edits) } : {}),
				}),
			});
			const data = (await res.json().catch(() => ({}))) as {
				sample?: LabelCase;
				version?: number;
				currentVersion?: number;
				error?: string;
				code?: string;
			};
			if (data.code === "CASE_CONFLICT" && data.sample) {
				cases[at] = data.sample;
				keepEdits(edits, "Someone else changed this record while you were working on it.");
				return;
			}
			if (data.code === "VERSION_CONFLICT" && data.currentVersion) {
				const mine = edits;
				savingTo = data.currentVersion;
				loadingAll = load(saved.id);
				await loadingAll;
				if (current?.id === saved.id) keepEdits(mine, `This dataset moved on to v${savingTo} while you were working on it.`);
				return;
			}
			if (!res.ok || !data.sample) throw new Error(data.error ?? "Couldn't save the record.");
			cases[at] = data.sample;
			savingTo = data.version ?? savingTo;
			if (saved.reviewed !== false) {
				show(at);
				announcement = "Saved";
				return;
			}
			let following = nextToReview(cases, at);
			if (following === null && cases.length < total) {
				await loadingAll;
				following = nextToReview(cases, at);
			}
			if (following !== null) await open(following, "Saved. ");
			else if (toReview === 0) await finish(at);
			else show(at);
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't save the record.";
		} finally {
			saving = false;
		}
	}

	async function finish(at: number) {
		show(at);
		finished = true;
		filter = "all";
		announcement = "";
		await tick();
		headingElement?.scrollIntoView({ block: "start", behavior: "instant" });
		headingElement?.focus({ preventScroll: true });
	}

	/** Runs `action` now, or after asking when there are unsaved changes. */
	function leaveRecord(action: () => void) {
		if (!dirty) {
			action();
			return;
		}
		afterDiscard = action;
		asking = true;
	}

	function close() {
		leaving = true;
		if (history.state?.review) {
			history.back();
			return;
		}
		history.replaceState(null, "", reviewAddress(null));
		onclose();
	}

	function onpopstate() {
		if (new URLSearchParams(window.location.search).has("review")) return;
		if (dirty && !leaving) {
			// Back was pressed: stay here until the person has answered.
			history.pushState({ review: true }, "", reviewAddress(current?.id ?? "next"));
			leaveRecord(close);
			return;
		}
		onclose();
	}

	async function addRow(i: number) {
		edits[i].rows.push(emptyRow(edits[i].columns));
		await tick();
		document.getElementById(`label-field-${i}-row-${edits[i].rows.length - 1}`)?.focus();
	}

	async function removeRow(i: number, row: number) {
		edits[i].rows.splice(row, 1);
		await tick();
		document.getElementById(`label-field-${i}`)?.focus();
	}

	function onkeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
			event.preventDefault();
			void save();
		}
	}

	function fileUrl(fileId: string): string {
		return `/api/orgs/${orgId}/datasets/files/${fileId}`;
	}

	onMount(() => {
		const named = new URLSearchParams(window.location.search).get("review");
		loadingAll = load(named === "next" ? null : named);
	});
</script>

<svelte:window {onkeydown} {onpopstate} onbeforeunload={(event) => { if (dirty) event.preventDefault(); }} />

<section class="min-w-0" aria-labelledby="labeller-title">
	<button type="button" class="link mb-3 text-sm" disabled={saving} onclick={() => leaveRecord(close)}>← Back to {datasetName}</button>
	<div class="mb-4 flex flex-wrap items-end justify-between gap-3">
		<div>
			<h1 id="labeller-title" class="page-title">Review records</h1>
			<p class="page-meta">Check each answer against its document. Benchmarks score models against these answers.</p>
		</div>
		{#if total > 0 && toReview > 0 && toReview < total}
			<SegmentedControl
				size="sm"
				label="Records to go through"
				options={[{ id: "review", label: `To review (${toReview})` }, { id: "all", label: `All (${total})` }]}
				value={filter}
				onChange={(id) => (filter = id)}
			/>
		{/if}
	</div>

	{#if total > 0}
		<div class="mb-4">
			<p class="mb-1 text-sm text-ink-muted">{total - toReview} of {total} reviewed</p>
			<div class="meter" role="progressbar" aria-label="Records reviewed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - toReview}>
				<span class="meter-fill {toReview === 0 ? 'meter-fill--success' : ''}" style="width: {Math.round(((total - toReview) / total) * 100)}%"></span>
			</div>
		</div>
	{/if}

	{#if savingTo > version}
		<p class="notice notice--info mb-4" role="status">
			You are now working in v{savingTo}. Benchmarks that ran v{version} keep the records they were scored against.
		</p>
	{/if}
	{#if loadError}
		<div class="notice notice--danger mb-4 flex flex-wrap items-center justify-between gap-3">
			<p role="alert">{cases.length > 0 ? `Only ${cases.length} of ${total} records loaded. ` : ""}{loadError}</p>
			<button type="button" class="btn btn--secondary btn--sm" onclick={() => (loadingAll = load(current?.id ?? null, false))}>Retry</button>
		</div>
	{/if}
	<p class="sr-only" role="status">{announcement}</p>

	{#if finished}
		<div class="panel">
			<h2 bind:this={headingElement} tabindex="-1" class="section-title scroll-mt-32 outline-none sm:scroll-mt-20">{total === 1 ? "The record is reviewed" : `All ${total} records are reviewed`}</h2>
			<p class="mt-1 text-sm text-ink-muted">Benchmarks can now use these answers.</p>
			<div class="mt-4 flex flex-wrap gap-2">
				<button type="button" class="btn btn--primary" onclick={close}>Back to dataset</button>
				<button type="button" class="btn btn--secondary" onclick={() => void open(0)}>Look through them again</button>
			</div>
		</div>
	{:else if !current}
		{#if loading}
			<div class="card space-y-3 p-5" role="status" aria-label="Loading records">
				{#each Array(5) as _}<div class="h-5 animate-pulse rounded bg-surface-muted"></div>{/each}
			</div>
		{:else if !loadError}
			<p class="text-sm text-ink-muted">This version has no records.</p>
		{/if}
	{:else}
		<form
			class="card min-w-0"
			aria-busy={saving}
			onsubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<div class="p-4 sm:p-5">
				<div class="mb-4 flex flex-wrap items-center gap-2">
					<h2 bind:this={headingElement} tabindex="-1" class="section-title scroll-mt-32 outline-none sm:scroll-mt-20">Record {index + 1} <span class="text-sm font-normal text-ink-subtle">of {total}</span></h2>
					{#if current.reviewed === false}
						<span class="badge badge--warning">To review</span>
					{:else}
						<span class="badge badge--success">Reviewed</span>
					{/if}
				</div>
				{#if conflict}<p class="notice notice--warning mb-4" role="alert">{conflict}</p>{/if}
				{#if couldNotBeRead(current)}<p class="notice notice--info mb-4">The model couldn't read this image, so its fields are empty. Fill them in yourself.</p>{/if}
				<div class="grid gap-5 lg:grid-cols-2">
					<div class="min-w-0 space-y-3">
						{#each current.files ?? [] as file (file.fileId)}
							{#if file.mimeType.startsWith("image/")}
								<a href={fileUrl(file.fileId)} target="_blank" rel="noopener" class="block" title="Open full size">
									<img
										src={fileUrl(file.fileId)}
										alt="Document for record {index + 1}: {file.name}"
										class="max-h-[35vh] w-full rounded-lg border border-line object-contain lg:max-h-[75vh]"
									/>
								</a>
							{:else}
								<iframe src={fileUrl(file.fileId)} title="Document for record {index + 1}: {file.name}" class="hidden h-[75vh] w-full rounded-lg border border-line sm:block"></iframe>
							{/if}
							<a class="link inline-block text-sm wrap-anywhere" href={fileUrl(file.fileId)} target="_blank" rel="noopener">Open {file.name} in a new tab</a>
						{/each}
						{#if current.files?.length}
							{#if documentText(current.input)}
								<details class="text-sm">
									<summary class="cursor-pointer text-ink-muted">Prompt or text sent with it</summary>
									<pre class="mt-2 max-h-60 overflow-auto whitespace-pre-wrap wrap-anywhere rounded-lg border border-line p-3 font-mono text-xs text-ink">{documentText(current.input)}</pre>
								</details>
							{/if}
						{:else}
							<pre class="max-h-[35vh] overflow-auto whitespace-pre-wrap wrap-anywhere rounded-lg border border-line p-3 font-mono text-xs text-ink lg:max-h-[75vh]">{documentText(current.input)}</pre>
						{/if}
					</div>
					<div class="min-w-0 space-y-4">
						{#each edits as edit, i (edit.name)}
							{@const problem = problems[i]}
							<div>
								{#if edit.type === "list"}
									<fieldset class="min-w-0">
										<legend class="form-label">{edit.name} <span class="font-normal text-ink-subtle">· list</span></legend>
										{#if edit.columns.length > 0 && edit.rows.length > 0}
											<div class="mb-1 flex gap-2 pr-11 text-xs text-ink-subtle" aria-hidden="true">
												{#each edit.columns as column}<span class="min-w-0 flex-1 truncate">{column}</span>{/each}
											</div>
										{/if}
										<div class="space-y-2">
											{#each edit.rows as row, r (row.id)}
												<div class="flex items-center gap-2">
													{#each row.cells as _, c}
														<div class="min-w-0 flex-1">
															<input
																id={c === 0 ? `label-field-${i}-row-${r}` : undefined}
																class="form-input"
																aria-label="{edit.name}, row {r + 1}{edit.columns[c] ? `, ${edit.columns[c]}` : ''}"
																bind:value={edits[i].rows[r].cells[c]}
															/>
														</div>
													{/each}
													<button type="button" class="btn btn--ghost btn--icon shrink-0" aria-label="Remove row {r + 1} of {edit.name}" title="Remove" onclick={() => void removeRow(i, r)}>✕</button>
												</div>
											{/each}
										</div>
										<button id="label-field-{i}" type="button" class="btn btn--secondary btn--sm {edit.rows.length > 0 ? 'mt-2' : 'mt-1'}" onclick={() => void addRow(i)}>Add row</button>
									</fieldset>
								{:else}
									<label class="form-label" for="label-field-{i}">
										{edit.name}
										<span class="font-normal text-ink-subtle">· {edit.type}</span>
									</label>
									{#if edit.type === "text" && /\n|.{80}/.test(edit.text)}
										<textarea id="label-field-{i}" class="form-input" rows="4" bind:value={edits[i].text}></textarea>
									{:else}
										<input
											id="label-field-{i}"
											class="form-input"
											aria-describedby={problem || isBlank(edit) ? `label-field-${i}-note` : undefined}
											bind:value={edits[i].text}
										/>
									{/if}
								{/if}
								{#if problem}
									<p id="label-field-{i}-note" class="mt-1 text-xs text-amber-800 dark:text-amber-200">{problem}</p>
								{:else if isBlank(edit)}
									<p id="label-field-{i}-note" class="mt-1 text-xs text-ink-subtle">
										{#if edit.blank === "expected"}
											Should be blank: a model that gives a value here is marked wrong.
											<button type="button" class="link" onclick={() => (edits[i].blank = "unscored")}>Don't score it</button>
										{:else}
											Not scored in this record.
											<button type="button" class="link" onclick={() => (edits[i].blank = "expected")}>It should be blank</button>
										{/if}
									</p>
								{/if}
							</div>
						{/each}
						{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
					</div>
				</div>
			</div>
			<div class="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-b-card border-t border-line bg-surface px-4 py-3 sm:px-5">
				<button type="button" class="btn btn--secondary" disabled={previous === undefined || saving} onclick={() => leaveRecord(() => void open(previous!))}>Previous</button>
				<button type="button" class="btn btn--secondary" disabled={next === undefined || saving} onclick={() => leaveRecord(() => void open(next!))}>Next</button>
				<span class="ml-auto hidden text-xs text-ink-subtle sm:inline">⌘/Ctrl + Enter</span>
				<button aria-busy={saving} type="submit" class="btn btn--primary ml-auto sm:ml-0" disabled={saving || (current.reviewed !== false && !dirty)}>
					{saving ? "Saving…" : problemKey && problemKey === accepted ? "Save anyway" : current.reviewed === false ? "Mark reviewed" : "Save changes"}
				</button>
			</div>
		</form>
	{/if}
</section>

<ConfirmDialog
	bind:open={asking}
	title="Discard your changes?"
	confirmLabel="Discard"
	tone="danger"
	onconfirm={() => {
		asking = false;
		afterDiscard?.();
	}}
>
	What you changed in this record hasn't been saved.
</ConfirmDialog>
