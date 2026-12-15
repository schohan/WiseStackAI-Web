<script lang="ts">
	import {
		addModelsToCollection,
		createModelCollection,
		listModelCollections,
		type ModelCollectionSummary,
		type ModelCollectionVisibility,
	} from "../../lib/registry/model-collection-api";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		selectedInferenceIds: string[];
		selectedCatalogModelIds?: string[];
		open: boolean;
		onclose: () => void;
		onsaved?: (message: string) => void;
	}

	let {
		orgId,
		activeTeamId,
		selectedInferenceIds,
		selectedCatalogModelIds = [],
		open = false,
		onclose,
		onsaved,
	}: Props = $props();

	let collections = $state<ModelCollectionSummary[]>([]);
	let loading = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);

	let mode = $state<"pick" | "create">("pick");
	let selectedCollectionId = $state("");
	let newName = $state("");
	let newDescription = $state("");
	let visibility = $state<ModelCollectionVisibility>("team");

	const selectedCount = $derived(selectedInferenceIds.length);

	async function loadCollections() {
		if (!activeTeamId) {
			collections = [];
			return;
		}
		loading = true;
		error = null;
		try {
			collections = await listModelCollections(orgId, activeTeamId);
			if (collections.length === 0) mode = "create";
			else mode = "pick";
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load collections";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (open) {
			selectedCollectionId = "";
			newName = "";
			newDescription = "";
			visibility = "team";
			void loadCollections();
		}
	});

	async function saveToExisting() {
		if (!selectedCollectionId || saving) return;
		saving = true;
		error = null;
		try {
			const updated = await addModelsToCollection(
				orgId,
				selectedCollectionId,
				selectedInferenceIds,
				selectedCatalogModelIds,
			);
			onsaved?.(`Added ${selectedCount} model(s) to “${updated.name}”.`);
			onclose();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save";
		} finally {
			saving = false;
		}
	}

	async function saveNewCollection() {
		if (!newName.trim() || saving) return;
		saving = true;
		error = null;
		try {
			const created = await createModelCollection(orgId, {
				name: newName.trim(),
				description: newDescription.trim() || undefined,
				inferenceIds: selectedInferenceIds,
				modelIds: selectedCatalogModelIds,
				visibility,
			});
			onsaved?.(`Created collection “${created.name}” with ${selectedCount} model(s).`);
			onclose();
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to create collection";
		} finally {
			saving = false;
		}
	}
</script>

{#if open}
	<div class="modal" onclick={onclose} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div
			class="modal-panel max-w-lg"
			onclick={(e) => e.stopPropagation()}
			role="dialog"
			aria-modal="true"
			aria-label="Save to collection"
		>
			<div class="modal-header">
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">
					Save {selectedCount} model{selectedCount === 1 ? "" : "s"} to collection
				</h2>
				<button type="button" class="btn btn--ghost btn--icon" onclick={onclose} aria-label="Close">
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<div class="modal-body space-y-4">
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Collections are named lists your team can reuse in benchmarks or share for application
					work — no golden dataset required. Edit and filter them in
					<a href="/app/collections" class="font-medium text-brand-600 hover:text-brand-500">Model Collections</a>.
				</p>

				{#if !activeTeamId}
					<p class="text-sm text-amber-700 dark:text-amber-400" role="alert">
						Select a team from the header to create or update collections.
					</p>
				{:else}
					<div class="flex gap-2 border-b border-slate-200 dark:border-gray-700 pb-2">
						<button
							type="button"
							class="text-sm px-2 py-1 rounded-md {mode === 'pick' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-800'}"
							onclick={() => (mode = "pick")}
						>
							Add to existing
						</button>
						<button
							type="button"
							class="text-sm px-2 py-1 rounded-md {mode === 'create' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-gray-800'}"
							onclick={() => (mode = "create")}
						>
							New collection
						</button>
					</div>

					{#if mode === "pick"}
						{#if loading}
							<p class="text-sm text-slate-500">Loading collections…</p>
						{:else if collections.length === 0}
							<p class="text-sm text-slate-500 dark:text-slate-400">
								No collections yet. Create one to save these models.
							</p>
							<button type="button" class="btn btn--secondary text-sm" onclick={() => (mode = "create")}>
								Create collection
							</button>
						{:else}
							<div class="form-group mb-0">
								<label for="collection-pick" class="form-label text-xs">Collection</label>
								<select
									id="collection-pick"
									class="form-input text-sm"
									bind:value={selectedCollectionId}
									disabled={saving}
								>
									<option value="">Choose a collection</option>
									{#each collections as col (col._id)}
										<option value={col._id}>
											{col.name} ({col.inferenceIds.length} models)
										</option>
									{/each}
								</select>
							</div>
						{/if}
					{:else}
						<div class="form-group">
							<label for="collection-name" class="form-label text-xs">Name</label>
							<input
								id="collection-name"
								type="text"
								class="form-input text-sm"
								placeholder="e.g. Production chat candidates"
								bind:value={newName}
								disabled={saving}
							/>
						</div>
						<div class="form-group">
							<label for="collection-desc" class="form-label text-xs">Description (optional)</label>
							<textarea
								id="collection-desc"
								class="form-input text-sm min-h-[72px]"
								placeholder="What is this collection for?"
								bind:value={newDescription}
								disabled={saving}
							></textarea>
						</div>
						<div class="form-group mb-0">
							<label for="collection-visibility" class="form-label text-xs">Sharing</label>
							<select
								id="collection-visibility"
								class="form-input text-sm"
								bind:value={visibility}
								disabled={saving}
							>
								<option value="team">Team — visible to everyone on this team</option>
								<option value="org">Organization — visible org-wide</option>
								<option value="private">Private — only you</option>
							</select>
						</div>
					{/if}
				{/if}

				{#if error}
					<p class="text-sm text-danger" role="alert">{error}</p>
				{/if}
			</div>

			<div class="modal-footer">
				<button type="button" class="btn btn--ghost" onclick={onclose} disabled={saving}>
					Cancel
				</button>
				{#if activeTeamId && mode === "pick" && collections.length > 0}
					<button aria-busy={saving}
						type="button"
						class="btn btn--primary"
						disabled={!selectedCollectionId || saving}
						onclick={saveToExisting}
					>
						{saving ? "Saving…" : "Add to collection"}
					</button>
				{:else if activeTeamId && mode === "create"}
					<button aria-busy={saving}
						type="button"
						class="btn btn--primary"
						disabled={!newName.trim() || saving}
						onclick={saveNewCollection}
					>
						{saving ? "Creating…" : "Create collection"}
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
