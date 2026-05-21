<script lang="ts">
	import ScenarioPicker from "./ScenarioPicker.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { ensureWorkspaceForScenario } from "../../lib/find/workspace-api";
	import type { EvaluationScenarioSummary } from "../../lib/find";

	interface Props {
		orgId: string;
		initialScenarioId?: string;
	}

	let { orgId, initialScenarioId }: Props = $props();

	let startingScenario = $state(false);
	let startError = $state<string | null>(null);

	async function onScenarioSelected(scenario: EvaluationScenarioSummary) {
		startingScenario = true;
		startError = null;
		try {
			const { workspace } = await ensureWorkspaceForScenario(orgId, scenario);
			window.location.href = FIND_ROUTES.candidates(workspace._id);
		} catch (err) {
			startError = err instanceof Error ? err.message : "Failed to start scenario";
			startingScenario = false;
		}
	}
</script>

<div class="card p-5">
	<h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Scenario catalog</h2>
	<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
		Select an application scenario to create a workspace and see matching models from the registry.
	</p>
	{#if startError}
		<div class="mb-4 rounded-md border border-danger/30 bg-danger/5 p-3">
			<p class="text-sm text-danger">{startError}</p>
		</div>
	{/if}
	{#if startingScenario}
		<div class="py-8 text-center">
			<p class="text-sm text-slate-600 dark:text-slate-400">Creating your workspace…</p>
		</div>
	{:else}
		<ScenarioPicker {orgId} {initialScenarioId} onselect={onScenarioSelected} />
	{/if}
</div>
