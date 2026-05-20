<script lang="ts">
	import { getWorkspaceProgress, progressStageClass } from "../../lib/find";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		workspace: ScenarioWorkspace;
		scenarioTitle?: string;
		subtitle?: string;
	}

	let { workspace, scenarioTitle, subtitle }: Props = $props();

	const progress = $derived(getWorkspaceProgress(workspace));
</script>

<header class="mb-6">
	<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
		<div>
			<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
				Scenario workspace
			</p>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
				{scenarioTitle ?? workspace.name}
			</h1>
			{#if subtitle}
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">{subtitle}</p>
			{:else if workspace.description}
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
					{workspace.description}
				</p>
			{/if}
		</div>
		<span class="badge text-xs shrink-0 {progressStageClass(progress.stage)}">
			{progress.label}
		</span>
	</div>
</header>
