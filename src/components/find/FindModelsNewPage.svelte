<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import JourneyStepper from "./JourneyStepper.svelte";
	import ScenarioPicker from "./ScenarioPicker.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import type { EvaluationScenarioSummary } from "../../lib/find";
	import { ensureWorkspaceForScenario } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		initialScenarioId?: string;
		activeTeamId: string;
	}

	let { orgId, initialScenarioId, activeTeamId }: Props = $props();

	let submitting = $state(false);
	let error = $state<string | null>(null);

	async function onScenarioSelected(scenario: EvaluationScenarioSummary) {
		submitting = true;
		error = null;
		try {
			const { workspace } = await ensureWorkspaceForScenario(orgId, scenario, {
				teamId: activeTeamId,
			});
			window.location.href = FIND_ROUTES.candidates(workspace._id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start scenario";
			submitting = false;
		}
	}
</script>

<FindModelsShell {orgId} mode="new" {activeTeamId}>
	<JourneyStepper currentStep="scenario" />

	{#if error}
		<div class="card p-4 mb-4 border-danger/30 bg-danger/5">
			<p class="text-sm text-danger">{error}</p>
		</div>
	{/if}

	<div class="card p-5">
		{#if submitting}
			<div class="py-8 text-center">
				<p class="text-sm text-slate-600 dark:text-slate-400">Creating your workspace…</p>
			</div>
		{:else}
			<ScenarioPicker {orgId} {initialScenarioId} onselect={onScenarioSelected} />
		{/if}
	</div>
</FindModelsShell>
