<script lang="ts">
	import EvaluationWizard from "../evaluations/EvaluationWizard.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { fetchCollectionEvalModels } from "../../lib/registry/model-collection-api";
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		collectionId: string;
		teams: Team[];
		canCreateDataset?: boolean;
		activeTeamId?: string;
	}

	let {
		orgId,
		collectionId,
		teams,
		canCreateDataset = false,
		activeTeamId,
	}: Props = $props();

	let initialModelIds = $state<string[]>([]);
	let initialTeamId = $state<string | undefined>(activeTeamId);
	let collectionName = $state("");
	let loadError = $state<string | null>(null);
	let ready = $state(false);

	async function load() {
		ready = false;
		loadError = null;
		try {
			const data = await fetchCollectionEvalModels(orgId, collectionId);
			collectionName = data.collection.name;
			initialModelIds = data.modelIds;
			if (data.collection.teamId && teams.some((t) => t._id === data.collection.teamId)) {
				initialTeamId = data.collection.teamId ?? activeTeamId;
			}
			if (data.modelIds.length === 0) {
				loadError =
					"No models in this collection are linked to the evaluation catalog yet. Add matched models from the registry.";
			}
		} catch (err) {
			loadError = err instanceof Error ? err.message : "Failed to load collection";
		} finally {
			ready = true;
		}
	}

	function cancel() {
		window.location.href = REGISTRY_ROUTES.collections();
	}

	function complete() {
		window.location.href = FIND_ROUTES.hubWithFilter("all");
	}

	$effect(() => {
		void load();
	});
</script>

<div class="border-b border-slate-200 dark:border-gray-800 bg-slate-50/80 dark:bg-gray-900/40">
	<div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Evaluating models from collection
			{#if collectionName}
				<strong class="text-slate-900 dark:text-white">{collectionName}</strong>
			{/if}
		</p>
		<a href={REGISTRY_ROUTES.collections()} class="text-sm text-primary hover:underline">← Model Collections</a>
	</div>
</div>

{#if loadError}
	<div class="max-w-5xl mx-auto px-4 py-8">
		<div class="card p-6 text-center">
			<p class="text-sm text-danger mb-4">{loadError}</p>
			<a href={REGISTRY_ROUTES.collections()} class="btn btn--secondary text-sm">Back to Model Collections</a>
		</div>
	</div>
{:else if ready}
	<EvaluationWizard
		{orgId}
		{teams}
		{canCreateDataset}
		initialTeamId={initialTeamId ?? null}
		initialModelIds={initialModelIds}
		initialCollectionId={collectionId}
		oncomplete={complete}
		oncancel={cancel}
	/>
{/if}
