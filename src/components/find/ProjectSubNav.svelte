<script lang="ts">
	import { onMount, tick } from "svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { PROJECT_NAV_COLLAPSED_CLASS, PROJECT_NAV_KEY } from "../../lib/theme";
	import ProjectListPanel from "./ProjectListPanel.svelte";

	interface Props {
		projectId: string;
		orgId: string;
		activeTeamId?: string;
	}

	let { projectId, orgId, activeTeamId }: Props = $props();

	let drawerOpen = $state(false);
	let openButton: HTMLButtonElement;
	let closeButton: HTMLButtonElement;
	const drawerId = $props.id();
	/** Desktop only. The class on <html> drives the layout so a saved choice shows before hydration. */
	let collapsed = $state(false);

	onMount(() => {
		collapsed = document.documentElement.classList.contains(PROJECT_NAV_COLLAPSED_CLASS);
	});

	function toggleCollapsed() {
		collapsed = !collapsed;
		document.documentElement.classList.toggle(PROJECT_NAV_COLLAPSED_CLASS, collapsed);
		try {
			localStorage.setItem(PROJECT_NAV_KEY, collapsed ? "collapsed" : "expanded");
		} catch {
			/* storage unavailable */
		}
	}

	async function openDrawer() {
		drawerOpen = true;
		await tick();
		closeButton?.focus();
	}

	function closeDrawer() {
		drawerOpen = false;
		openButton?.focus();
	}
</script>

<svelte:window onkeydown={(event) => {
	if (event.key === "Escape" && drawerOpen && closeButton?.getClientRects().length) closeDrawer();
}} />

<div class="border-b border-slate-200 bg-white px-2 dark:border-gray-800 dark:bg-gray-900 lg:hidden">
	<button
		bind:this={openButton}
		type="button"
		class="btn btn--ghost"
		aria-controls={drawerId}
		aria-expanded={drawerOpen}
		onclick={openDrawer}
	>
		<svg class="size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3.75 6.75h6l1.5 2.25h9v9h-16.5z" />
		</svg>
		Browse projects
	</button>
</div>
{#if drawerOpen}
	<button type="button" class="fixed inset-0 z-40 bg-black/40 lg:hidden" tabindex="-1" aria-label="Close project navigation" onclick={closeDrawer}></button>
{/if}
<!-- Phones: a drawer. Desktop: the same card as the projects list page, beside the project, collapsible to a rail. -->
<aside
	id={drawerId}
	class="fixed inset-y-0 left-0 z-50 w-72 max-w-[calc(100vw-2rem)] shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white dark:border-gray-800 dark:bg-gray-900
		lg:sticky lg:top-[4.5rem] lg:z-10 lg:my-4 lg:ml-4 lg:flex lg:max-h-[calc(100vh-5.5rem)] lg:w-72 lg:self-start lg:rounded-lg lg:border lg:[.project-nav-collapsed_&]:w-11 {drawerOpen ? 'flex' : 'hidden'}"
	aria-label="Projects"
>
	<div class="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-gray-700 lg:[.project-nav-collapsed_&]:justify-center lg:[.project-nav-collapsed_&]:border-b-0 lg:[.project-nav-collapsed_&]:px-0 lg:[.project-nav-collapsed_&]:py-1">
		<a href={FIND_ROUTES.hub} class="text-sm font-semibold text-slate-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-300 lg:[.project-nav-collapsed_&]:hidden">
			Projects
		</a>
		<div class="flex items-center gap-1">
			<a href={FIND_ROUTES.new} class="btn btn--ghost btn--sm lg:[.project-nav-collapsed_&]:hidden">New</a>
			<button
				type="button"
				class="btn btn--ghost btn--sm hidden px-2 lg:inline-flex"
				aria-label={collapsed ? "Show project list" : "Hide project list"}
				title={collapsed ? "Show project list" : "Hide project list"}
				aria-expanded={!collapsed}
				aria-controls="{drawerId}-list"
				onclick={toggleCollapsed}
			>
				<svg class="size-4 transition-transform lg:[.project-nav-collapsed_&]:rotate-180" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
					<path stroke-linecap="round" stroke-linejoin="round" d="M18.75 19.5l-7.5-7.5 7.5-7.5m-6 15L5.25 12l7.5-7.5" />
				</svg>
			</button>
			<button bind:this={closeButton} type="button" class="btn btn--ghost btn--sm lg:hidden" onclick={closeDrawer}>Close</button>
		</div>
	</div>
	<div id="{drawerId}-list" class="min-h-0 flex-1 overflow-y-auto p-4 lg:[.project-nav-collapsed_&]:hidden">
		{#if activeTeamId}
			<ProjectListPanel {orgId} {activeTeamId} activeProjectId={projectId} embedded />
		{:else}
			<p class="text-sm text-slate-500 dark:text-slate-400">No projects yet.</p>
		{/if}
	</div>
</aside>
