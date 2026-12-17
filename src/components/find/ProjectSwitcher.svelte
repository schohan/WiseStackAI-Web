<script lang="ts">
	import { tick } from "svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { listProjects } from "../../lib/find/project-api";
	import { loadBenchmarksByProject } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		formatProjectCardSummary,
		getProjectResumeUrl,
		type Project,
		type ProjectBenchmark,
	} from "../../lib/find";
	import { isArchivedProject } from "../../lib/find/project-stats";

	/**
	 * The project crumb in the breadcrumb, and the way to jump to another project.
	 * With `href` the name links to the project and a chevron opens the list (nested pages);
	 * without it the name itself opens the list (the project's own page).
	 */
	interface Props {
		orgId: string;
		activeProjectId: string;
		activeTeamId?: string;
		projectName: string;
		href?: string;
	}

	let { orgId, activeProjectId, activeTeamId, projectName, href }: Props = $props();

	/** Above this many projects the list gets a search box. */
	const SEARCH_THRESHOLD = 6;

	let projects = $state<Project[]>([]);
	let benchmarksByProject = $state<Record<string, ProjectBenchmark[]>>({});
	let loaded = $state(false);
	let loading = $state(false);
	let open = $state(false);
	let query = $state("");
	let root: HTMLDivElement;
	let trigger: HTMLButtonElement;
	let searchInput = $state<HTMLInputElement>();
	const menuId = $props.id();

	const listed = $derived.by(() => {
		const visible = projects.filter((p) => p._id === activeProjectId || !isArchivedProject(p));
		const q = query.trim().toLowerCase();
		const matches = q ? visible.filter((p) => p.name.toLowerCase().includes(q)) : visible;
		return [...matches].sort((a, b) => a.name.localeCompare(b.name));
	});

	async function load() {
		if (loaded || loading || !activeTeamId) return;
		loading = true;
		try {
			const [ws, evals] = await Promise.all([
				listProjects(orgId, activeTeamId),
				loadBenchmarksByProject(orgId, activeTeamId),
			]);
			projects = ws;
			benchmarksByProject = evals;
			loaded = true;
		} catch {
			projects = [];
		} finally {
			loading = false;
		}
	}

	async function openMenu() {
		open = true;
		query = "";
		void load();
		await tick();
		(searchInput ?? root.querySelector<HTMLElement>("[data-menu] a"))?.focus();
	}

	function close(restoreFocus = false) {
		open = false;
		if (restoreFocus) trigger?.focus();
	}

	function onWindowClick(event: MouseEvent) {
		if (open && event.target instanceof Node && !root.contains(event.target)) close();
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === "Escape" && open) {
			event.preventDefault();
			close(true);
		}
	}

	function onFocusOut(event: FocusEvent) {
		if (open && event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) close();
	}
</script>

<svelte:window onclick={onWindowClick} />

<div class="relative inline-flex min-w-0 items-center" bind:this={root} onkeydown={onKeydown} onfocusout={onFocusOut} role="presentation">
	{#if href}
		<a {href} class="link truncate font-medium max-w-48">{projectName}</a>
	{/if}
	<button
		bind:this={trigger}
		type="button"
		class="inline-flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 font-medium hover:bg-slate-200/70 dark:hover:bg-gray-800 {href
			? 'text-slate-500 dark:text-slate-400'
			: 'text-slate-800 dark:text-slate-100'}"
		aria-haspopup="true"
		aria-expanded={open}
		aria-controls={menuId}
		aria-label={href ? `Switch project (current: ${projectName})` : undefined}
		title="Switch project"
		onclick={() => (open ? close() : openMenu())}
	>
		{#if !href}<span class="truncate max-w-[16rem]" aria-current="page">{projectName}</span>{/if}
		<svg class="size-4 shrink-0 transition-transform {open ? 'rotate-180' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
		</svg>
	</button>

	{#if open}
		<div
			id={menuId}
			data-menu
			class="absolute left-0 top-full z-50 mt-1 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-lg dark:border-gray-700 dark:bg-gray-900"
		>
			{#if projects.length > SEARCH_THRESHOLD}
				<div class="border-b border-slate-100 p-2 dark:border-gray-800">
					<input
						bind:this={searchInput}
						bind:value={query}
						type="search"
						class="form-input w-full text-sm"
						placeholder="Find a project"
						aria-label="Find a project"
					/>
				</div>
			{/if}
			<nav aria-label="Switch project" class="max-h-72 overflow-y-auto py-1">
				{#if loading && !loaded}
					{#each Array(3) as _}
						<div class="mx-2 my-1 h-9 animate-pulse rounded bg-slate-100 dark:bg-gray-800"></div>
					{/each}
				{:else if listed.length === 0}
					<p class="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
						{query ? "No project matches." : "No other projects yet."}
					</p>
				{:else}
					<ul>
						{#each listed as project (project._id)}
							{@const isActive = project._id === activeProjectId}
							<li>
								<a
									href={isActive ? FIND_ROUTES.project(project._id) : getProjectResumeUrl(project, benchmarksByProject[project._id] ?? [])}
									class="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 {isActive ? 'bg-brand-50 dark:bg-brand-950/40' : ''}"
									aria-current={isActive ? "page" : undefined}
									onclick={() => close()}
								>
									<span class="min-w-0 flex-1">
										<span class="block truncate font-medium text-slate-900 dark:text-white">{project.name}</span>
										<span class="block truncate text-xs text-slate-500 dark:text-slate-400">
											{formatProjectCardSummary(project, benchmarksByProject[project._id] ?? [])}
										</span>
									</span>
									{#if isActive}
										<svg class="size-4 shrink-0 text-brand-600 dark:text-brand-300" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
											<path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
										</svg>
									{/if}
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</nav>
			<div class="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2 dark:border-gray-800">
				<a href={FIND_ROUTES.hub} class="link text-xs" onclick={() => close()}>All projects</a>
				<a href={FIND_ROUTES.new} class="link text-xs" onclick={() => close()}>New project</a>
			</div>
		</div>
	{/if}
</div>
