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
	}

	let { orgId, workspace }: Props = $props();

	let evaluationCount = $state<number | null>(null);
	let loadingEvals = $state(false);

	const progress = $derived(getWorkspaceProgress(workspace));
	const shortlistCount = $derived(workspace.shortlistedModelIds?.length ?? 0);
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
	class="mb-6 flex flex-wrap items-stretch gap-2 text-xs"
	aria-label="Workspace progress links"
>
	<a
		href={FIND_ROUTES.candidates(workspace._id)}
		class="flex-1 min-w-[8rem] rounded-lg border px-3 py-2 transition-colors
			{progress.stage === 'discovering' || progress.stage === 'shortlisted'
			? 'border-primary/40 bg-primary/5 dark:bg-primary/10'
			: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
	>
		<p class="font-medium text-slate-900 dark:text-white">Shortlist</p>
		<p class="text-slate-500 dark:text-slate-400 mt-0.5">
			{shortlistCount > 0 ? `${shortlistCount} model${shortlistCount === 1 ? "" : "s"}` : "Add candidates"}
		</p>
	</a>

	<a
		href={evaluationsHref(workspace._id)}
		class="flex-1 min-w-[8rem] rounded-lg border px-3 py-2 transition-colors
			{progress.stage === 'evaluated'
			? 'border-primary/40 bg-primary/5 dark:bg-primary/10'
			: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
	>
		<p class="font-medium text-slate-900 dark:text-white">Evaluations</p>
		<p class="text-slate-500 dark:text-slate-400 mt-0.5">
			{#if loadingEvals}
				…
			{:else if evaluationCount != null && evaluationCount > 0}
				{evaluationCount} run{evaluationCount === 1 ? "" : "s"}
				{#if workspace.lastEvaluationId}
					· <span class="text-primary">view latest</span>
				{/if}
			{:else}
				Optional proof on your data
			{/if}
		</p>
	</a>

	{#if workspace.lastEvaluationId}
		<a
			href={FIND_ROUTES.evaluationResults(workspace.lastEvaluationId, workspace._id)}
			class="flex-1 min-w-[8rem] rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800/50"
		>
			<p class="font-medium text-slate-900 dark:text-white">Latest results</p>
			<p class="text-slate-500 dark:text-slate-400 mt-0.5">Pick a production model</p>
		</a>
	{/if}

	<a
		href={FIND_ROUTES.saved(workspace._id)}
		class="flex-1 min-w-[8rem] rounded-lg border px-3 py-2 transition-colors
			{hasSavedModel || isMonitoring
			? 'border-emerald-300/50 bg-emerald-50/50 dark:bg-emerald-950/20'
			: 'border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800/50'}"
	>
		<p class="font-medium text-slate-900 dark:text-white">Saved model</p>
		<p class="text-slate-500 dark:text-slate-400 mt-0.5">
			{#if hasSavedModel}
				{workspace.validatedSelection?.tier ?? "Chosen"} tier
				{#if isMonitoring}
					· monitoring on
				{/if}
			{:else}
				After you evaluate
			{/if}
		</p>
	</a>
</nav>
