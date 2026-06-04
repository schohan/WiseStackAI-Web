<script lang="ts">
	import {
		FIND_ROUTES,
		evaluationsHref,
		getWorkspaceProgress,
		type ScenarioWorkspace,
		type WorkspaceEvaluation,
	} from "../../lib/find";
	import { listWorkspaceEvaluations } from "../../lib/find/evaluation-api";

	interface Props {
		orgId: string;
		workspace: ScenarioWorkspace;
		embedded?: boolean;
	}

	let { orgId, workspace, embedded = false }: Props = $props();

	let evaluations = $state<WorkspaceEvaluation[]>([]);
	let loadingEvals = $state(false);

	const progress = $derived(getWorkspaceProgress(workspace, evaluations));

	async function loadEvaluations() {
		loadingEvals = true;
		try {
			evaluations = await listWorkspaceEvaluations(orgId, workspace._id);
		} catch {
			evaluations = [];
		} finally {
			loadingEvals = false;
		}
	}

	$effect(() => {
		void loadEvaluations();
	});
</script>

<nav
	class="flex flex-wrap items-stretch gap-2 text-xs {embedded ? '' : 'mb-6'}"
	aria-label="Workspace progress links"
>
	<a
		href={FIND_ROUTES.workspaceEvaluations(workspace._id)}
		class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/50 px-3 py-2 hover:border-primary/40"
	>
		<span class="font-medium text-slate-700 dark:text-slate-200">Evaluations</span>
		<span class="text-slate-500">
			{loadingEvals ? "…" : evaluations.length}
		</span>
	</a>
	<a
		href={evaluationsHref(workspace._id)}
		class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/50 px-3 py-2 hover:border-primary/40"
	>
		<span class="font-medium text-slate-700 dark:text-slate-200">Stage</span>
		<span class="text-slate-500">{progress.label}</span>
	</a>
</nav>
