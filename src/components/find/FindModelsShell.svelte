<script lang="ts">
	import type { Snippet } from "svelte";
	import WorkspaceFlowExplainer from "./WorkspaceFlowExplainer.svelte";
	import WorkspaceNameEditor from "./WorkspaceNameEditor.svelte";
	import WorkspaceSubNav from "./WorkspaceSubNav.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import type { ScenarioWorkspace } from "../../lib/find";

	export type WorkspacesShellMode = "hub" | "new" | "workspace";

	export interface BreadcrumbItem {
		label: string;
		href?: string;
	}

	interface Props {
		orgId: string;
		workspaceId?: string;
		workspaceName?: string;
		workspaceDescription?: string;
		activeTeamId?: string;
		activeTeamName?: string;
		mode?: WorkspacesShellMode;
		/** Overrides auto-detected step label in workspace breadcrumb (e.g. evaluation name). */
		breadcrumbLabel?: string;
		/** Extra segments after workspace name (e.g. Evaluations → definition → Run results). */
		breadcrumbTrail?: BreadcrumbItem[];
		mobileBackLink?: Required<BreadcrumbItem>;
		/** Hide workspace title block — use on nested pages that provide their own heading. */
		hidePageHeader?: boolean;
		/**
		 * `overview` keeps the workspace name and description.
		 * `nested` leaves the title to the page. The section list lives in the column either way.
		 */
		chrome?: "overview" | "nested";
		onWorkspaceNameChange?: (name: string) => void;
		/** Overview actions, rendered beside the workspace title. */
		headerActions?: Snippet;
		children: Snippet;
	}

	let {
		orgId,
		workspaceId,
		workspaceName,
		workspaceDescription,
		activeTeamId,
		activeTeamName,
		mode = workspaceId ? "workspace" : "hub",
		breadcrumbLabel,
		breadcrumbTrail = [],
		mobileBackLink,
		hidePageHeader = false,
		chrome = "nested",
		onWorkspaceNameChange,
		headerActions,
		children,
	}: Props = $props();

	const isHub = $derived(mode === "hub");
	const isNew = $derived(mode === "new");
	const isWorkspace = $derived(mode === "workspace");

	let pathname = $state("");

	let displayName = $state(workspaceName ?? "Workspace");

	const hasBreadcrumbTrail = $derived(breadcrumbTrail.length > 0);

	/** Current journey segment for workspace sub-routes (e.g. Candidates). */
	const workspaceStepLabel = $derived.by(() => {
		if (hasBreadcrumbTrail) return null;
		if (breadcrumbLabel?.trim()) return breadcrumbLabel.trim();
		if (!workspaceId || !pathname) return null;
		const base = `/app/workspaces/${workspaceId}`;
		if (pathname === base || pathname === `${base}/`) return null;
		if (pathname.endsWith("/candidates")) return "Candidates";
		if (pathname.endsWith("/evaluate")) return "Evaluate";
		if (pathname.endsWith("/evaluations/new")) return "New evaluation";
		if (pathname.includes("/evaluations/")) return "Results";
		if (pathname.endsWith("/evaluations")) return "Evaluations";
		if (pathname.endsWith("/model-matcher/new") || pathname.endsWith("/trials/new")) {
			return "New match";
		}
		if (pathname.includes("/model-matcher/") || pathname.includes("/trials/")) {
			return "Match results";
		}
		if (pathname.endsWith("/model-matcher") || pathname.endsWith("/trials")) {
			return "Matches";
		}
		if (pathname.endsWith("/saved")) return "Saved model";
		return null;
	});

	const hubWorkspaceHref = $derived(
		workspaceId ? FIND_ROUTES.hubWorkspace(workspaceId) : FIND_ROUTES.hub,
	);

	$effect(() => {
		displayName = workspaceName ?? "Workspace";
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		pathname = window.location.pathname;
		const syncPath = () => {
			pathname = window.location.pathname;
		};
		window.addEventListener("popstate", syncPath);
		return () => window.removeEventListener("popstate", syncPath);
	});

	const showTitleBlock = $derived(!hidePageHeader && (!isWorkspace || chrome === "overview"));

	const pageTitle = $derived(
		mode === "new" ? "Create workspace" : mode === "workspace" ? displayName : "Workspaces",
	);

	const pageSubtitle = $derived(
		mode === "new"
			? "A workspace is one scenario. Match prompts and run evaluations here, then keep the model you choose."
			: mode === "workspace"
				? (workspaceDescription?.trim() ||
					"Match a prompt across models, or evaluate them on a labeled dataset.")
				: activeTeamName
					? `${activeTeamName} · select a workspace to match models and run evaluations.`
					: "Select a workspace to match models and run evaluations.",
	);
</script>

<div class={isWorkspace ? "flex min-h-[calc(100vh-3.5rem)] flex-col lg:flex-row lg:items-stretch" : "min-w-0"}>
	{#if isWorkspace && workspaceId}
		<WorkspaceSubNav
			{orgId}
			{workspaceId}
			{activeTeamId}
			workspaceName={displayName}
		/>
	{/if}
	<div class={isWorkspace ? "workspace-canvas app-page-padding" : "min-w-0"}>
	{#if !isHub}
		{#if mobileBackLink}
			<a class="link mb-3 inline-flex min-h-8 items-center gap-1.5 text-sm font-medium md:hidden" href={mobileBackLink.href}>
				<span aria-hidden="true">←</span> {mobileBackLink.label}
			</a>
		{/if}
		<nav class="mb-3 text-sm text-slate-500 dark:text-slate-400 {mobileBackLink ? 'hidden md:block' : ''}" aria-label="Breadcrumb">
			<ol class="flex flex-wrap items-center gap-1.5">
				<li>
					<a href={FIND_ROUTES.hub} class="hover:text-primary font-medium">Workspaces</a>
				</li>
				{#if isNew}
					<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
					<li class="text-slate-700 dark:text-slate-200 font-medium" aria-current="page">New</li>
				{:else if isWorkspace && workspaceId}
					<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
					{#if hasBreadcrumbTrail}
						<li class="truncate max-w-48">
							<a href={hubWorkspaceHref} class="hover:text-primary font-medium">{displayName}</a>
						</li>
						{#each breadcrumbTrail as item, index}
							<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
							<li
								class="truncate max-w-48 {index === breadcrumbTrail.length - 1
									? 'text-slate-700 dark:text-slate-200 font-medium'
									: ''}"
								aria-current={index === breadcrumbTrail.length - 1 ? "page" : undefined}
							>
								{#if item.href && index < breadcrumbTrail.length - 1}
									<a href={item.href} class="hover:text-primary font-medium">{item.label}</a>
								{:else}
									{item.label}
								{/if}
							</li>
						{/each}
					{:else if workspaceStepLabel}
						<li class="truncate max-w-48">
							<a href={hubWorkspaceHref} class="hover:text-primary font-medium">{displayName}</a>
						</li>
						<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
						<li
							class="text-slate-700 dark:text-slate-200 font-medium truncate max-w-48"
							aria-current="page"
						>
							{workspaceStepLabel}
						</li>
					{:else}
						<li
							class="text-slate-700 dark:text-slate-200 font-medium truncate max-w-[16rem]"
							aria-current="page"
						>
							{displayName}
						</li>
					{/if}
				{/if}
			</ol>
		</nav>
	{/if}

	{#if showTitleBlock}
	<header class="page-header mb-6">
		<div class="min-w-0 flex-1">
			{#if isWorkspace && workspaceId}
				<WorkspaceNameEditor
					{orgId}
					workspaceId={workspaceId}
					name={displayName}
					variant="heading"
					onsaved={(workspace: ScenarioWorkspace) => {
						displayName = workspace.name;
						onWorkspaceNameChange?.(workspace.name);
					}}
				/>
			{:else}
				<h1 class="text-2xl font-bold text-slate-900 dark:text-white">{pageTitle}</h1>
			{/if}
			<p class="page-lede">{pageSubtitle}</p>
		</div>

		{#if isHub || isNew || headerActions}
		<div class="flex items-center gap-2 shrink-0">
			{#if isHub}
				<WorkspaceFlowExplainer iconTrigger />
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm whitespace-nowrap">
					New workspace
				</a>
			{:else if isNew}
				<WorkspaceFlowExplainer iconTrigger />
				<a href={FIND_ROUTES.hub} class="btn btn--secondary text-sm whitespace-nowrap">
					Back to workspaces
				</a>
			{:else if headerActions}
				{@render headerActions()}
			{/if}
		</div>
		{/if}
	</header>
	{/if}

	<div class="min-w-0">
		{@render children()}
	</div>
	</div>
</div>
