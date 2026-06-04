<script lang="ts">
	import { FIND_ROUTES, type WorkspaceDetailTab } from "../../lib/find";

	interface Props {
		workspaceId: string;
		activeTab: WorkspaceDetailTab;
	}

	let { workspaceId, activeTab }: Props = $props();

	const tabs: { id: WorkspaceDetailTab; label: string }[] = [
		{ id: "overview", label: "Overview" },
		{ id: "evaluations", label: "Evaluations" },
		{ id: "datasets", label: "Datasets" },
		{ id: "decisions", label: "Decisions" },
		{ id: "settings", label: "Settings" },
	];
</script>

<nav
	class="mb-6 flex flex-wrap gap-1 border-b border-slate-200 dark:border-gray-700"
	aria-label="Workspace sections"
>
	{#each tabs as tab (tab.id)}
		<a
			href={FIND_ROUTES.workspaceDetailTab(workspaceId, tab.id)}
			class="px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors
				{activeTab === tab.id
				? 'border-brand-600 text-brand-700 dark:text-brand-300'
				: 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}"
			aria-current={activeTab === tab.id ? "page" : undefined}
		>
			{tab.label}
		</a>
	{/each}
</nav>
