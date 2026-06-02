<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import {
		listWorkspaces,
		updateWorkspaceModelSelection,
		type ScenarioWorkspace,
	} from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		/** Org model registry `_id` (from catalog match / evaluations). */
		catalogModelId?: string;
		modelName?: string;
		/** Pre-select workspace (e.g. from `?workspaceId=` when opened from candidates). */
		workspaceId?: string;
		activeTeamId?: string;
		compact?: boolean;
	}

	let {
		orgId,
		catalogModelId = "",
		modelName = "This model",
		workspaceId: initialWorkspaceId = "",
		activeTeamId,
		compact = false,
	}: Props = $props();

	let workspaces = $state<ScenarioWorkspace[]>([]);
	let selectedWorkspaceId = $state("");
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);

	const canAdd = $derived(Boolean(catalogModelId?.trim()));

	$effect(() => {
		selectedWorkspaceId = initialWorkspaceId;
	});

	async function loadWorkspaces() {
		if (!activeTeamId) {
			workspaces = [];
			loading = false;
			return;
		}
		loading = true;
		error = null;
		try {
			workspaces = await listWorkspaces(orgId, activeTeamId);
			if (!selectedWorkspaceId && workspaces.length === 1) {
				selectedWorkspaceId = workspaces[0]._id;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load scenarios";
		} finally {
			loading = false;
		}
	}

	async function addToModelSelection() {
		if (!catalogModelId || !selectedWorkspaceId || saving) return;
		saving = true;
		error = null;
		success = null;
		try {
			const ws = workspaces.find((w) => w._id === selectedWorkspaceId);
			const existing = ws?.shortlistedModelIds ?? [];
			if (existing.includes(catalogModelId)) {
				success = `Already selected for ${ws?.name ?? "this scenario"}.`;
				return;
			}
			const updated = await updateWorkspaceModelSelection(orgId, selectedWorkspaceId, [
				...existing,
				catalogModelId,
			]);
			const idx = workspaces.findIndex((w) => w._id === selectedWorkspaceId);
			if (idx >= 0) {
				workspaces = workspaces.map((w, i) =>
					i === idx
						? { ...w, shortlistedModelIds: updated.shortlistedModelIds }
						: w,
				);
			}
			success = `Added to ${updated.name} model selection.`;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save model selection";
		} finally {
			saving = false;
		}
	}

	$effect(() => {
		loadWorkspaces();
	});
</script>

<div
	class="card {compact ? 'p-4' : 'p-5'} border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/40"
>
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white mb-1">
		Add to workspace model selection
	</h2>
	<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
		Save <strong class="font-medium text-slate-800 dark:text-slate-200">{modelName}</strong> to a
		workspace, then evaluate with your golden dataset.
	</p>

	{#if !canAdd}
		<p class="text-sm text-slate-500 dark:text-slate-400">
			This catalog entry is not linked to an org registry model yet, so it cannot be added to a
			workspace selection.
		</p>
		<a href={FIND_ROUTES.hub} class="text-sm text-primary mt-2 inline-block hover:underline">
			Start Find models →
		</a>
	{:else if loading}
		<p class="text-sm text-slate-500">Loading your scenarios…</p>
	{:else if workspaces.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400 mb-3">
			Create a scenario workspace first, then add models from the registry.
		</p>
		<a href={FIND_ROUTES.new} class="btn btn--primary text-sm">Choose a scenario</a>
	{:else}
		<div class="flex flex-col sm:flex-row gap-2 sm:items-end">
			<div class="form-group flex-1 mb-0">
				<label for="model-selection-workspace" class="form-label text-xs">Scenario workspace</label>
				<select
					id="model-selection-workspace"
					class="form-input text-sm"
					bind:value={selectedWorkspaceId}
					disabled={saving}
				>
					<option value="">Select scenario</option>
					{#each workspaces as ws (ws._id)}
						<option value={ws._id}>{ws.name}</option>
					{/each}
				</select>
			</div>
			<button
				type="button"
				class="btn btn--primary text-sm shrink-0"
				disabled={!selectedWorkspaceId || saving}
				onclick={addToModelSelection}
			>
				{saving ? "Adding…" : "Add to selection"}
			</button>
		</div>
		{#if selectedWorkspaceId}
			<a
				href={FIND_ROUTES.candidates(selectedWorkspaceId)}
				class="text-xs text-primary mt-2 inline-block hover:underline"
			>
				Open model selection for this scenario →
			</a>
		{/if}
	{/if}

	{#if success}
		<p class="text-sm text-emerald-700 dark:text-emerald-400 mt-2" role="status">{success}</p>
	{/if}
	{#if error}
		<p class="text-sm text-danger mt-2" role="alert">{error}</p>
	{/if}
</div>
