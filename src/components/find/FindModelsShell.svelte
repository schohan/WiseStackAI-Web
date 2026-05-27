<script lang="ts">
	import type { Snippet } from "svelte";
	import WorkspaceFlowExplainer from "./WorkspaceFlowExplainer.svelte";
	import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";
	import { FIND_ROUTES } from "../../lib/find";

	export type WorkspacesShellMode = "hub" | "new" | "workspace";

	interface Props {
		orgId: string;
		workspaceId?: string;
		workspaceName?: string;
		activeTeamId?: string;
		activeTeamName?: string;
		mode?: WorkspacesShellMode;
		children: Snippet;
	}

	let {
		orgId,
		workspaceId,
		workspaceName,
		activeTeamId,
		activeTeamName,
		mode = workspaceId ? "workspace" : "hub",
		children,
	}: Props = $props();

	const pageTitle = $derived(
		mode === "new" ? "Choose a scenario" : mode === "workspace" ? (workspaceName ?? "Workspace") : "Workspaces",
	);

	const pageSubtitle = $derived(
		mode === "new"
			? "Pick an application scenario to create a workspace and discover matching models."
			: mode === "workspace"
				? "Follow the steps below — shortlist, evaluate, save your production model, and monitor drift."
				: activeTeamName
					? `Showing workspaces for ${activeTeamName}. Resume in-progress work or start a new scenario.`
					: "Resume in-progress work or start a new scenario workspace.",
	);
</script>

<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
	<nav class="mb-3 text-sm text-slate-500 dark:text-slate-400" aria-label="Breadcrumb">
		<ol class="flex flex-wrap items-center gap-1.5">
			<li>
				<a href={FIND_ROUTES.hub} class="hover:text-primary font-medium">Workspaces</a>
			</li>
			{#if mode === "new"}
				<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
				<li class="text-slate-700 dark:text-slate-200 font-medium" aria-current="page">New workspace</li>
			{:else if mode === "workspace" && workspaceId}
				<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
				<li class="text-slate-700 dark:text-slate-200 font-medium truncate max-w-[16rem]" aria-current="page">
					{workspaceName ?? "Loading…"}
				</li>
			{/if}
		</ol>
	</nav>

	<div class="mb-5">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">{pageTitle}</h1>
		<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">{pageSubtitle}</p>
	</div>

	{#if mode === "hub"}
		<div class="mb-5 -mt-1">
			<WorkspaceFlowExplainer iconTrigger />
		</div>
	{/if}

	<div class="grid gap-6 lg:grid-cols-[minmax(11rem,14rem)_minmax(0,1fr)]">
		<div class="lg:sticky lg:top-20 lg:self-start">
			<div class="card p-4">
				<WorkspaceSwitcher {orgId} {activeTeamId} activeWorkspaceId={workspaceId} />
			</div>
		</div>

		<div class="min-w-0">
			{@render children()}
		</div>
	</div>
</div>
