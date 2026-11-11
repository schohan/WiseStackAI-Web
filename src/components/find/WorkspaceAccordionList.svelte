<script lang="ts">
	import {
		FIND_ROUTES,
		formatEvaluationCount,
		isArchivedWorkspace,
		workspaceHasDriftMonitoring,
		workspaceNavLinks,
		workspaceOpenHref,
		type ScenarioWorkspace,
		type WorkspaceDetailTab,
		type WorkspaceEvaluation,
		type WorkspaceSectionAccess,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		workspaces: ScenarioWorkspace[];
		/** Workspace whose page is open. Its section is highlighted. */
		activeWorkspaceId?: string | null;
		activeSection?: WorkspaceDetailTab | null;
		/** Hub preview selection. Does not navigate. */
		previewId?: string | null;
		onPreview?: (workspaceId: string) => void;
		/** `compact` is the workspace sidebar. `rich` is the hub list. */
		variant?: "compact" | "rich";
		evaluationsByWorkspace?: Record<string, WorkspaceEvaluation[]>;
	}

	let {
		orgId,
		workspaces,
		activeWorkspaceId = null,
		activeSection = null,
		previewId = null,
		onPreview,
		variant = "compact",
		evaluationsByWorkspace = {},
	}: Props = $props();

	let modelMatcherVisible = $state(false);
	let evaluationsVisible = $state(false);
	let promptsVisible = $state(false);
	let accessReady = $state(false);
	let openIds = $state<string[]>([]);
	let lastActive = $state("");
	let closedByUser = $state<string[]>([]);
	const rich = $derived(variant === "rich");

	function accessFor(workspaceId: string): WorkspaceSectionAccess {
		const here = workspaceId === activeWorkspaceId;
		return {
			modelMatcher: modelMatcherVisible || (here && activeSection === "model-matcher"),
			evaluations: evaluationsVisible || (here && activeSection === "evaluations"),
			prompts: promptsVisible || (here && activeSection === "prompts"),
		};
	}

	function isOpen(id: string): boolean {
		return openIds.includes(id);
	}

	function toggle(id: string) {
		if (isOpen(id)) {
			openIds = openIds.filter((openId) => openId !== id);
			if (!closedByUser.includes(id)) closedByUser = [...closedByUser, id];
			return;
		}
		closedByUser = closedByUser.filter((closedId) => closedId !== id);
		openIds = [...openIds, id];
		onPreview?.(id);
	}

	function timeAgo(iso: string): string {
		const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
		if (seconds < 60) return "just now";
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		const days = Math.floor(hours / 24);
		return `${days}d ago`;
	}

	$effect(() => {
		if (!orgId) {
			accessReady = true;
			return;
		}
		let cancelled = false;
		accessReady = false;
		void Promise.all([
			fetch(`/api/orgs/${orgId}/model-matcher/access`)
				.then((res) => (res.ok ? res.json() : null))
				.catch(() => null),
			fetch(`/api/orgs/${orgId}/evaluations/access`)
				.then((res) => (res.ok ? res.json() : null))
				.catch(() => null),
			fetch(`/api/orgs/${orgId}/prompt-templates/access`)
				.then((res) => (res.ok ? res.json() : null))
				.catch(() => null),
		]).then(([matcher, evaluations, prompts]) => {
			if (cancelled) return;
			modelMatcherVisible = Boolean(matcher?.enabled && matcher?.canRead);
			evaluationsVisible = Boolean(evaluations?.enabled && evaluations?.canRead);
			promptsVisible = Boolean(prompts?.canRead);
			accessReady = true;
		});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		const active = activeWorkspaceId ?? "";
		if (active && active !== lastActive) {
			lastActive = active;
			if (closedByUser.includes(active)) {
				closedByUser = closedByUser.filter((id) => id !== active);
			}
		}
		const id = active || previewId || "";
		if (!id || closedByUser.includes(id) || openIds.includes(id)) return;
		openIds = [...openIds, id];
	});

	function sectionClass(current: boolean): string {
		return `flex min-h-11 items-center rounded-md px-2 text-sm ${
			current
				? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-950/40 dark:text-brand-300"
				: "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-white"
		}`;
	}

	function settingsLinkClass(current: boolean): string {
		const base =
			"mt-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-opacity hover:bg-slate-100 focus-visible:opacity-100 dark:hover:bg-gray-800";
		if (current) return `${base} text-brand-700 opacity-100 dark:text-brand-300`;
		const visibility = rich ? "opacity-100 lg:opacity-0 lg:group-hover:opacity-100" : "opacity-100";
		return `${base} text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 ${visibility}`;
	}
</script>

<ul class={rich ? "divide-y divide-slate-100 dark:divide-gray-800 -mx-1" : "space-y-0.5"}>
	{#each workspaces as workspace (workspace._id)}
		{@const open = isOpen(workspace._id)}
		{@const panelId = `workspace-sections-${workspace._id}`}
		{@const access = accessFor(workspace._id)}
		{@const links = workspaceNavLinks(workspace._id, access)}
		{@const highlighted = previewId === workspace._id || activeWorkspaceId === workspace._id}
		{@const evs = evaluationsByWorkspace[workspace._id] ?? []}
		{@const drift = workspaceHasDriftMonitoring(evs)}
		{@const settingsCurrent =
			workspace._id === activeWorkspaceId && activeSection === "settings"}
		<li class="group">
			<div
				class="flex items-start gap-0.5 rounded-lg pr-1 {highlighted
					? 'bg-brand-50 dark:bg-brand-950/30'
					: ''}"
			>
					<button
						type="button"
						class="mt-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-white"
						aria-expanded={open}
						aria-controls={panelId}
						aria-label="{open ? 'Hide' : 'Show'} sections in {workspace.name}"
						onclick={() => toggle(workspace._id)}
					>
						<svg
							class="h-4 w-4 transition-transform {open ? 'rotate-90' : ''}"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							viewBox="0 0 24 24"
							aria-hidden="true"
						>
							<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
						</svg>
					</button>
					<div class="min-w-0 flex-1 py-1.5">
						<a
							href={accessReady ? workspaceOpenHref(workspace._id, access) : FIND_ROUTES.workspace(workspace._id)}
							class="block truncate text-sm font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-white dark:hover:text-brand-300"
							aria-label="Open {workspace.name}"
						>
							{workspace.name}
						</a>
						{#if rich}
							{#if onPreview}
								<button
									type="button"
									class="link mt-0.5 block w-full truncate text-left text-xs text-slate-500 hover:text-slate-700 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
									onclick={() => onPreview?.(workspace._id)}
								>
									{#if workspace.description}
										{workspace.description}
									{:else}
										{formatEvaluationCount(evs.length)}
										{#if drift}
											<span class="text-slate-400"> · Drift</span>
										{/if}
										<span class="text-slate-400"> · {timeAgo(workspace.updatedAt)}</span>
									{/if}
								</button>
							{:else if workspace.description}
								<p class="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
									{workspace.description}
								</p>
							{/if}
							{#if workspace.description || !onPreview}
								<p class="truncate text-xs text-slate-400 dark:text-slate-500">
									{formatEvaluationCount(evs.length)}
									{#if drift}
										· Drift
									{/if}
									· {timeAgo(workspace.updatedAt)}
								</p>
							{/if}
						{/if}
					</div>
					{#if isArchivedWorkspace(workspace)}
						<span class="mt-2 badge shrink-0 text-xs">Archived</span>
					{/if}
					<a
						href={FIND_ROUTES.workspaceSettings(workspace._id)}
						class={settingsLinkClass(settingsCurrent)}
						aria-label="Settings for {workspace.name}"
						aria-current={settingsCurrent ? "page" : undefined}
					>
						<svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
							/>
						</svg>
					</a>
				</div>
				{#if open && (!accessReady || links.length > 0)}
					<ul id={panelId} class="mb-1 ml-8 space-y-0.5 pb-1">
						{#if !accessReady}
							<li class="px-2 py-2 text-xs text-slate-400">Loading sections…</li>
						{:else}
							{#each links as link (link.id)}
								<li>
									<a
										href={link.href}
										class={sectionClass(
											workspace._id === activeWorkspaceId && activeSection === link.id,
										)}
										aria-current={workspace._id === activeWorkspaceId && activeSection === link.id
											? "page"
											: undefined}
									>
										{link.label}
									</a>
								</li>
							{/each}
						{/if}
					</ul>
				{/if}
		</li>
	{/each}
</ul>
