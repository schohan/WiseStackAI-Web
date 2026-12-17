<script lang="ts">
	import {
		FIND_ROUTES,
		formatBenchmarkCount,
		isArchivedProject,
		startBenchmarkHref,
		projectHasDriftMonitoring,
		projectOpenHref,
		projectTargetFromPath,
		type Project,
		type ProjectDetailTab,
		type ProjectBenchmark,
		type ProjectSectionAccess,
	} from "../../lib/find";
	import { listProjectBenchmarks } from "../../lib/features/benchmarks/ui/benchmark-api";
	import {
		jumpItemsForTarget,
		listProjectWorkItems,
		PROJECT_JUMP_LIMIT,
		type ProjectHomeActivity,
	} from "../../lib/find/project-home";
	import {
		listProjectQuickCompares,
		type QuickCompareRecord,
	} from "../../lib/quick-compare-api";

	interface Props {
		orgId: string;
		projects: Project[];
		/** Project whose page is open. Its section is highlighted. */
		activeProjectId?: string | null;
		activeSection?: ProjectDetailTab | null;
		/** Hub preview selection. Does not navigate. */
		previewId?: string | null;
		onPreview?: (projectId: string) => void;
		/** `compact` is the project sidebar. `rich` is the hub list. */
		variant?: "compact" | "rich";
		benchmarksByProject?: Record<string, ProjectBenchmark[]>;
		/** Current project path, used to highlight the open item. */
		activePath?: string;
	}

	let {
		orgId,
		projects,
		activeProjectId = null,
		activeSection = null,
		previewId = null,
		onPreview,
		variant = "compact",
		benchmarksByProject = {},
		activePath = "",
	}: Props = $props();

	interface SectionAccess {
		enabled: boolean;
		canRead: boolean;
		canRun: boolean;
	}

	interface LoadedWork {
		status: "loading" | "ready" | "error";
		benchmarks: ProjectBenchmark[];
		matches: QuickCompareRecord[];
	}

	let quickCompareAccess = $state<SectionAccess>({ enabled: false, canRead: false, canRun: false });
	let benchmarkAccess = $state<SectionAccess>({ enabled: false, canRead: false, canRun: false });
	let accessReady = $state(false);
	let openIds = $state<string[]>([]);
	let lastActive = $state("");
	let closedByUser = $state<string[]>([]);
	let workById = $state<Record<string, LoadedWork>>({});
	const rich = $derived(variant === "rich");
	const quickCompareVisible = $derived(quickCompareAccess.enabled && quickCompareAccess.canRead);
	const benchmarksVisible = $derived(benchmarkAccess.enabled && benchmarkAccess.canRead);
	const pathTarget = $derived(projectTargetFromPath(activePath));

	function accessFor(projectId: string): ProjectSectionAccess {
		const here = projectId === activeProjectId;
		return {
			quickCompare: quickCompareVisible || (here && activeSection === "shortlist"),
			benchmarks: benchmarksVisible || (here && activeSection === "benchmark"),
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

	/**
	 * "2 benchmarks · Drift · 3h ago". With no benchmarks only the time shows: the list does not load
	 * Quick Compares, so "No benchmarks yet" would mislead on a project that has some.
	 */
	function listSummary(benchmarkCount: number, drift: boolean, updatedAt: string): string {
		const parts = benchmarkCount > 0 ? [formatBenchmarkCount(benchmarkCount)] : [];
		if (drift) parts.push("Drift");
		parts.push(`Updated ${timeAgo(updatedAt)}`);
		return parts.join(" · ");
	}

	$effect(() => {
		if (!orgId) {
			accessReady = true;
			return;
		}
		let cancelled = false;
		accessReady = false;
		void Promise.all([
			fetch(`/api/orgs/${orgId}/quick-compare/access`)
				.then((res) => (res.ok ? res.json() : null))
				.catch(() => null),
			fetch(`/api/orgs/${orgId}/benchmarks/access`)
				.then((res) => (res.ok ? res.json() : null))
				.catch(() => null),
		]).then(([matcher, benchmarks]) => {
			if (cancelled) return;
			quickCompareAccess = {
				enabled: Boolean(matcher?.enabled),
				canRead: Boolean(matcher?.canRead),
				canRun: Boolean(matcher?.canRun),
			};
			benchmarkAccess = {
				enabled: Boolean(benchmarks?.enabled),
				canRead: Boolean(benchmarks?.canRead),
				canRun: Boolean(benchmarks?.canRun),
			};
			accessReady = true;
		});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		const active = activeProjectId ?? "";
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

	async function loadWork(
		id: string,
		flags: { benchmarks: boolean; matcher: boolean },
	) {
		workById = {
			...workById,
			[id]: { status: "loading", benchmarks: [], matches: [] },
		};
		const [benchmarks, matches] = await Promise.all([
			flags.benchmarks
				? listProjectBenchmarks(orgId, id).catch(() => null)
				: Promise.resolve([] as ProjectBenchmark[]),
			flags.matcher
				? listProjectQuickCompares(orgId, id).catch(() => null)
				: Promise.resolve([] as QuickCompareRecord[]),
		]);
		const failed =
			(flags.benchmarks && benchmarks === null) || (flags.matcher && matches === null);
		workById = {
			...workById,
			[id]: {
				status: failed ? "error" : "ready",
				benchmarks: benchmarks ?? [],
				matches: matches ?? [],
			},
		};
	}

	function retryWork(id: string) {
		const next = { ...workById };
		delete next[id];
		workById = next;
	}

	function jumpItems(id: string, loaded: LoadedWork | undefined): ProjectHomeActivity[] {
		if (!loaded || loaded.status !== "ready") return [];
		const items = listProjectWorkItems(id, loaded.benchmarks, loaded.matches);
		if (id !== activeProjectId) return items.slice(0, PROJECT_JUMP_LIMIT);
		return jumpItemsForTarget(items, pathTarget);
	}

	$effect(() => {
		if (rich || !accessReady || !orgId) return;
		for (const id of openIds) {
			if (workById[id]) continue;
			const access = accessFor(id);
			if (!access.benchmarks && !access.quickCompare) continue;
			void loadWork(id, { benchmarks: access.benchmarks, matcher: access.quickCompare });
		}
	});

	function itemIsCurrent(projectId: string, item: ProjectHomeActivity): boolean {
		if (projectId !== activeProjectId) return false;
		if (item.kind === "benchmark" && pathTarget.benchmarkId) {
			return item.id === `benchmark:${pathTarget.benchmarkId}`;
		}
		if (item.kind === "match" && pathTarget.matchId) {
			return item.id === `match:${pathTarget.matchId}`;
		}
		return false;
	}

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
	{#each projects as project (project._id)}
		{@const open = isOpen(project._id)}
		{@const panelId = `project-sections-${project._id}`}
		{@const access = accessFor(project._id)}
		{@const showItems = access.benchmarks || access.quickCompare}
		{@const loaded = workById[project._id]}
		{@const items = jumpItems(project._id, loaded)}
		{@const highlighted = previewId === project._id || activeProjectId === project._id}
		{@const evs = benchmarksByProject[project._id] ?? []}
		{@const drift = projectHasDriftMonitoring(evs)}
		{@const settingsCurrent =
			project._id === activeProjectId && activeSection === "settings"}
		<li class="group">
			<div
				class="flex items-start gap-0.5 rounded-lg {rich ? 'pl-2' : ''} pr-1 {highlighted
					? 'bg-brand-50 dark:bg-brand-950/30'
					: ''}"
			>
					{#if !rich}
						<button
							type="button"
							class="mt-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-white"
							aria-expanded={open}
							aria-controls={panelId}
							aria-label="{open ? 'Hide' : 'Show'} work in {project.name}"
							onclick={() => toggle(project._id)}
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
					{/if}
					<div class="min-w-0 flex-1 py-1.5">
						<a
							href={accessReady ? projectOpenHref(project._id, access) : FIND_ROUTES.project(project._id)}
							class="block truncate text-sm font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-white dark:hover:text-brand-300"
							aria-label="Open {project.name}"
							aria-current={project._id === activeProjectId && activeSection === "overview"
								? "page"
								: undefined}
						>
							{project.name}
						</a>
						{#if rich}
							{#if onPreview}
								<button
									type="button"
									class="link mt-0.5 block w-full truncate text-left text-xs text-slate-500 hover:text-slate-700 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
									onclick={() => onPreview?.(project._id)}
								>
									{#if project.description}
										{project.description}
									{:else}
										{listSummary(evs.length, drift, project.updatedAt)}
									{/if}
								</button>
							{:else if project.description}
								<p class="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
									{project.description}
								</p>
							{/if}
							{#if project.description || !onPreview}
								<p class="truncate text-xs text-slate-400 dark:text-slate-500">
									{listSummary(evs.length, drift, project.updatedAt)}
								</p>
							{/if}
						{/if}
					</div>
					{#if isArchivedProject(project)}
						<span class="mt-2 badge shrink-0 text-xs">Archived</span>
					{/if}
					<a
						href={FIND_ROUTES.projectSettings(project._id)}
						class={settingsLinkClass(settingsCurrent)}
						aria-label="Settings for {project.name}"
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
				{#if !rich && open && (!accessReady || showItems)}
					<ul id={panelId} class="mb-1 ml-8 space-y-0.5 pb-1">
						{#if !accessReady || !loaded || loaded.status === "loading"}
							<li class="px-2 py-2 text-xs text-slate-400">Loading…</li>
						{:else if loaded.status === "error"}
							<li class="px-2 py-1.5">
								<p class="text-xs text-danger">Could not load this project.</p>
								<button
									type="button"
									class="mt-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300"
									onclick={() => retryWork(project._id)}
								>
									Retry
								</button>
							</li>
						{:else if items.length === 0}
							{#if access.quickCompare && quickCompareAccess.canRun}
								<li>
									<a
										href={FIND_ROUTES.projectQuickCompareNew(project._id)}
										class={sectionClass(false)}
									>
										New Quick Compare
									</a>
								</li>
							{/if}
							{#if access.benchmarks && benchmarkAccess.canRun}
								<li>
									<a href={startBenchmarkHref(project._id)} class={sectionClass(false)}>
										New benchmark
									</a>
								</li>
							{/if}
						{:else}
							{#each items as item (item.id)}
								{@const current = itemIsCurrent(project._id, item)}
								<li>
									<a
										href={item.detailHref ?? item.href}
										class="block rounded-md px-2 py-1.5 {current
											? 'bg-brand-50 dark:bg-brand-950/40'
											: 'hover:bg-slate-100 dark:hover:bg-gray-800'}"
										aria-current={current ? "page" : undefined}
										aria-label="{item.kindLabel}: {item.name}, {item.statusLabel}"
									>
										<span
											class="block truncate text-sm {current
												? 'font-medium text-brand-700 dark:text-brand-300'
												: 'text-slate-800 dark:text-slate-200'}"
										>
											{item.name}
										</span>
										<span class="mt-0.5 flex items-center gap-1.5">
											<span class="text-[11px] text-slate-500 dark:text-slate-400">
												{item.kind === "benchmark" ? "Benchmark" : "Quick Compare"}
											</span>
											<span class="badge {item.statusClass} px-1.5 py-0 text-[10px]">
												{item.statusLabel}
											</span>
										</span>
									</a>
								</li>
							{/each}
							{#if access.quickCompare && quickCompareAccess.canRun}
								<li>
									<a
										href={FIND_ROUTES.projectQuickCompareNew(project._id)}
										class={sectionClass(false)}
									>
										New Quick Compare
									</a>
								</li>
							{/if}
							{#if access.benchmarks && benchmarkAccess.canRun}
								<li>
									<a href={startBenchmarkHref(project._id)} class={sectionClass(false)}>
										New benchmark
									</a>
								</li>
							{/if}
						{/if}
					</ul>
				{/if}
		</li>
	{/each}
</ul>
