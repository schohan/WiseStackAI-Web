<script lang="ts">
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import {
		collectionExportUrl,
		createCollectionShareLink,
		deleteModelCollection,
		fetchCollectionEvalModels,
		listModelCollections,
		updateModelCollection,
		type CollectionModelEntry,
		type ModelCollectionSummary,
		type ModelCollectionVisibility,
	} from "../../lib/registry/model-collection-api";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		initialCollectionId?: string;
		embedded?: boolean;
	}

	let { orgId, activeTeamId, initialCollectionId = "", embedded = false }: Props = $props();

	let collections = $state<ModelCollectionSummary[]>([]);
	let selectedId = $state("");
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);
	let shareUrl = $state<string | null>(null);
	let entries = $state<CollectionModelEntry[]>([]);
	let unresolved = $state<string[]>([]);

	let editName = $state("");
	let editDescription = $state("");
	let editVisibility = $state<ModelCollectionVisibility>("team");

	const selected = $derived(collections.find((c) => c._id === selectedId) ?? null);

	async function loadCollections() {
		if (!activeTeamId) {
			collections = [];
			loading = false;
			return;
		}
		loading = true;
		error = null;
		try {
			collections = await listModelCollections(orgId, activeTeamId);
			if (!selectedId && collections.length > 0) {
				selectedId =
					initialCollectionId && collections.some((c) => c._id === initialCollectionId)
						? initialCollectionId
						: collections[0]._id;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load collections";
		} finally {
			loading = false;
		}
	}

	async function loadSelectedDetails() {
		if (!selectedId) {
			entries = [];
			unresolved = [];
			return;
		}
		try {
			const data = await fetchCollectionEvalModels(orgId, selectedId);
			entries = data.entries ?? [];
			unresolved = data.unresolvedInferenceIds;
			shareUrl = data.collection.shareToken
				? `${window.location.origin}/app/collections/shared/${data.collection.shareToken}`
				: null;
		} catch {
			entries = [];
			unresolved = [];
		}
	}

	function selectCollection(id: string) {
		selectedId = id;
		const col = collections.find((c) => c._id === id);
		if (col) {
			editName = col.name;
			editDescription = col.description ?? "";
			editVisibility = col.visibility;
		}
	}

	async function saveDetails() {
		if (!selectedId || saving) return;
		saving = true;
		error = null;
		success = null;
		try {
			const updated = await updateModelCollection(orgId, selectedId, {
				name: editName.trim(),
				description: editDescription.trim() || undefined,
				visibility: editVisibility,
			});
			collections = collections.map((c) => (c._id === updated._id ? updated : c));
			success = "Collection updated.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save";
		} finally {
			saving = false;
		}
	}

	async function removeInferenceId(entry: CollectionModelEntry) {
		if (!selected || saving) return;
		saving = true;
		error = null;
		try {
			const updated = await updateModelCollection(orgId, selected._id, {
				removeInferenceIds: [entry.inferenceId],
				removeModelIds: entry.catalogModelId ? [entry.catalogModelId] : undefined,
			});
			collections = collections.map((c) => (c._id === updated._id ? updated : c));
			await loadSelectedDetails();
			success = "Model removed from collection.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to remove model";
		} finally {
			saving = false;
		}
	}

	async function deleteCollection() {
		if (!selected || saving) return;
		if (!confirm(`Delete “${selected.name}”? This cannot be undone.`)) return;
		saving = true;
		error = null;
		try {
			await deleteModelCollection(orgId, selected._id);
			collections = collections.filter((c) => c._id !== selected._id);
			selectedId = collections[0]?._id ?? "";
			success = "Collection deleted.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to delete";
		} finally {
			saving = false;
		}
	}

	async function copyShareLink() {
		if (!selectedId || saving) return;
		saving = true;
		error = null;
		try {
			const result = await createCollectionShareLink(orgId, selectedId);
			shareUrl = result.shareUrl;
			await navigator.clipboard.writeText(result.shareUrl);
			collections = collections.map((c) =>
				c._id === result.collection._id ? result.collection : c,
			);
			success = "Share link copied to clipboard.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to create share link";
		} finally {
			saving = false;
		}
	}

	function downloadExport() {
		if (!selectedId) return;
		window.location.href = collectionExportUrl(orgId, selectedId);
	}

	$effect(() => {
		void loadCollections();
	});

	$effect(() => {
		if (selectedId) {
			const col = collections.find((c) => c._id === selectedId);
			if (col) {
				editName = col.name;
				editDescription = col.description ?? "";
				editVisibility = col.visibility;
			}
			void loadSelectedDetails();
		}
	});
</script>

<div class="{embedded ? '' : 'max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6'}">
	<div class="mb-6 flex flex-wrap items-start justify-between gap-4">
		<div>
			<h1 class="{embedded ? 'text-lg' : 'text-2xl'} font-bold text-slate-900 dark:text-white">Model collections</h1>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				Named lists of registry models for evaluations or sharing with application teams — no golden
				dataset required to curate.
			</p>
		</div>
		<a href={REGISTRY_ROUTES.tab("browse")} class="btn btn--secondary text-sm">Add models from registry</a>
	</div>

	{#if !activeTeamId}
		<div class="card p-6 text-sm text-slate-600 dark:text-slate-400">
			Select a team from the header to manage collections.
		</div>
	{:else if loading}
		<p class="text-sm text-slate-500">Loading collections…</p>
	{:else}
		<div class="flex flex-col lg:flex-row gap-6">
			<aside class="lg:w-72 shrink-0">
				{#if collections.length === 0}
					<div class="card p-4 text-sm text-slate-500 dark:text-slate-400">
						No collections yet.
						<a href={REGISTRY_ROUTES.tab("browse")} class="text-primary hover:underline block mt-2">Browse registry →</a>
					</div>
				{:else}
					<ul class="space-y-1">
						{#each collections as col (col._id)}
							<li>
								<button
									type="button"
									class="w-full text-left rounded-lg px-3 py-2 text-sm transition-colors
										{selectedId === col._id
										? 'bg-brand-600 text-white'
										: 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-gray-800'}"
									onclick={() => selectCollection(col._id)}
								>
									<span class="font-medium block truncate">{col.name}</span>
									<span
										class="text-xs {selectedId === col._id
											? 'text-white/80'
											: 'text-slate-500 dark:text-slate-400'}"
									>
										{col.inferenceIds.length} models · {col.visibility}
									</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</aside>

			{#if selected}
				<div class="flex-1 min-w-0 space-y-4">
					{#if success}
						<p class="text-sm text-emerald-700 dark:text-emerald-400" role="status">{success}</p>
					{/if}
					{#if error}
						<p class="text-sm text-danger" role="alert">{error}</p>
					{/if}

					<div class="card p-5 space-y-4">
						<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Details</h2>
						<div class="form-group">
							<label for="col-name" class="form-label text-xs">Name</label>
							<input id="col-name" class="form-input text-sm" bind:value={editName} disabled={saving} />
						</div>
						<div class="form-group">
							<label for="col-desc" class="form-label text-xs">Description</label>
							<textarea
								id="col-desc"
								class="form-input text-sm min-h-[72px]"
								bind:value={editDescription}
								disabled={saving}
							></textarea>
						</div>
						<div class="form-group mb-0">
							<label for="col-vis" class="form-label text-xs">Sharing</label>
							<select
								id="col-vis"
								class="form-input text-sm"
								bind:value={editVisibility}
								disabled={saving}
							>
								<option value="team">Team</option>
								<option value="org">Organization</option>
								<option value="private">Private</option>
							</select>
						</div>
						<div class="flex flex-wrap gap-2 pt-2">
							<button
								type="button"
								class="btn btn--primary text-sm"
								disabled={!editName.trim() || saving}
								onclick={saveDetails}
							>
								{saving ? "Saving…" : "Save changes"}
							</button>
							<button
								type="button"
								class="btn btn--secondary text-sm"
								disabled={saving}
								onclick={copyShareLink}
							>
								Copy share link
							</button>
							<button
								type="button"
								class="btn btn--ghost text-sm"
								disabled={saving}
								onclick={downloadExport}
							>
								Export JSON
							</button>
							<button
								type="button"
								class="btn btn--ghost text-sm text-danger"
								disabled={saving}
								onclick={deleteCollection}
							>
								Delete
							</button>
						</div>
						{#if shareUrl}
							<p class="text-xs text-slate-500 dark:text-slate-400 break-all">
								Share link: <a href={shareUrl} class="text-primary hover:underline">{shareUrl}</a>
							</p>
						{/if}
					</div>

					<div class="card p-5">
						<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">
							Models ({selected.inferenceIds.length})
						</h2>
						{#if selected.inferenceIds.length === 0}
							<p class="text-sm text-slate-500">No models in this collection.</p>
						{:else}
							<ul class="space-y-2">
								{#each entries as entry (entry.inferenceId)}
									<li
										class="flex items-center justify-between gap-2 rounded-md bg-slate-50 dark:bg-gray-900 px-3 py-2 text-sm"
									>
										<div class="min-w-0">
											<p class="font-medium text-slate-800 dark:text-slate-200 truncate">
												{entry.displayName ?? entry.inferenceId}
											</p>
											<p class="text-xs text-slate-500 truncate">
												{entry.providerName ?? "Inference catalog"} · {entry.inferenceId}
											</p>
										</div>
										<button
											type="button"
											class="btn btn--ghost text-xs shrink-0"
											disabled={saving}
											onclick={() => removeInferenceId(entry)}
										>
											Remove
										</button>
									</li>
								{/each}
							</ul>
						{/if}
						{#if unresolved.length > 0}
							<p class="text-xs text-amber-700 dark:text-amber-400 mt-3">
								{unresolved.length} model(s) are not linked to the evaluation catalog yet and cannot be
								used in evaluations until matched.
							</p>
						{/if}
					</div>
				</div>
			{:else if collections.length > 0}
				<p class="text-sm text-slate-500">Select a collection.</p>
			{/if}
		</div>
	{/if}
</div>
