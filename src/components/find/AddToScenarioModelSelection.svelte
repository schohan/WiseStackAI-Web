<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listProjects } from "../../lib/find/project-api";
	import type { Project } from "../../lib/find/types";
	import {
		listProjectBenchmarks,
		updateBenchmarkModelSelection,
	} from "../../lib/features/benchmarks/ui/benchmark-api";

	interface Props {
		orgId: string;
		catalogModelId?: string;
		modelName?: string;
		projectId?: string;
		activeTeamId?: string;
		compact?: boolean;
	}

	let {
		orgId,
		catalogModelId = "",
		modelName = "This model",
		projectId: initialProjectId = "",
		activeTeamId,
		compact = false,
	}: Props = $props();

	let projects = $state<Project[]>([]);
	let selectedProjectId = $state("");
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);

	const canAdd = $derived(Boolean(catalogModelId?.trim()));

	$effect(() => {
		selectedProjectId = initialProjectId;
	});

	async function loadProjects() {
		if (!activeTeamId) {
			projects = [];
			loading = false;
			return;
		}
		loading = true;
		error = null;
		try {
			projects = await listProjects(orgId, activeTeamId);
			if (!selectedProjectId && projects.length === 1) {
				selectedProjectId = projects[0]._id;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load projects";
		} finally {
			loading = false;
		}
	}

	async function addToModelSelection() {
		if (!catalogModelId || !selectedProjectId || saving) return;
		saving = true;
		error = null;
		success = null;
		try {
			const evals = (await listProjectBenchmarks(orgId, selectedProjectId)).filter((benchmark) => benchmark.kind !== "decision");
			const target =
				evals.find((e) => e.status === "draft") ?? evals[0];
			if (!target) {
				error = "Create a benchmark in this project first.";
				return;
			}
			const existing = target.shortlistedModelIds ?? [];
			if (existing.includes(catalogModelId)) {
				success = `Already selected for ${target.name}.`;
				return;
			}
			await updateBenchmarkModelSelection(orgId, target._id, [
				...existing,
				catalogModelId,
			]);
			success = `Added to ${target.name} model selection.`;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save model selection";
		} finally {
			saving = false;
		}
	}

	$effect(() => {
		loadProjects();
	});
</script>

<div
	class="card {compact ? 'p-4' : 'p-5'} border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-900/40"
>
	<h3 class="text-sm font-semibold text-slate-900 dark:text-white mb-1">
		Add {modelName} to a project benchmark
	</h3>
	<p class="text-xs text-slate-500 dark:text-slate-400 mb-4">
		Model shortlists live on benchmarks inside a project.
	</p>

	{#if !canAdd}
		<p class="text-xs text-slate-500">Select a catalog model first.</p>
	{:else if loading}
		<p class="text-xs text-slate-500">Loading projects…</p>
	{:else if projects.length === 0}
		<p class="text-xs text-slate-500">
			No projects yet.
			<a href={FIND_ROUTES.new} class="text-primary hover:underline">Create one</a>.
		</p>
	{:else}
		<label class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
			Project
		</label>
		<select
			class="w-full rounded-lg border border-slate-200 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm mb-3"
			bind:value={selectedProjectId}
			disabled={saving}
		>
			<option value="">Choose project…</option>
			{#each projects as ws (ws._id)}
				<option value={ws._id}>{ws.name}</option>
			{/each}
		</select>

		{#if error}
			<p class="text-xs text-danger mb-2" role="alert">{error}</p>
		{/if}
		{#if success}
			<p class="text-xs text-emerald-600 dark:text-emerald-400 mb-2">{success}</p>
		{/if}

		<button aria-busy={saving}
			type="button"
			class="text-sm font-medium text-primary hover:underline disabled:opacity-50"
			disabled={!selectedProjectId || saving}
			onclick={addToModelSelection}
		>
			{saving ? "Saving…" : "Add to model selection"}
		</button>
	{/if}
</div>
