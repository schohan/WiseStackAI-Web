<script lang="ts">
	/**
	 * Labelling screen for field extraction cases: the document on the left, its fields on the
	 * right. Saving stores the corrected values and marks the case reviewed.
	 */
	import type { DatasetField } from "../../lib/dataset-task-types";
	import { COLUMN_SEPARATOR, expectedFromEdits, fieldEdits, listColumns, nextToReview, type FieldEdit } from "./labelling";

	interface LabelCase {
		id: string;
		input: unknown;
		expected?: { type: string; value?: unknown };
		files?: Array<{ fileId: string; name: string; mimeType: string }>;
		reviewed?: boolean;
	}

	interface Props {
		orgId: string;
		datasetId: string;
		version: number;
		fieldSchema: DatasetField[];
		onclose: () => void;
	}

	let { orgId, datasetId, version, fieldSchema, onclose }: Props = $props();

	const PAGE = 100;
	let cases = $state<LabelCase[]>([]);
	let index = $state(0);
	let edits = $state<FieldEdit[]>([]);
	let loading = $state(true);
	let saving = $state(false);
	/** Moves on when the version had runs, so the first save starts the next one. */
	// svelte-ignore state_referenced_locally
	let savingTo = $state(version);
	let error = $state<string | null>(null);
	let columns = $state<Record<string, string[]>>({});

	const current = $derived(cases[index] ?? null);
	const toReview = $derived(cases.filter((item) => item.reviewed === false).length);

	function show(at: number) {
		index = at;
		error = null;
		const item = cases[at];
		edits = item ? fieldEdits(item.expected?.type === "equals" ? item.expected.value : undefined, fieldSchema, columns) : [];
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const all: LabelCase[] = [];
			for (let skip = 0; ; skip += PAGE) {
				const res = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}/versions?version=${version}&skip=${skip}&limit=${PAGE}`);
				const data = (await res.json().catch(() => ({}))) as { samples?: LabelCase[]; total?: number; error?: string };
				if (!res.ok) throw new Error(data.error ?? "Could not load the cases");
				all.push(...(data.samples ?? []));
				if (all.length >= (data.total ?? 0) || (data.samples ?? []).length === 0) break;
			}
			cases = all;
			columns = listColumns(all, fieldSchema);
			const first = all.findIndex((item) => item.reviewed === false);
			show(first >= 0 ? first : 0);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the cases";
		} finally {
			loading = false;
		}
	}

	async function save() {
		if (!current || saving) return;
		saving = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/datasets/${datasetId}/cases/${encodeURIComponent(current.id)}`, {
				method: "PATCH",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ expectedValue: expectedFromEdits(edits), version: savingTo }),
			});
			const data = (await res.json().catch(() => ({}))) as { sample?: LabelCase; version?: number; error?: string };
			if (!res.ok || !data.sample) throw new Error(data.error ?? "Could not save the case");
			cases[index] = data.sample;
			savingTo = data.version ?? savingTo;
			const next = nextToReview(cases, index);
			if (next !== null) show(next);
			else show(index);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the case";
		} finally {
			saving = false;
		}
	}

	function onkey(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
			event.preventDefault();
			void save();
		}
	}

	$effect(() => {
		void load();
	});
</script>

<svelte:window onkeydown={onkey} />

<section class="card min-w-0 p-5" aria-labelledby="labeller-title">
	<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
		<div>
			<h2 id="labeller-title" class="section-title">Label cases</h2>
			{#if !loading && cases.length > 0}
				<p class="text-sm text-ink-muted" role="status">
					Case {index + 1} of {cases.length} · {toReview === 0 ? "all reviewed" : `${toReview} to review`}
				</p>
			{/if}
		</div>
		<div class="flex flex-wrap gap-2">
			<button type="button" class="btn btn--secondary text-sm" disabled={index === 0} onclick={() => show(index - 1)}>Previous</button>
			<button type="button" class="btn btn--secondary text-sm" disabled={index >= cases.length - 1} onclick={() => show(index + 1)}>Next</button>
			<button type="button" class="btn btn--ghost text-sm" onclick={onclose}>Done</button>
		</div>
	</div>

	{#if savingTo !== version}
		<p class="notice notice--info mb-4" role="status">
			A benchmark has already run v{version}, so your changes are saved in v{savingTo}. Earlier results keep the records they were scored against.
		</p>
	{/if}

	{#if loading}
		<p class="text-sm text-ink-subtle">Loading cases…</p>
	{:else if !current}
		<p class="text-sm text-ink-subtle">{error ?? "This version has no cases."}</p>
	{:else}
		<div class="grid gap-5 lg:grid-cols-2">
			<div class="min-w-0">
				{#each current.files ?? [] as file (file.fileId)}
					{#if file.mimeType.startsWith("image/")}
						<a href="/api/orgs/{orgId}/datasets/files/{file.fileId}" target="_blank" rel="noopener" class="block">
							<img
								src="/api/orgs/{orgId}/datasets/files/{file.fileId}"
								alt="Document for case {index + 1}: {file.name}"
								class="max-h-[70vh] w-full rounded-lg border border-line object-contain"
							/>
						</a>
					{:else}
						<a class="link text-sm" href="/api/orgs/{orgId}/datasets/files/{file.fileId}" target="_blank" rel="noopener">{file.name}</a>
					{/if}
				{:else}
					<pre class="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line p-3 font-mono text-xs">{typeof current.input === "string" ? current.input : JSON.stringify(current.input, null, 2)}</pre>
				{/each}
			</div>
			<form
				class="min-w-0 space-y-3"
				onsubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<p class="text-sm">
					{#if current.reviewed === false}
						<span class="badge badge--warning">Pre-filled by a model · not reviewed</span>
					{:else}
						<span class="badge badge--success">Reviewed</span>
					{/if}
				</p>
				{#each edits as edit, i (edit.name)}
					<div>
						<label class="form-label" for="label-field-{i}">
							{edit.name}
							<span class="font-normal text-ink-subtle">· {edit.type}</span>
						</label>
						{#if edit.type === "list"}
							<p class="text-xs text-ink-subtle">
								One per line{edit.columns.length > 0 ? `: ${edit.columns.join(COLUMN_SEPARATOR)}` : ""}
							</p>
							<textarea id="label-field-{i}" class="form-input mt-1 w-full font-mono text-sm" rows={Math.max(3, edit.text.split("\n").length + 1)} bind:value={edits[i].text}></textarea>
						{:else}
							<input id="label-field-{i}" class="form-input mt-1 w-full" bind:value={edits[i].text} />
						{/if}
					</div>
				{/each}
				<p class="text-xs text-ink-subtle">Leave a field blank if the document doesn't show it.</p>
				{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
				<button aria-busy={saving} type="submit" class="btn btn--primary" disabled={saving}>
					{saving ? "Saving…" : current.reviewed === false ? "Mark reviewed" : "Save changes"}
				</button>
				<span class="ml-2 text-xs text-ink-subtle">⌘/Ctrl + Enter</span>
			</form>
		</div>
	{/if}
</section>
