<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { getWorkspaceProgress, progressStageClass } from "../../lib/find";
	import { requirementChipsFrom } from "../../lib/find/workspace-requirements";
	import type { ScenarioWorkspace } from "../../lib/find";

	interface Props {
		workspace: ScenarioWorkspace;
		scenarioTitle?: string;
		subtitle?: string;
		/** When true, omit large title — shell breadcrumb carries workspace name. */
		compact?: boolean;
		/** Hide stage badge when JourneyStepper (or another control) already shows step. */
		showStageBadge?: boolean;
	}

	let { workspace, scenarioTitle, subtitle, compact = false, showStageBadge = true }: Props = $props();

	const progress = $derived(getWorkspaceProgress(workspace));
	const chips = $derived(requirementChipsFrom(workspace.requirements));
	const displayName = $derived(scenarioTitle ?? workspace.name);
</script>

<header class="mb-4">
	<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
		<div class="min-w-0">
			{#if !compact}
				<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
					Workspace
				</p>
				<h2 class="text-xl font-semibold text-slate-900 dark:text-white">{displayName}</h2>
			{:else}
				<p class="text-sm font-medium text-slate-900 dark:text-white">{displayName}</p>
			{/if}
			{#if subtitle}
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">{subtitle}</p>
			{:else if workspace.description}
				<p class="text-sm text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
					{workspace.description}
				</p>
			{/if}
			{#if chips.length > 0}
				<div class="flex flex-wrap items-center gap-2 mt-3">
					{#each chips as chip (chip.key)}
						<span class="badge text-xs {chip.className ?? 'bg-slate-100 text-slate-700 dark:bg-gray-700 dark:text-slate-300'}">
							{chip.label}
						</span>
					{/each}
				</div>
			{/if}
			<a
				href={FIND_ROUTES.new}
				class="text-xs text-primary hover:underline font-medium mt-2 inline-block"
			>
				Change scenario
			</a>
		</div>
		{#if showStageBadge}
			<span class="badge text-xs shrink-0 {progressStageClass(progress.stage)}">
				{progress.label}
			</span>
		{/if}
	</div>
</header>
