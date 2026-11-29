<script lang="ts">
	import { FIND_ROUTES, type ScenarioWorkspace } from "../../lib/find";
	import { listWorkspaceBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";

	interface Props {
		orgId: string;
		workspace: ScenarioWorkspace;
		embedded?: boolean;
	}

	let { orgId, workspace, embedded = false }: Props = $props();

	let benchmarkCount = $state(0);
	let loadingEvals = $state(false);

	async function loadBenchmarks() {
		loadingEvals = true;
		try {
			const benchmarks = await listWorkspaceBenchmarks(orgId, workspace._id);
			benchmarkCount = benchmarks.length;
		} catch {
			benchmarkCount = 0;
		} finally {
			loadingEvals = false;
		}
	}

	$effect(() => {
		void loadBenchmarks();
	});
</script>

<nav
	class="flex flex-wrap items-stretch gap-2 text-xs {embedded ? '' : 'mb-6'}"
	aria-label="Workspace links"
>
	<a
		href={FIND_ROUTES.workspaceBenchmarks(workspace._id)}
		class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900/50 px-3 py-2 hover:border-primary/40"
	>
		<span class="font-medium text-slate-700 dark:text-slate-200">Benchmarks</span>
		<span class="text-slate-500 tabular-nums">
			{loadingEvals ? "…" : benchmarkCount}
		</span>
	</a>
</nav>
