<script lang="ts">
	import { FIND_ROUTES, type WorkspaceDetailTab } from "../../lib/find";

	interface Props {
		workspaceId: string;
		activeTab: WorkspaceDetailTab;
		orgId?: string;
		showTrials?: boolean;
	}

	let { workspaceId, activeTab, orgId, showTrials = false }: Props = $props();

	let trialsVisible = $state(false);

	$effect(() => {
		if (showTrials) {
			trialsVisible = true;
			return;
		}
		if (!orgId) {
			trialsVisible = false;
			return;
		}
		let cancelled = false;
		void fetch(`/api/orgs/${orgId}/trials/access`)
			.then((res) => (res.ok ? res.json() : null))
			.then((data: { enabled?: boolean; canRead?: boolean } | null) => {
				if (cancelled || !data) return;
				trialsVisible = Boolean(data.enabled && data.canRead);
			})
			.catch(() => {
				/* keep hidden */
			});
		return () => {
			cancelled = true;
		};
	});

	const tabs = $derived.by(() => {
		const items: { id: WorkspaceDetailTab; label: string }[] = [
			{ id: "overview", label: "Overview" },
			{ id: "evaluations", label: "Evaluations" },
		];
		if (trialsVisible) items.push({ id: "trials", label: "Trials" });
		items.push(
			{ id: "datasets", label: "Datasets" },
			{ id: "decisions", label: "Decisions" },
			{ id: "settings", label: "Settings" },
		);
		return items;
	});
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
