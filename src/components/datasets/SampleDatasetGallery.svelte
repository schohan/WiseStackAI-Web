<script lang="ts">
	import { onMount } from "svelte";
	import DatasetRecordSlideOver from "./DatasetRecordSlideOver.svelte";
	import type { DatasetDisplay } from "./dataset-display";
	import { expectedText, inputText } from "./record-text";
	import { matchesSearch } from "../../lib/find/project-tab-views";

	interface CatalogEntry {
		id: string;
		scenarioId: string;
		title: string;
		description: string;
		sampleCount: number;
		category: string;
	}

	type PreviewRow = Record<string, unknown>;
	type Preview = { status: "loading" } | { status: "failed"; reason: string } | { status: "ready"; rows: PreviewRow[] };
	type ProjectDataset = DatasetDisplay & { sampleId?: string };

	interface Props {
		orgId: string;
		/** Templates are added to this project. */
		projectId: string;
		canCreate: boolean;
		/** Shows this scenario's templates first, when it has any. */
		scenarioIdFilter?: string;
		/** The button on a template the project already has. */
		existingLabel?: string;
		/** Called with the new dataset, or the one the project already has. */
		onimported: (dataset: DatasetDisplay) => void | Promise<void>;
	}

	let { orgId, projectId, canCreate, scenarioIdFilter, existingLabel = "Open", onimported }: Props = $props();

	let catalog = $state<CatalogEntry[]>([]);
	let projectDatasets = $state<ProjectDataset[]>([]);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let query = $state("");

	let expandedId = $state<string | null>(null);
	let previews = $state<Record<string, Preview>>({});
	let adding = $state<string | null>(null);
	let addError = $state<{ id: string; reason: string } | null>(null);
	let record = $state<{ row: PreviewRow; title: string; subtitle: string } | null>(null);

	const added = $derived(new Map(projectDatasets.flatMap((dataset) => (dataset.sampleId ? [[dataset.sampleId, dataset] as const] : []))));
	const visible = $derived(catalog.filter((entry) => matchesSearch(query, [entry.title, entry.description, entry.category])));

	async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
		const res = await fetch(url, init);
		const data = (await res.json().catch(() => ({}))) as T & { error?: string };
		if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
		return data;
	}

	function reasonOf(error: unknown): string {
		return error instanceof Error ? error.message : "Something went wrong. Try again.";
	}

	async function load() {
		loading = true;
		loadError = null;
		try {
			const [templates, project] = await Promise.all([
				readJson<{ catalog: CatalogEntry[] }>("/api/sample-datasets"),
				readJson<{ datasets: ProjectDataset[] }>(`/api/orgs/${orgId}/datasets?projectId=${encodeURIComponent(projectId)}`),
			]);
			const matching = templates.catalog.filter((entry) => entry.scenarioId === scenarioIdFilter);
			catalog = matching.length > 0 ? matching : templates.catalog;
			projectDatasets = project.datasets;
		} catch (error) {
			loadError = reasonOf(error);
		} finally {
			loading = false;
		}
	}

	async function loadPreview(id: string) {
		previews[id] = { status: "loading" };
		try {
			const { preview } = await readJson<{ preview: PreviewRow[] }>(`/api/sample-datasets/${encodeURIComponent(id)}`);
			previews[id] = { status: "ready", rows: preview };
		} catch (error) {
			previews[id] = { status: "failed", reason: reasonOf(error) };
		}
	}

	function toggle(id: string) {
		expandedId = expandedId === id ? null : id;
		if (expandedId && previews[id]?.status !== "ready") void loadPreview(id);
	}

	async function add(entry: CatalogEntry) {
		if (adding) return;
		adding = entry.id;
		addError = null;
		try {
			const dataset =
				added.get(entry.id) ??
				(await readJson<DatasetDisplay>(`/api/orgs/${orgId}/datasets/from-sample`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ sampleId: entry.id, projectId }),
				}));
			await onimported(dataset);
		} catch (error) {
			addError = { id: entry.id, reason: reasonOf(error) };
		} finally {
			adding = null;
		}
	}

	onMount(() => void load());
</script>

{#if loading}
	<div class="space-y-2" role="status" aria-label="Loading templates">
		{#each Array(6) as _, i (i)}<div class="h-14 animate-pulse rounded-lg bg-surface-muted"></div>{/each}
	</div>
{:else if loadError}
	<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
		<p role="alert">{loadError}</p>
		<button type="button" class="btn btn--secondary btn--sm" onclick={load}>Retry</button>
	</div>
{:else}
	<div class="space-y-3">
		<input type="search" class="form-input text-sm" placeholder="Search {catalog.length} templates" aria-label="Search templates" bind:value={query} />
		<ul class="divide-y divide-line rounded-card border border-line">
			{#each visible as entry (entry.id)}
				{@const expanded = expandedId === entry.id}
				{@const exists = added.has(entry.id)}
				{@const preview = previews[entry.id]}
				<li>
					<div class="flex items-start gap-3 px-4 py-3">
						<button type="button" class="group min-w-0 flex-1 text-left" aria-expanded={expanded} aria-controls="template-{entry.id}" onclick={() => toggle(entry.id)}>
							<span class="block text-sm font-medium text-ink group-hover:underline">{entry.title}</span>
							<span class="mt-0.5 block text-sm text-ink-muted">{entry.description}</span>
							<span class="mt-0.5 block text-xs text-ink-subtle">
								{entry.category} · {entry.sampleCount} records · {expanded ? "Hide records" : "See records"}
							</span>
						</button>
						<div class="flex shrink-0 flex-col items-end gap-1">
							{#if exists || canCreate}
								<button type="button" class="btn btn--secondary btn--sm" aria-busy={adding === entry.id} disabled={adding !== null}
									aria-label="{exists ? existingLabel : 'Add'} {entry.title}" onclick={() => add(entry)}>
									{adding === entry.id ? "Adding…" : exists ? existingLabel : "Add"}
								</button>
							{/if}
							{#if exists}<span class="text-xs text-ink-subtle">Already added</span>{/if}
						</div>
					</div>
					{#if addError?.id === entry.id}
						<p class="notice notice--danger mx-4 mb-3" role="alert">{addError.reason}</p>
					{/if}
					{#if expanded}
						<div id="template-{entry.id}" class="px-4 pb-4">
							{#if !preview || preview.status === "loading"}
								<p class="text-sm text-ink-subtle" role="status">Loading records…</p>
							{:else if preview.status === "failed"}
								<p class="text-sm text-danger" role="alert">{preview.reason} <button type="button" class="link" onclick={() => loadPreview(entry.id)}>Retry</button></p>
							{:else}
								<ol class="divide-y divide-line rounded-lg border border-line bg-surface-muted text-sm">
									{#each preview.rows as row, index (index)}
										<li>
											<button type="button" class="block w-full px-3 py-2 text-left wrap-anywhere hover:bg-surface-accent"
												onclick={() => (record = { row, title: `Record ${index + 1}`, subtitle: entry.title })}>
												<span class="line-clamp-2 text-ink">{inputText(row.input)}</span>
												<span class="line-clamp-2 text-ink-muted">Expects: {expectedText(row.expected ?? row.expectedOutput)}</span>
											</button>
										</li>
									{/each}
								</ol>
								{#if preview.rows.length < entry.sampleCount}
									<p class="mt-1 text-xs text-ink-subtle">The first {preview.rows.length} of {entry.sampleCount}</p>
								{/if}
							{/if}
						</div>
					{/if}
				</li>
			{:else}
				<li class="p-6 text-center text-sm text-ink-muted">
					{#if query}No templates match. <button type="button" class="link" onclick={() => (query = "")}>Show all</button>{:else}There are no templates to show.{/if}
				</li>
			{/each}
		</ul>
	</div>
{/if}

<DatasetRecordSlideOver open={record !== null} title={record?.title ?? ""} subtitle={record?.subtitle} record={record?.row ?? null} onclose={() => (record = null)} />
