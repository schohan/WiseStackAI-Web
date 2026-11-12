<script lang="ts">
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import {
		createCollectionShareLink,
		fetchCollectionByShareToken,
		collectionExportUrl,
		type CollectionEvalModelsResponse,
	} from "../../lib/registry/model-collection-api";

	interface Props {
		orgId: string;
		shareToken: string;
	}

	let { orgId, shareToken }: Props = $props();

	let data = $state<CollectionEvalModelsResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let copied = $state(false);

	async function load() {
		loading = true;
		error = null;
		try {
			data = await fetchCollectionByShareToken(orgId, shareToken);
		} catch (err) {
			error = err instanceof Error ? err.message : "Collection not found";
		} finally {
			loading = false;
		}
	}

	async function copyLink() {
		if (!data?.collection._id) return;
		try {
			const result = await createCollectionShareLink(orgId, data.collection._id);
			await navigator.clipboard.writeText(result.shareUrl);
			copied = true;
		} catch {
			await navigator.clipboard.writeText(window.location.href);
			copied = true;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
	{#if loading}
		<p class="text-sm text-slate-500">Loading shared collection…</p>
	{:else if error || !data}
		<div class="card p-6 text-center">
			<p class="text-sm text-danger">{error ?? "Not found"}</p>
			<a href={REGISTRY_ROUTES.collections()} class="btn btn--secondary text-sm mt-4 inline-flex">Model Collections</a>
		</div>
	{:else}
		<div class="mb-6">
			<p class="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">Shared collection</p>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">{data.collection.name}</h1>
			{#if data.collection.description}
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-2">{data.collection.description}</p>
			{/if}
			<p class="text-xs text-slate-500 mt-2">
				{data.collection.inferenceIds.length} models · {data.collection.visibility} visibility
			</p>
		</div>

		<div class="flex flex-wrap gap-2 mb-6">
			<a href="/app/workspaces" class="btn btn--primary text-sm">
				Use in workspace model selection
			</a>
			<a href={REGISTRY_ROUTES.collections()} class="btn btn--secondary text-sm">Model Collections</a>
			<button type="button" class="btn btn--ghost text-sm" onclick={copyLink}>
				{copied ? "Link copied" : "Copy link"}
			</button>
			<a
				href={collectionExportUrl(orgId, data.collection._id)}
				class="btn btn--ghost text-sm"
				download
			>
				Export JSON
			</a>
		</div>

		<div class="card p-5">
			<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-3">Models</h2>
			<ul class="space-y-2">
				{#each data.collection.inferenceIds as inferenceId (inferenceId)}
					{@const model = data.models.find((m) => m.identifier === inferenceId)}
					<li class="rounded-md bg-slate-50 dark:bg-gray-900 px-3 py-2 text-sm">
						<p class="font-medium text-slate-800 dark:text-slate-200">
							{model?.displayName ?? inferenceId}
						</p>
						<p class="text-xs text-slate-500">
							{model?.providerName ?? "—"} · {inferenceId}
						</p>
					</li>
				{/each}
			</ul>
			{#if data.unresolvedInferenceIds.length > 0}
				<p class="text-xs text-amber-700 dark:text-amber-400 mt-3">
					{data.unresolvedInferenceIds.length} model(s) are not yet linked for evaluations.
				</p>
			{/if}
		</div>
	{/if}
</div>
