<script lang="ts">
	import type { Snippet } from "svelte";
	import WorkspaceFlowExplainer from "./WorkspaceFlowExplainer.svelte";
	import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";
	import { FIND_ROUTES, type FindHubTab } from "../../lib/find";

	interface Props {
		orgId: string;
		workspaceId?: string;
		hubTab?: FindHubTab;
		showHubTabs?: boolean;
		children: Snippet;
	}

	let { orgId, workspaceId, hubTab = "workspaces", showHubTabs = false, children }: Props = $props();

	function tabClass(tab: FindHubTab): string {
		const active = hubTab === tab;
		return `px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
			active
				? "border-primary text-primary"
				: "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
		}`;
	}
</script>

<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<div class="mb-4">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
			{#if showHubTabs && hubTab === "catalog"}
				Choose a scenario
			{:else if showHubTabs}
				Workspaces
			{:else}
				Find models
			{/if}
		</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
			{#if showHubTabs && hubTab === "catalog"}
				Pick an application scenario to create a workspace and discover matching models.
			{:else}
				Shortlist candidates, evaluate on your data, save your production choice, and monitor drift — one
				workspace per scenario.
			{/if}
		</p>
	</div>

	{#if !workspaceId}
		<div class="mb-4 -mt-2 w-full">
			<WorkspaceFlowExplainer iconTrigger />
		</div>
	{/if}

	<div class="grid gap-6 lg:grid-cols-[minmax(11rem,14rem)_minmax(0,1fr)]">
		<div class="lg:sticky lg:top-20 lg:self-start">
			<div class="card p-4">
				<WorkspaceSwitcher {orgId} activeWorkspaceId={workspaceId} />
			</div>
		</div>

		<div class="min-w-0">
			{#if showHubTabs}
				<nav class="border-b border-slate-200 dark:border-gray-700 mb-6" aria-label="Find models sections">
					<div class="flex gap-1">
						<a href={FIND_ROUTES.hubTab("workspaces", { filter: "in_progress" })} class={tabClass("workspaces")}
							>Your workspaces</a
						>
						<a href={FIND_ROUTES.hubTab("catalog")} class={tabClass("catalog")}>Scenario catalog</a>
					</div>
				</nav>
			{/if}

			{@render children()}
		</div>
	</div>
</div>
