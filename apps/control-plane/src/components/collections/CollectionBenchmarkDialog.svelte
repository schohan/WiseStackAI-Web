<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { listWorkspaces } from "../../lib/find/workspace-api";
	import { listBenchmarkScenarios } from "../../lib/find/scenario-api";
	import type { ScenarioWorkspace } from "../../lib/find";
	import type { BenchmarkScenarioSummary } from "../../lib/find/types";

	interface Props {
		orgId: string;
		activeTeamId?: string;
		collectionId: string;
		collectionName: string;
		open: boolean;
		onclose: () => void;
	}

	let { orgId, activeTeamId, collectionId, collectionName, open, onclose }: Props = $props();

	let dialog = $state<HTMLDialogElement>();
	let workspaces = $state<ScenarioWorkspace[]>([]);
	let scenarios = $state<BenchmarkScenarioSummary[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let loadedFor = $state<string | null>(null);

	const activeWorkspaces = $derived(
		workspaces
			.filter((workspace) => workspace.status !== "archived")
			.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
	);

	function scenarioTitle(id?: string): string | null {
		return id ? (scenarios.find((scenario) => scenario.id === id)?.title ?? null) : null;
	}

	function benchmarkHref(workspaceId: string): string {
		return FIND_ROUTES.workspaceBenchmarkNew(workspaceId, { collectionId });
	}

	const newWorkspaceHref = $derived(`/app/workspaces/new?${new URLSearchParams({ collectionId })}`);

	async function load() {
		if (!activeTeamId) {
			error = "Choose a team first to see its workspaces.";
			return;
		}
		loading = true;
		error = null;
		try {
			const [list, catalog] = await Promise.all([
				listWorkspaces(orgId, activeTeamId),
				listBenchmarkScenarios(orgId).catch(() => []),
			]);
			workspaces = list;
			scenarios = catalog;
			loadedFor = activeTeamId;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load workspaces";
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) {
			dialog.showModal();
			if (loadedFor !== activeTeamId) void load();
		} else if (!open && dialog.open) {
			dialog.close();
		}
	});
</script>

<dialog
	bind:this={dialog}
	class="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-900/40 dark:border-gray-700 dark:bg-gray-900"
	aria-labelledby="collection-benchmark-title"
	onclose={onclose}
>
	<div class="p-5">
		<h2 id="collection-benchmark-title" class="text-lg font-semibold text-slate-900 dark:text-white">
			Benchmark “{collectionName}”
		</h2>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Benchmarks live in a workspace, which keeps the prompt, results and approval together. Pick one and the
			collection's models are added to a new benchmark there.
		</p>

		<div class="mt-4 max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-gray-700">
			{#if loading}
				<p class="p-4 text-sm text-slate-500 dark:text-slate-400">Loading workspaces…</p>
			{:else if error}
				<p class="p-4 text-sm text-danger" role="alert">{error}</p>
			{:else if activeWorkspaces.length === 0}
				<p class="p-4 text-sm text-slate-600 dark:text-slate-400">No workspaces in this team yet.</p>
			{:else}
				<ul class="divide-y divide-slate-100 dark:divide-gray-800">
					{#each activeWorkspaces as workspace (workspace._id)}
						<li>
							<a
								class="block px-4 py-3 hover:bg-slate-50 dark:hover:bg-gray-800/60"
								href={benchmarkHref(workspace._id)}
							>
								<span class="block text-sm font-medium text-slate-900 dark:text-white">{workspace.name}</span>
								<span class="block text-xs text-slate-500 dark:text-slate-400">
									{scenarioTitle(workspace.scenarioId) ?? "No scenario"}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</div>

		<div class="mt-5 flex items-center justify-between gap-3">
			<a class="btn btn--secondary text-sm" href={newWorkspaceHref}>New workspace</a>
			<button type="button" class="btn btn--ghost text-sm" onclick={() => dialog?.close()}>Cancel</button>
		</div>
	</div>
</dialog>
