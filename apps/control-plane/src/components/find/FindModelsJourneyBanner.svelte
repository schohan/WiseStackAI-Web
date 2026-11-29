<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";

	interface Props {
		workspaceId?: string;
		workspaceName?: string;
	}

	let { workspaceId, workspaceName }: Props = $props();
</script>

{#if workspaceId}
	<nav
		class="text-sm text-slate-500 dark:text-slate-400 mb-4 flex flex-wrap items-center gap-1"
		aria-label="Breadcrumb"
	>
		<a href={FIND_ROUTES.hub} class="hover:text-primary">Workspaces</a>
		<span aria-hidden="true">/</span>
		<a href={FIND_ROUTES.workspaceBenchmarkNew(workspaceId)} class="hover:text-primary truncate max-w-[12rem]">
			{workspaceName ?? "Scenario"}
		</a>
		<span aria-hidden="true">/</span>
		<span class="text-slate-700 dark:text-slate-300">Results</span>
	</nav>
{/if}
