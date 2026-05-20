<script lang="ts">
	import JourneyStepper from "./JourneyStepper.svelte";
	import ScenarioPicker from "./ScenarioPicker.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import type { EvaluationScenarioSummary } from "../../lib/find";
	import { ensureWorkspaceForScenario } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		initialScenarioId?: string;
	}

	let { orgId, initialScenarioId }: Props = $props();

	let submitting = $state(false);
	let error = $state<string | null>(null);

	async function onScenarioSelected(scenario: EvaluationScenarioSummary) {
		submitting = true;
		error = null;
		try {
			const { workspace } = await ensureWorkspaceForScenario(orgId, scenario);
			window.location.href = FIND_ROUTES.candidates(workspace._id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start scenario";
			submitting = false;
		}
	}
</script>

<div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<JourneyStepper currentStep="scenario" />

	<div class="mb-6">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">What are you building?</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
			Select an application scenario to filter models that fit your use case.
		</p>
	</div>

	{#if error}
		<div class="card p-4 mb-4 border-danger/30 bg-danger/5">
			<p class="text-sm text-danger">{error}</p>
		</div>
	{/if}

	{#if submitting}
		<div class="card p-8 text-center">
			<p class="text-sm text-slate-600 dark:text-slate-400">Preparing your scenario workspace…</p>
		</div>
	{:else}
		<ScenarioPicker
			{orgId}
			{initialScenarioId}
			onselect={onScenarioSelected}
		/>
	{/if}
</div>
