<script lang="ts">
	import type { Snippet } from "svelte";
	import ProjectNameEditor from "./ProjectNameEditor.svelte";
	import ProjectSubNav from "./ProjectSubNav.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import type { Project } from "../../lib/find";

	export type ProjectsShellMode = "hub" | "new" | "project";

	export interface BreadcrumbItem {
		label: string;
		href?: string;
	}

	interface Props {
		orgId: string;
		projectId?: string;
		projectName?: string;
		projectDescription?: string;
		activeTeamId?: string;
		activeTeamName?: string;
		mode?: ProjectsShellMode;
		/** Overrides auto-detected step label in project breadcrumb (e.g. benchmark name). */
		breadcrumbLabel?: string;
		/** Extra segments after project name (e.g. Benchmarks → definition → Run results). */
		breadcrumbTrail?: BreadcrumbItem[];
		mobileBackLink?: Required<BreadcrumbItem>;
		/** Hide project title block — use on nested pages that provide their own heading. */
		hidePageHeader?: boolean;
		/**
		 * `overview` keeps the project name and description.
		 * `nested` leaves the title to the page. The section list lives in the column either way.
		 */
		chrome?: "overview" | "nested";
		onProjectNameChange?: (name: string) => void;
		/** Overview actions, rendered beside the project title. */
		headerActions?: Snippet;
		children: Snippet;
	}

	let {
		orgId,
		projectId,
		projectName,
		projectDescription,
		activeTeamId,
		activeTeamName,
		mode = projectId ? "project" : "hub",
		breadcrumbLabel,
		breadcrumbTrail = [],
		mobileBackLink,
		hidePageHeader = false,
		chrome = "nested",
		onProjectNameChange,
		headerActions,
		children,
	}: Props = $props();

	const isHub = $derived(mode === "hub");
	const isNew = $derived(mode === "new");
	const isProject = $derived(mode === "project");

	let pathname = $state("");

	let displayName = $state(projectName ?? "Project");

	const hasBreadcrumbTrail = $derived(breadcrumbTrail.length > 0);

	/** Current journey segment for project sub-routes (e.g. Candidates). */
	const projectStepLabel = $derived.by(() => {
		if (hasBreadcrumbTrail) return null;
		if (breadcrumbLabel?.trim()) return breadcrumbLabel.trim();
		if (!projectId || !pathname) return null;
		const base = `/app/projects/${projectId}`;
		if (pathname === base || pathname === `${base}/`) return null;
		if (pathname.endsWith("/benchmark/new")) return "New benchmark";
		if (pathname.includes("/benchmark/")) return "Results";
		if (pathname.endsWith("/benchmark")) return "Benchmark";
		if (pathname.endsWith("/shortlist/new")) return "New Quick Compare";
		if (pathname.includes("/shortlist/")) return "Quick Compare results";
		if (pathname.endsWith("/shortlist")) return "Shortlist";
		if (pathname.endsWith("/prompt")) return "Prompt";
		if (pathname.endsWith("/decide")) return "Decide";
		if (pathname.endsWith("/monitor")) return "Monitor";
		return null;
	});

	const hubProjectHref = $derived(
		projectId ? FIND_ROUTES.hubProject(projectId) : FIND_ROUTES.hub,
	);

	$effect(() => {
		displayName = projectName ?? "Project";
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

	const showTitleBlock = $derived(!hidePageHeader && (!isProject || chrome === "overview"));

	const pageTitle = $derived(
		mode === "new" ? "Create project" : mode === "project" ? displayName : "Projects",
	);

	const pageSubtitle = $derived(
		mode === "new"
			? "A project is one scenario. Run Quick Compares and benchmarks here, then approve the model you choose."
			: mode === "project"
				? (projectDescription?.trim() ||
					"Run a Quick Compare across models, or benchmark them on a labeled dataset.")
				: activeTeamName
					? `${activeTeamName} · select a project to run Quick Compares and benchmarks.`
					: "Select a project to run Quick Compares and benchmarks.",
	);
</script>

<div class={isProject ? "flex min-h-[calc(100vh-3.5rem)] flex-col lg:flex-row lg:items-stretch" : "min-w-0"}>
	{#if isProject && projectId}
		<ProjectSubNav
			{orgId}
			{projectId}
			{activeTeamId}
			projectName={displayName}
		/>
	{/if}
	<div class={isProject ? "project-canvas app-page-padding" : "min-w-0"}>
	{#if !isHub}
		{#if mobileBackLink}
			<a class="link mb-3 inline-flex min-h-8 items-center gap-1.5 text-sm font-medium md:hidden" href={mobileBackLink.href}>
				<span aria-hidden="true">←</span> {mobileBackLink.label}
			</a>
		{/if}
		<nav class="mb-3 text-sm text-slate-500 dark:text-slate-400 {mobileBackLink ? 'hidden md:block' : ''}" aria-label="Breadcrumb">
			<ol class="flex flex-wrap items-center gap-1.5">
				<li>
					<a href={FIND_ROUTES.hub} class="hover:text-primary font-medium">Projects</a>
				</li>
				{#if isNew}
					<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
					<li class="text-slate-700 dark:text-slate-200 font-medium" aria-current="page">New</li>
				{:else if isProject && projectId}
					<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
					{#if hasBreadcrumbTrail}
						<li class="truncate max-w-48">
							<a href={hubProjectHref} class="hover:text-primary font-medium">{displayName}</a>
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
					{:else if projectStepLabel}
						<li class="truncate max-w-48">
							<a href={hubProjectHref} class="hover:text-primary font-medium">{displayName}</a>
						</li>
						<li aria-hidden="true" class="text-slate-300 dark:text-gray-600">/</li>
						<li
							class="text-slate-700 dark:text-slate-200 font-medium truncate max-w-48"
							aria-current="page"
						>
							{projectStepLabel}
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
			{#if isProject && projectId}
				<ProjectNameEditor
					{orgId}
					projectId={projectId}
					name={displayName}
					variant="heading"
					onsaved={(project: Project) => {
						displayName = project.name;
						onProjectNameChange?.(project.name);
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
				<a href={FIND_ROUTES.new} class="btn btn--primary text-sm whitespace-nowrap">
					New project
				</a>
			{:else if isNew}
				<a href={FIND_ROUTES.hub} class="btn btn--secondary text-sm whitespace-nowrap">
					Back to projects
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
