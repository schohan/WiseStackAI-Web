<script lang="ts">
	import { FIND_ROUTES, workspaceSectionFromPath, type WorkspaceDetailTab } from "../../lib/find";
	import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";

	interface Props {
		workspaceId: string;
		orgId: string;
		activeTeamId?: string;
		workspaceName?: string;
		showModelMatcher?: boolean;
	}

	let { workspaceId, orgId, activeTeamId, workspaceName, showModelMatcher = false }: Props = $props();

	let modelMatcherVisible = $state(false);
	let evaluationsVisible = $state(false);
	let promptsVisible = $state(false);
	let pathname = $state("");

	$effect(() => {
		pathname = typeof window === "undefined" ? "" : window.location.pathname;
		if (typeof window === "undefined") return;
		const syncPath = () => {
			pathname = window.location.pathname;
		};
		window.addEventListener("popstate", syncPath);
		return () => window.removeEventListener("popstate", syncPath);
	});

	const activeTab = $derived(workspaceSectionFromPath(pathname));

	$effect(() => {
		if (showModelMatcher || activeTab === "model-matcher") {
			modelMatcherVisible = true;
			return;
		}
		if (!orgId) {
			modelMatcherVisible = false;
			return;
		}
		let cancelled = false;
		void fetch(`/api/orgs/${orgId}/model-matcher/access`)
			.then((res) => (res.ok ? res.json() : null))
			.then((data: { enabled?: boolean; canRead?: boolean } | null) => {
				if (cancelled || !data) return;
				modelMatcherVisible = Boolean(data.enabled && data.canRead);
			})
			.catch(() => {
				/* keep hidden */
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (!orgId) {
			evaluationsVisible = false;
			return;
		}
		let cancelled = false;
		void fetch(`/api/orgs/${orgId}/evaluations/access`)
			.then((res) => (res.ok ? res.json() : null))
			.then((data: { enabled?: boolean; canRead?: boolean } | null) => {
				if (cancelled || !data) return;
				evaluationsVisible = Boolean(data.enabled && data.canRead);
			})
			.catch(() => {
				evaluationsVisible = false;
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (!orgId) {
			promptsVisible = false;
			return;
		}
		let cancelled = false;
		void fetch(`/api/orgs/${orgId}/prompt-templates/access`)
			.then((res) => (res.ok ? res.json() : null))
			.then((data: { canRead?: boolean } | null) => {
				if (cancelled || !data) return;
				promptsVisible = Boolean(data.canRead);
			})
			.catch(() => {
				promptsVisible = false;
			});
		return () => {
			cancelled = true;
		};
	});

	const tabs = $derived.by(() => {
		const items: { id: WorkspaceDetailTab; label: string }[] = [
			{ id: "overview", label: "Home" },
		];
		if (modelMatcherVisible) {
			items.push({ id: "model-matcher", label: "Model Matcher" });
		}
		if (evaluationsVisible) {
			items.push({ id: "evaluations", label: "Evaluations" });
		}
		if (promptsVisible) {
			items.push({ id: "prompts", label: "Prompts" });
		}
		return items;
	});

	const linkClass =
		"flex min-h-11 shrink-0 items-center rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap lg:w-full lg:text-left";
</script>

<aside
	class="sticky top-14 z-20 shrink-0 border-b border-slate-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:z-10 lg:flex lg:h-[calc(100vh-3.5rem)] lg:w-56 lg:flex-col lg:self-start lg:border-b-0 lg:border-r"
	aria-label="Workspace"
>
	<div class="border-b border-slate-200 px-3 py-3 dark:border-gray-800">
		<WorkspaceSwitcher
			{orgId}
			{activeTeamId}
			activeWorkspaceId={workspaceId}
			activeWorkspaceName={workspaceName}
			variant="sidebar"
		/>
	</div>

	<nav
		class="flex gap-1 overflow-x-auto px-2 py-2 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto"
		aria-label="Workspace sections"
	>
		{#each tabs as tab (tab.id)}
			<a
				href={FIND_ROUTES.workspaceDetailTab(workspaceId, tab.id)}
				class="{linkClass} {activeTab === tab.id
					? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300'
					: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-white'}"
				aria-current={activeTab === tab.id ? "page" : undefined}
			>
				{tab.label}
			</a>
		{/each}
		<a
			href={FIND_ROUTES.workspaceDetailTab(workspaceId, "settings")}
			class="{linkClass} lg:mt-auto {activeTab === 'settings'
				? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300'
				: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-white'}"
			aria-current={activeTab === "settings" ? "page" : undefined}
		>
			Settings
		</a>
	</nav>
</aside>
