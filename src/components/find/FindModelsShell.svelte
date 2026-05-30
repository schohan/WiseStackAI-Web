<script lang="ts">
	import type { Snippet } from "svelte";
	import WorkspaceFlowExplainer from "./WorkspaceFlowExplainer.svelte";
	import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";
	import WorkspaceNameEditor from "./WorkspaceNameEditor.svelte";
	import { FIND_ROUTES } from "../../lib/find";

	export type WorkspacesShellMode = "hub" | "new" | "workspace";

	interface Props {
		orgId: string;
		workspaceId?: string;
		workspaceName?: string;
		activeTeamId?: string;
		activeTeamName?: string;
		mode?: WorkspacesShellMode;
		/** When set on hub mode, adjusts the page title for the active library tab. */
		hubSection?: "workspaces" | "evaluations" | "datasets" | "decisions";
		onWorkspaceNameChange?: (name: string) => void;
		children: Snippet;
	}

	let {
		orgId,
		workspaceId,
		workspaceName,
		activeTeamId,
		activeTeamName,
		mode = workspaceId ? "workspace" : "hub",
		hubSection = "workspaces",
		onWorkspaceNameChange,
		children,
	}: Props = $props();

	const isHub = $derived(mode === "hub");
	const isNew = $derived(mode === "new");
	const isWorkspace = $derived(mode === "workspace");

	let displayName = $state(workspaceName ?? "Workspace");

	$effect(() => {
		displayName = workspaceName ?? "Workspace";
	});

	const pageTitle = $derived(
		mode === "new"
			? "Create workspace"
			: mode === "workspace"
				? displayName
				: hubSection === "evaluations"
					? "Evaluations"
					: hubSection === "datasets"
						? "Datasets"
						: hubSection === "decisions"
							? "Decisions"
							: "Workspaces",
	);

	const pageSubtitle = $derived(
		mode === "new"
			? "Pick the application scenario that best matches your use case. We'll set up a dedicated workspace to shortlist, evaluate, and save the right model."
			: mode === "workspace"
				? "Follow the steps below — shortlist, evaluate, save your production model, and monitor drift."
				: hubSection === "evaluations"
					? activeTeamName
						? `${activeTeamName} · proof runs across all workspaces.`
						: "Proof runs across all workspaces."
					: hubSection === "datasets"
						? activeTeamName
							? `${activeTeamName} · golden datasets shared across evaluations.`
							: "Golden datasets shared across evaluations."
						: hubSection === "decisions"
							? activeTeamName
								? `${activeTeamName} · production model choices and audit trail.`
								: "Production model choices and audit trail."
							: activeTeamName
								? `${activeTeamName} · resume in-progress work or start a new workspace.`
								: "Resume in-progress work or start a new workspace.",
	);
</script>

<div
	class="mx-auto px-4 sm:px-6 lg:px-8 py-6 {isNew ? 'max-w-4xl' : 'max-w-7xl'}"
>
	{#if !isHub}
		<nav class="mb-3 text-sm text-slate-500 dark:text-slate-400" aria-label="Breadcrumb">
			<ol class="flex flex-wrap items-center gap-1.5">
				<li>
					<a href={FIND_ROUTES.hub} class="hover:text-primary font-medium">Workspaces</a>
				</li>
				{#if isNew}
					<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
					<li class="text-slate-700 dark:text-slate-200 font-medium" aria-current="page">New</li>
				{:else if isWorkspace && workspaceId}
					<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
					<li class="text-slate-700 dark:text-slate-200 font-medium truncate max-w-[16rem]" aria-current="page">
						{displayName}
					</li>
				{/if}
			</ol>
		</nav>
	{/if}

	<header class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
		<div class="min-w-0 flex-1">
			{#if isNew}
				<p class="text-xs font-medium text-primary mb-1">Step 1 of 5 · Scenario</p>
			{/if}
			{#if isWorkspace && workspaceId}
				<WorkspaceNameEditor
					{orgId}
					workspaceId={workspaceId}
					name={displayName}
					variant="heading"
					onsaved={(name) => {
						displayName = name;
						onWorkspaceNameChange?.(name);
					}}
				/>
			{:else}
				<h1 class="text-2xl font-bold text-slate-900 dark:text-white">{pageTitle}</h1>
			{/if}
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">{pageSubtitle}</p>
		</div>

		<div class="flex items-center gap-2 shrink-0">
			{#if isHub && hubSection === "workspaces"}
				<WorkspaceFlowExplainer iconTrigger />
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm whitespace-nowrap">
					New workspace
				</a>
			{:else if isNew}
				<WorkspaceFlowExplainer iconTrigger />
				<a href={FIND_ROUTES.hub} class="btn btn--secondary text-sm whitespace-nowrap">
					Cancel
				</a>
			{:else if isWorkspace && workspaceId}
				<WorkspaceSwitcher
					{orgId}
					{activeTeamId}
					activeWorkspaceId={workspaceId}
					activeWorkspaceName={displayName}
				/>
			{/if}
		</div>
	</header>

	<div class="min-w-0">
		{@render children()}
	</div>
</div>
