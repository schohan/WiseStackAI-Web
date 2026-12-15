<script lang="ts">
	import type {
		ImportProviderConnectionsResult,
		ProviderSourceImportField,
		ProviderSourceImportPreview,
		ProviderSourceImportSelection,
		ProviderSourceImportValue,
	} from "../../lib/features/model-ingestion/workflows/source-management/provider-connection.schema";

	let { onImported }: { onImported: () => void } = $props();
	const templateUrl = "/samples/provider-sources-template.json";
	const fieldLabels: Record<ProviderSourceImportField, string> = {
		name: "Name",
		slug: "Slug",
		description: "Description",
		adapter: "Adapter",
		catalogProviderSlug: "Catalog provider slug",
		modelCreatorKeys: "Model creator keys",
		website: "Website",
		apiBaseUrl: "API base URL",
		modelsUrl: "Models URL",
		docsUrl: "Docs URL",
		termsUrl: "Terms URL",
		status: "Status",
	};
	let open = $state(false);
	let exampleOpen = $state(false);
	let example = $state<string | null>(null);
	let exampleLoading = $state(false);
	let exampleError = $state(false);
	let file = $state<File | null>(null);
	let importDocument: unknown;
	let preview = $state<ProviderSourceImportPreview | null>(null);
	let selected = $state<number[]>([]);
	let result = $state<(ImportProviderConnectionsResult & { skipped: number }) | null>(null);
	let pending = $state<"preview" | "apply" | null>(null);
	let error = $state("");
	const rowErrors = $derived(result?.errors ?? preview?.errors ?? []);

	async function toggleExample() {
		exampleOpen = !exampleOpen;
		if (!exampleOpen || example !== null || exampleLoading) return;
		exampleLoading = true;
		exampleError = false;
		try {
			const response = await fetch(templateUrl);
			if (!response.ok) throw new Error("Example unavailable");
			example = (await response.text()).trim();
		} catch {
			exampleError = true;
		} finally {
			exampleLoading = false;
		}
	}

	function chooseFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const chosen = input.files?.[0];
		input.value = "";
		if (!chosen) return;
		file = chosen;
		importDocument = undefined;
		preview = null;
		result = null;
		selected = [];
		error = "";
	}

	async function requestImport<T>(
		request: { mode: "preview"; document: unknown } | { mode: "apply"; document: unknown; selection: ProviderSourceImportSelection[] },
	): Promise<T> {
		const response = await fetch("/api/admin/provider-connections/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(request),
		});
		const body = await response.json().catch(() => null);
		if (!response.ok) throw new Error(body?.error ?? "The import request failed. Try again.");
		return body as T;
	}

	async function previewFile() {
		if (!file || pending) return;
		pending = "preview";
		error = "";
		result = null;
		preview = null;
		selected = [];
		try {
			try {
				importDocument = JSON.parse(await file.text()) as unknown;
			} catch {
				throw new Error("Could not read this file as JSON. Check its syntax and try again.");
			}
			preview = await requestImport<ProviderSourceImportPreview>({ mode: "preview", document: importDocument });
			selected = preview.rows.filter((row) => row.action === "create").map((row) => row.index);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not preview the import";
		} finally {
			pending = null;
		}
	}

	async function applySelected() {
		if (!preview || !selected.length || pending) return;
		pending = "apply";
		error = "";
		const selectable = preview.rows.filter((row) => row.action !== "unchanged");
		const selection = selectable.filter((row) => selected.includes(row.index)).map(({ index, fingerprint }) => ({ index, fingerprint }));
		const skipped = selectable.length - selection.length;
		try {
			const outcome = await requestImport<ImportProviderConnectionsResult>({ mode: "apply", document: importDocument, selection });
			result = { ...outcome, skipped, errors: [...preview.errors, ...outcome.errors] };
			preview = null;
			selected = [];
			if (outcome.created.length || outcome.updated.length) onImported();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not apply the import";
		} finally {
			pending = null;
		}
	}

	function display(value: ProviderSourceImportValue): string {
		return (Array.isArray(value) ? value.join(", ") : value) || "Empty";
	}
</script>

<button
	type="button"
	class="btn btn--secondary btn--sm"
	aria-expanded={open}
	aria-controls={open ? "provider-source-import" : undefined}
	disabled={pending !== null}
	onclick={() => (open = !open)}
>Import JSON</button>
<button
	type="button"
	class="link text-sm"
	aria-expanded={exampleOpen}
	aria-controls={exampleOpen ? "provider-source-example" : undefined}
	onclick={toggleExample}
>{exampleOpen ? "Hide example" : "View example"}</button>
<a class="link text-sm" href={templateUrl} download="provider-sources-template.json">Download template</a>

{#if exampleOpen}
	<div id="provider-source-example" class="w-full rounded-lg border border-slate-200 bg-white p-4 text-sm dark:border-gray-700 dark:bg-gray-900">
		<p>Use a JSON object with a <code>providers</code> array. Each source needs a name, a unique slug, and an adapter. Direct providers also need a <code>catalogProviderSlug</code>.</p>
		{#if exampleLoading}
			<p class="mt-3" role="status">Loading example…</p>
		{:else if exampleError}
			<p class="mt-3" role="alert">The example could not be loaded.</p>
		{:else if example}
			<pre class="mt-3 overflow-x-auto rounded bg-slate-50 p-3 text-xs dark:bg-gray-800"><code>{example}</code></pre>
		{/if}
	</div>
{/if}

{#if open}
	<section id="provider-source-import" aria-labelledby="provider-source-import-title" class="w-full space-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
		<div>
			<h2 id="provider-source-import-title" class="text-base font-semibold">Import provider sources</h2>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">Preview the file before applying changes. Add credentials after import.</p>
		</div>
		<div class="flex flex-wrap items-center gap-3">
			<label class="btn btn--secondary btn--sm relative focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600">
				Choose JSON file
				<input type="file" accept="application/json,.json" class="sr-only" onchange={chooseFile} disabled={pending !== null} />
			</label>
			{#if file}<span class="break-all text-sm text-slate-600 dark:text-slate-300">{file.name}</span>{/if}
			<button aria-busy={pending === "preview"} class="btn btn--secondary btn--sm" type="button" onclick={previewFile} disabled={!file || pending !== null}>
				{pending === "preview" ? "Checking file…" : "Preview import"}
			</button>
		</div>
		{#if error}
			<p role="alert" class="rounded bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">{error}</p>
		{/if}
		{#if preview}
			{#if preview.rows.length}
				<p class="text-sm text-slate-600 dark:text-slate-300">Existing sources are skipped unless you select their updates.</p>
				<ol class="divide-y divide-slate-200 rounded border border-slate-200 text-sm dark:divide-gray-700 dark:border-gray-700">
					{#each preview.rows as row (row.index)}
						<li class="space-y-2 p-3">
							{#if row.action === "unchanged"}
								<p><span class="font-medium">{row.name}</span> <span class="text-slate-500 dark:text-slate-400">({row.slug}) · No changes</span></p>
							{:else}
								<label class="flex min-w-0 items-start gap-2 break-all">
									<input class="mt-1" type="checkbox" value={row.index} bind:group={selected} disabled={pending !== null} />
									<span><span class="font-medium">{row.action === "create" ? "Create" : "Update"} {row.name}</span> <span class="text-slate-500 dark:text-slate-400">({row.slug})</span></span>
								</label>
								<dl class="ml-6 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[minmax(8rem,auto)_1fr]">
									{#each row.changes as change (change.field)}
										<dt class="font-medium">{fieldLabels[change.field]}</dt>
										<dd class="break-words text-slate-600 dark:text-slate-300">
											{#if row.action === "update"}{display(change.before)} <span aria-label="changes to">→</span> {/if}{display(change.after)}
										</dd>
									{/each}
								</dl>
							{/if}
						</li>
					{/each}
				</ol>
			{:else if !preview.errors.length}
				<p role="status" class="text-sm text-slate-600 dark:text-slate-300">The file has no provider sources.</p>
			{/if}
			{#if preview.rows.some((row) => row.action !== "unchanged")}
				<button aria-busy={pending === "apply"} class="btn btn--primary btn--sm" type="button" onclick={applySelected} disabled={!selected.length || pending !== null}>
					{pending === "apply" ? "Importing…" : `Import selected (${selected.length})`}
				</button>
			{/if}
		{/if}
		{#if result}
			<p role="status" class="text-sm">{result.created.length} created, {result.updated.length} updated, {result.skipped} skipped.</p>
		{/if}
		{#if rowErrors.length}
			<div class="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100" role="status">
				<p class="font-medium">Rows with errors</p>
				<ul class="mt-1 list-disc space-y-1 pl-5">
					{#each rowErrors as row (row.index)}
						<li class="break-words">Row {row.index + 1}{row.slug ? ` (${row.slug})` : ""}. {row.message}</li>
					{/each}
				</ul>
			</div>
		{/if}
	</section>
{/if}
