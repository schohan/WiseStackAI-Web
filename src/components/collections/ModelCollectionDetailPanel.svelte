<script lang="ts">
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import {
		collectionExportUrl,
		createCollectionShareLink,
		deleteModelCollection,
		fetchCollectionEvalModels,
		updateModelCollection,
		type CollectionModelEntry,
		type ModelCollectionSummary,
		type ModelCollectionVisibility,
	} from "../../lib/registry/model-collection-api";
	import { collectionOwnerLabel, collectionTeamLabel } from "../../lib/registry/collection-filters";
	import { formatWorkspaceRelativeTime } from "../../lib/find/workspace-home";

	interface Props {
		orgId: string;
		collection: ModelCollectionSummary;
		canUpdate?: boolean;
		canDelete?: boolean;
		onsaved?: (collection: ModelCollectionSummary) => void;
		ondeleted?: (collectionId: string) => void;
	}

	let {
		orgId,
		collection,
		canUpdate = false,
		canDelete = false,
		onsaved,
		ondeleted,
	}: Props = $props();

	let name = $state("");
	let description = $state("");
	let visibility = $state<ModelCollectionVisibility>("team");
	let boundId = $state("");

	let savingDetails = $state(false);
	let detailsError = $state<string | null>(null);
	let detailsSaved = $state(false);

	let entries = $state<CollectionModelEntry[]>([]);
	let unresolved = $state<string[]>([]);
	let modelsLoading = $state(false);
	let modelsError = $state<string | null>(null);
	let removingId = $state<string | null>(null);

	let shareUrl = $state<string | null>(null);
	let sharing = $state(false);
	let shareError = $state<string | null>(null);
	let shareMessage = $state<string | null>(null);

	let deleteConfirm = $state("");
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	const detailsDirty = $derived(
		name.trim() !== collection.name ||
			description.trim() !== (collection.description ?? "") ||
			visibility !== collection.visibility,
	);
	const canConfirmDelete = $derived(canDelete && deleteConfirm.trim() === collection.name);
	const updatedLabel = $derived(formatWorkspaceRelativeTime(collection.updatedAt));

	async function loadModels(collectionId: string) {
		modelsLoading = true;
		modelsError = null;
		try {
			const data = await fetchCollectionEvalModels(orgId, collectionId);
			if (collectionId !== collection._id) return;
			entries = data.entries ?? [];
			unresolved = data.unresolvedInferenceIds;
			shareUrl = data.collection.shareToken
				? `${window.location.origin}/app/collections/shared/${data.collection.shareToken}`
				: null;
		} catch (err) {
			if (collectionId !== collection._id) return;
			entries = [];
			unresolved = [];
			modelsError = err instanceof Error ? err.message : "Failed to load models";
		} finally {
			if (collectionId === collection._id) modelsLoading = false;
		}
	}

	$effect(() => {
		const id = collection._id;
		if (id === boundId) return;
		boundId = id;
		name = collection.name;
		description = collection.description ?? "";
		visibility = collection.visibility;
		deleteConfirm = "";
		detailsError = null;
		detailsSaved = false;
		shareError = null;
		shareMessage = null;
		deleteError = null;
		void loadModels(id);
	});

	function keepContext(updated: ModelCollectionSummary): ModelCollectionSummary {
		return {
			...collection,
			...updated,
			creator: updated.creator ?? collection.creator,
			teamName: updated.teamName ?? collection.teamName,
		};
	}

	async function saveDetails(event: Event) {
		event.preventDefault();
		if (!canUpdate || !detailsDirty || savingDetails) return;
		const trimmed = name.trim();
		if (!trimmed) {
			detailsError = "Name is required";
			return;
		}
		savingDetails = true;
		detailsError = null;
		detailsSaved = false;
		try {
			const updated = keepContext(
				await updateModelCollection(orgId, collection._id, {
					name: trimmed,
					description: description.trim(),
					visibility,
				}),
			);
			name = updated.name;
			description = updated.description ?? "";
			visibility = updated.visibility;
			detailsSaved = true;
			onsaved?.(updated);
		} catch (err) {
			detailsError = err instanceof Error ? err.message : "Failed to save changes";
		} finally {
			savingDetails = false;
		}
	}

	async function removeModel(entry: CollectionModelEntry) {
		if (!canUpdate || removingId) return;
		removingId = entry.inferenceId;
		modelsError = null;
		try {
			const updated = keepContext(
				await updateModelCollection(orgId, collection._id, {
					removeInferenceIds: [entry.inferenceId],
					removeModelIds: entry.catalogModelId ? [entry.catalogModelId] : undefined,
				}),
			);
			onsaved?.(updated);
			await loadModels(collection._id);
		} catch (err) {
			modelsError = err instanceof Error ? err.message : "Failed to remove model";
		} finally {
			removingId = null;
		}
	}

	async function copyShareLink() {
		if (sharing) return;
		sharing = true;
		shareError = null;
		shareMessage = null;
		try {
			const result = await createCollectionShareLink(orgId, collection._id);
			shareUrl = result.shareUrl;
			await navigator.clipboard.writeText(result.shareUrl);
			shareMessage = "Share link copied.";
			onsaved?.(keepContext(result.collection));
		} catch (err) {
			shareError = err instanceof Error ? err.message : "Failed to create share link";
		} finally {
			sharing = false;
		}
	}

	async function confirmDelete() {
		if (!canConfirmDelete || deleting) return;
		deleting = true;
		deleteError = null;
		try {
			await deleteModelCollection(orgId, collection._id);
			ondeleted?.(collection._id);
		} catch (err) {
			deleteError = err instanceof Error ? err.message : "Failed to delete collection";
			deleting = false;
		}
	}
</script>

<div class="space-y-6">
	<div class="card p-5 sm:p-6">
		{#if updatedLabel}
			<p class="text-xs text-slate-500 dark:text-slate-400">Updated {updatedLabel}</p>
		{/if}
		<h2 class="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{collection.name}</h2>
		{#if collection.description}
			<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">{collection.description}</p>
		{:else}
			<p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
				A named list of registry models for evaluations or application work.
			</p>
		{/if}
		<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
			{collection.inferenceIds.length}
			{collection.inferenceIds.length === 1 ? "model" : "models"}
			· {collectionTeamLabel(collection)}
			· {collectionOwnerLabel(collection)}
		</p>
	</div>

	<div class="grid gap-6 lg:grid-cols-2">
		<section class="card p-5">
			<h3 class="mb-1 text-base font-semibold text-slate-900 dark:text-white">Collection details</h3>
			{#if canUpdate}
				<p class="mb-1 text-sm text-slate-500 dark:text-slate-400">
					Update the name, description, and who can see this collection.
				</p>
			{/if}
			<p class="mb-4 text-sm text-slate-500 dark:text-slate-400">
				Created by {collectionOwnerLabel(collection)}.
			</p>
			<form class="space-y-4" onsubmit={saveDetails}>
				<div>
					<label for="col-name" class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
						Name
					</label>
					<input
						id="col-name"
						type="text"
						class="form-input w-full text-sm"
						bind:value={name}
						maxlength={120}
						disabled={savingDetails || !canUpdate}
					/>
				</div>
				<div>
					<label for="col-description" class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
						Description
					</label>
					<textarea
						id="col-description"
						class="form-input min-h-20 w-full resize-y text-sm"
						bind:value={description}
						maxlength={500}
						placeholder="Add a short description"
						disabled={savingDetails || !canUpdate}
					></textarea>
				</div>
				<div>
					<label for="col-visibility" class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
						Sharing
					</label>
					<select
						id="col-visibility"
						class="form-input w-full text-sm"
						bind:value={visibility}
						disabled={savingDetails || !canUpdate}
					>
						<option value="team">Team</option>
						<option value="org">Organization</option>
						<option value="private">Private</option>
					</select>
				</div>
				{#if detailsError}
					<p class="text-sm text-danger" role="alert">{detailsError}</p>
				{:else if detailsSaved}
					<p class="text-sm text-emerald-600 dark:text-emerald-400">Changes saved.</p>
				{/if}
				{#if canUpdate}
					<div class="flex justify-end">
						<button
							type="submit"
							class="btn btn--primary text-sm"
							disabled={savingDetails || !detailsDirty || !name.trim()}
						>
							{savingDetails ? "Saving…" : "Save changes"}
						</button>
					</div>
				{/if}
			</form>
		</section>

		<section class="card p-5">
			<h3 class="mb-1 text-base font-semibold text-slate-900 dark:text-white">Share and use</h3>
			<p class="mb-4 text-sm text-slate-500 dark:text-slate-400">
				Add models from the registry, start an evaluation, or share this list.
			</p>
			<div class="flex flex-wrap gap-2">
				<a href={REGISTRY_ROUTES.hub} class="btn btn--secondary text-sm">Add models from registry</a>
				<a href={`/app/collections/${collection._id}/evaluate`} class="btn btn--secondary text-sm">
					Evaluate
				</a>
				<button type="button" class="btn btn--secondary text-sm" disabled={sharing} onclick={copyShareLink}>
					{sharing ? "Copying…" : "Copy share link"}
				</button>
				<button
					type="button"
					class="btn btn--ghost text-sm"
					onclick={() => {
						window.location.href = collectionExportUrl(orgId, collection._id);
					}}
				>
					Export JSON
				</button>
			</div>
			{#if shareError}
				<p class="mt-3 text-sm text-danger" role="alert">{shareError}</p>
			{:else if shareMessage}
				<p class="mt-3 text-sm text-emerald-600 dark:text-emerald-400">{shareMessage}</p>
			{/if}
			{#if shareUrl}
				<p class="mt-3 break-all text-xs text-slate-500 dark:text-slate-400">
					Share link: <a href={shareUrl} class="text-primary hover:underline">{shareUrl}</a>
				</p>
			{/if}
		</section>

		<section class="card p-5 lg:col-span-2">
			<h3 class="mb-3 text-base font-semibold text-slate-900 dark:text-white">
				Models ({collection.inferenceIds.length})
			</h3>
			{#if modelsError}
				<p class="mb-3 text-sm text-danger" role="alert">{modelsError}</p>
			{/if}
			{#if modelsLoading && entries.length === 0}
				<p class="text-sm text-slate-500">Loading models…</p>
			{:else if collection.inferenceIds.length === 0}
				<p class="text-sm text-slate-500 dark:text-slate-400">
					No models in this collection.
					<a href={REGISTRY_ROUTES.hub} class="text-primary hover:underline">Browse the registry</a>
					to add some.
				</p>
			{:else}
				<ul class="space-y-2">
					{#each entries as entry (entry.inferenceId)}
						<li class="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm dark:bg-gray-900">
							<div class="min-w-0">
								<a
									href={`/app/registry/${entry.inferenceId.split("/").map(encodeURIComponent).join("/")}`}
									class="block truncate font-medium text-slate-800 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300"
								>
									{entry.displayName ?? entry.inferenceId}
								</a>
								<p class="truncate text-xs text-slate-500">
									{entry.providerName ?? "Inference catalog"} · {entry.inferenceId}
								</p>
							</div>
							{#if canUpdate}
								<button
									type="button"
									class="btn btn--ghost shrink-0 text-xs"
									disabled={removingId !== null}
									onclick={() => removeModel(entry)}
								>
									{removingId === entry.inferenceId ? "Removing…" : "Remove"}
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if unresolved.length > 0}
				<p class="mt-3 text-xs text-amber-700 dark:text-amber-400">
					{unresolved.length} model(s) are not linked to the evaluation catalog yet and cannot be used in
					evaluations until matched.
				</p>
			{/if}
		</section>

		{#if canDelete}
			<section class="card border border-red-200 p-5 lg:col-span-2 dark:border-red-900/50">
				<h3 class="mb-1 text-base font-semibold text-red-700 dark:text-red-400">Delete collection</h3>
				<p class="mb-4 text-sm text-slate-500 dark:text-slate-400">
					Permanently delete this collection. Models stay in the registry. This cannot be undone.
				</p>
				<label for="col-delete-confirm" class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
					Type <span class="font-semibold">{collection.name}</span> to confirm
				</label>
				<input
					id="col-delete-confirm"
					type="text"
					class="form-input mb-3 w-full text-sm"
					bind:value={deleteConfirm}
					autocomplete="off"
					disabled={deleting}
				/>
				{#if deleteError}
					<p class="mb-3 text-sm text-danger" role="alert">{deleteError}</p>
				{/if}
				<button
					type="button"
					class="btn btn--danger text-sm"
					disabled={!canConfirmDelete || deleting}
					onclick={confirmDelete}
				>
					{deleting ? "Deleting…" : "Delete collection"}
				</button>
			</section>
		{/if}
	</div>
</div>
