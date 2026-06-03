<script lang="ts">
	import {
		FIND_ROUTES,
		evaluationsHref,
		getWorkspaceProgress,
		type ScenarioWorkspace,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		workspace: ScenarioWorkspace;
		/** When true, omit outer margin (e.g. embedded in a preview card). */
		embedded?: boolean;
	}

	let { orgId, workspace, embedded = false }: Props = $props();

	let evaluationCount = $state<number | null>(null);
	let loadingEvals = $state(false);

	const progress = $derived(getWorkspaceProgress(workspace));
	const selectedModelCount = $derived(workspace.shortlistedModelIds?.length ?? 0);
	const hasSavedModel = $derived(Boolean(workspace.validatedSelection));
	const isMonitoring = $derived(Boolean(workspace.driftWatch?.enabled && hasSavedModel));

	async function loadEvaluationCount() {
		loadingEvals = true;
		try {
			const res = await fetch(
				`/api/orgs/${orgId}/evaluations?presetId=${encodeURIComponent(workspace._id)}`,
			);
			if (res.ok) {
				const data = (await res.json()) as { evaluations: unknown[] };
				evaluationCount = data.evaluations?.length ?? 0;
			}
		} catch {
			evaluationCount = null;
		} finally {
			loadingEvals = false;
		}
	}

	$effect(() => {
		void loadEvaluationCount();
	});
</script>

<nav
	class="flex flex-wrap items-stretch gap-2 text-xs {embedded ? '' : 'mb-6'}"
	aria-label="Workspace progress links"
>
	<a
		href={FIND_ROUTES.candidates(workspace._id)}
		class="flex-1 min-w-[8rem] rounded-lg border px-3 py-2 transition-colors
			{progress.stage === 'discovering' || progress.stage === 'models_selected'
			? 'border-primary/40 bg-primary/5 dark:bg-primary/10'
			: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
	>
		<p class="font-medium text-slate-900 dark:text-white">Models</p>
		<p class="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
			{selectedModelCount > 0 ? `${selectedModelCount} selected` : "—"}
		</p>
	</a>

	<a
		href={evaluationsHref(workspace._id)}
		class="flex-1 min-w-[8rem] rounded-lg border px-3 py-2 transition-colors
			{progress.stage === 'evaluated'
			? 'border-primary/40 bg-primary/5 dark:bg-primary/10'
			: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
	>
		<p class="font-medium text-slate-900 dark:text-white">Evaluate</p>
		<p class="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
			{#if loadingEvals}
				…
			{:else if evaluationCount != null && evaluationCount > 0}
				{evaluationCount} run{evaluationCount === 1 ? "" : "s"}
			{:else}
				—
			{/if}
		</p>
	</a>

	{#if workspace.lastEvaluationId}
		<a
			href={FIND_ROUTES.evaluationResults(workspace.lastEvaluationId, workspace._id)}
			class="flex-1 min-w-[8rem] rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800/50"
		>
			<p class="font-medium text-slate-900 dark:text-white">Results</p>
			<p class="text-slate-500 dark:text-slate-400 mt-0.5">View run</p>
		</a>
	{/if}

	<a
		href={FIND_ROUTES.saved(workspace._id)}
		class="flex-1 min-w-[8rem] rounded-lg border px-3 py-2 transition-colors
			{hasSavedModel || isMonitoring
			? 'border-emerald-300/50 bg-emerald-50/50 dark:bg-emerald-950/20'
			: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
	>
		<p class="font-medium text-slate-900 dark:text-white">Saved</p>
		<p class="text-slate-500 dark:text-slate-400 mt-0.5">
			{#if hasSavedModel}
				{workspace.validatedSelection?.tier ?? "—"}{#if isMonitoring}
					· monitoring{/if}
			{:else}
				—
			{/if}
		</p>
	</a>
</nav>
