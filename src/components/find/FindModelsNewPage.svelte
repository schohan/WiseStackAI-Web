<script lang="ts">
	import FindModelsShell from "./FindModelsShell.svelte";
	import ScenarioPicker from "./ScenarioPicker.svelte";
	import WorkspaceFlowFrame from "./WorkspaceFlowFrame.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import type { EvaluationScenarioSummary } from "../../lib/find";
	import { createScenarioWorkspace } from "../../lib/find/workspace-api";

	interface Props {
		orgId: string;
		initialScenarioId?: string;
		activeTeamId: string;
	}

	let { orgId, initialScenarioId, activeTeamId }: Props = $props();

	let submitting = $state(false);
	let error = $state<string | null>(null);

	async function onScenarioSelected(scenario: EvaluationScenarioSummary, workspaceName: string) {
		const name = workspaceName.trim();
		if (!name) {
			error = "Enter a workspace name before continuing.";
			return;
		}

		submitting = true;
		error = null;
		try {
			const workspace = await createScenarioWorkspace(orgId, scenario, {
				teamId: activeTeamId,
				name,
			});
			window.location.href = FIND_ROUTES.candidates(workspace._id);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to start scenario";
			submitting = false;
		}
	}
</script>

<FindModelsShell {orgId} mode="new" {activeTeamId}>
	<WorkspaceFlowFrame {orgId} {activeTeamId}>
		<div class="min-w-0">
			{#if error}
				<div
					class="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 mb-5"
					role="alert"
				>
					<p class="text-sm text-danger">{error}</p>
				</div>
			{/if}

			{#if submitting}
				<div
					class="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 px-6 py-16 text-center"
					aria-live="polite"
					aria-busy="true"
				>
					<div
						class="mx-auto mb-4 h-10 w-10 rounded-full border-2 border-primary border-t-transparent animate-spin"
						aria-hidden="true"
					></div>
					<p class="text-sm font-medium text-slate-900 dark:text-white">Creating your workspace…</p>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
						We'll take you to matching models in a moment.
					</p>
				</div>
			{:else}
				<ScenarioPicker {orgId} {initialScenarioId} onselect={onScenarioSelected} />
			{/if}
		</div>
	</WorkspaceFlowFrame>
</FindModelsShell>
