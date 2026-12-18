<script lang="ts">
	import { tick } from "svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { projectSectionHref } from "../../lib/find/routes";
	import { isArchivedProject } from "../../lib/find/project-stats";
	import { loadProjectSummariesOnce, type ProjectSummary } from "../../lib/find/project-summaries";
	import { SEARCH_THRESHOLD, TONE_BADGE } from "../../lib/find/project-tab-views";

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

	let summaries = $state.raw<ProjectSummary[]>([]);
	let loaded = $state(false);
	let loading = $state(false);
	let open = $state(false);
	let query = $state("");
	let root: HTMLDivElement;
	let trigger: HTMLButtonElement;
	let searchInput = $state<HTMLInputElement>();
	/**
	 * On a phone the crumb can sit far right, so the panel spans the screen's width just below it
	 * (`max-sm:fixed`); this is its top. Wider screens anchor it under the crumb.
	 */
	let phoneTop = $state<number | null>(null);
	const menuId = $props.id();

	/** The current project first, then the most recently active; archived ones only when current. */
	const listed = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return summaries
			.filter(({ project }) => project._id === activeProjectId || !isArchivedProject(project))
			.filter(({ project }) => !q || project.name.toLowerCase().includes(q))
			.sort(
				(a, b) =>
					Number(b.project._id === activeProjectId) - Number(a.project._id === activeProjectId) ||
					Date.parse(b.view.lastActivityAt) - Date.parse(a.view.lastActivityAt),
			);
	});

	async function load() {
		if (loaded || loading || !activeTeamId) return;
		loading = true;
		try {
			summaries = await loadProjectSummariesOnce(orgId, activeTeamId);
			loaded = true;
		} catch {
			summaries = [];
		} finally {
			loading = false;
		}
	}

	async function openMenu() {
		phoneTop = window.matchMedia("(max-width: 639px)").matches ? trigger.getBoundingClientRect().bottom + 4 : null;
		open = true;
		query = "";
		// Focus goes in once the list is there: the search box, else the current project.
		await load();
		await tick();
		if (!open) return;
		(searchInput ?? root.querySelector<HTMLElement>("[data-menu] nav a[aria-current]") ?? root.querySelector<HTMLElement>("[data-menu] a"))?.focus();
	}

	function close(restoreFocus = false) {
		open = false;
		if (restoreFocus) trigger?.focus();
	}

	function onWindowClick(event: MouseEvent) {
		if (open && event.target instanceof Node && !root.contains(event.target)) close();
	}

	/** Escape closes; Up/Down, Home and End move between the search box and the projects. */
	function onKeydown(event: KeyboardEvent) {
		if (!open) return;
		if (event.key === "Escape") {
			event.preventDefault();
			close(true);
			return;
		}
		if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
		const stops = [...root.querySelectorAll<HTMLElement>("[data-menu] input, [data-menu] nav a")];
		if (stops.length === 0) return;
		// Home and End stay with the search box while typing in it.
		if ((event.key === "Home" || event.key === "End") && event.target === searchInput) return;
		event.preventDefault();
		const at = stops.indexOf(document.activeElement as HTMLElement);
		const next =
			event.key === "Home" ? 0
			: event.key === "End" ? stops.length - 1
			: event.key === "ArrowDown" ? Math.min(stops.length - 1, at + 1)
			: Math.max(0, at - 1);
		stops[next]?.focus();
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
		class="inline-flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 font-medium hover:bg-surface-muted {href ? 'text-ink-subtle' : 'text-ink'}"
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
			style:top={phoneTop === null ? undefined : `${phoneTop}px`}
			class="menu-panel absolute left-0 top-full z-50 mt-1 w-[22rem] py-0 max-sm:fixed max-sm:inset-x-3 max-sm:mt-0 max-sm:w-auto"
		>
			{#if summaries.length > SEARCH_THRESHOLD}
				<div class="border-b border-line p-2">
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
			<nav aria-label="Switch project" class="max-h-80 overflow-y-auto py-1">
				{#if loading && !loaded}
					<div role="status" aria-label="Loading projects">
						{#each Array(3) as _, index (index)}
							<div class="mx-2 my-1 h-10 animate-pulse rounded bg-surface-muted"></div>
						{/each}
					</div>
				{:else if listed.length === 0}
					<p class="px-3 py-3 text-xs text-ink-subtle">{query ? "No project matches." : "No other projects yet."}</p>
				{:else}
					<ul>
						{#each listed as { project, view } (project._id)}
							{@const isActive = project._id === activeProjectId}
							{@const first = view.attention[0]}
							<li>
								<a
									href={isActive ? FIND_ROUTES.project(project._id) : projectSectionHref(window.location.pathname, project._id)}
									class="menu-item flex items-center gap-2"
									aria-current={isActive ? "page" : undefined}
									onclick={() => close()}
								>
									<span class="min-w-0 flex-1">
										<span class="block truncate font-medium">{project.name}</span>
										<span class="block truncate text-xs text-ink-subtle">
											{isArchivedProject(project) ? "Archived" : view.facts.join(" · ") || view.status.label}
										</span>
									</span>
									{#if first}
										<!-- The most urgent thing waiting; the rest are on the Projects page. -->
										<span class="badge {TONE_BADGE[first.tone]} max-w-[9rem] shrink-0 truncate" title={view.attention.map((item) => item.label).join(" · ")}>
											{first.label}
										</span>
									{/if}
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
			<div class="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
				<a href={FIND_ROUTES.hub} class="link text-xs" onclick={() => close()}>All projects</a>
				<a href={FIND_ROUTES.new} class="link text-xs" onclick={() => close()}>New project</a>
			</div>
		</div>
	{/if}
</div>
