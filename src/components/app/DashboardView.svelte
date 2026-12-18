<script lang="ts">
	/**
	 * The dashboard: what waits on the reader across projects first, then the most recently active
	 * projects, a few counts, recent activity and plan usage. Project numbers come from the same
	 * summaries as the Projects page, so they match each project's tabs.
	 */
	import PlanUsageLimitsPanel from "../billing/PlanUsageLimitsPanel.svelte";
	import type { PlanUsageSummary } from "../../lib/features/billing/workflows/accounts/billing.service";
	import NeedsYouPanel from "../find/NeedsYouPanel.svelte";
	import { FIND_ROUTES } from "../../lib/find";
	import { isArchivedProject } from "../../lib/find/project-stats";
	import { loadProjectSummaries, type ProjectSummary } from "../../lib/find/project-summaries";
	import { formatProjectRelativeTime } from "../../lib/find/project-home";
	import { TONE_BADGE } from "../../lib/find/project-tab-views";
	import type { DashboardNotification } from "../../lib/dashboard/notifications";

	interface Props {
		orgId: string;
		userName: string;
		activeTeamId?: string;
		/** When false, the members count is hidden (e.g. for viewers). */
		showMembersCard?: boolean;
		/** Org admins / billing.view: show plan limits and upgrade path. */
		showPlanUsage?: boolean;
	}

	let { orgId, userName, activeTeamId, showMembersCard = true, showPlanUsage = false }: Props = $props();

	interface DashboardData {
		members: { total: number };
		notifications: DashboardNotification[];
		planUsage: PlanUsageSummary | null;
	}

	const RECENT_LIMIT = 5;

	let data = $state<DashboardData | null>(null);
	let summaries = $state.raw<ProjectSummary[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let accountDeleted = $state(false);
	let restoreLoading = $state(false);
	let restoreError = $state<string | null>(null);

	const active = $derived(summaries.filter(({ project }) => !isArchivedProject(project)));
	const recent = $derived(
		[...active]
			.sort((a, b) => (Date.parse(b.view.lastActivityAt) || 0) - (Date.parse(a.view.lastActivityAt) || 0))
			.slice(0, RECENT_LIMIT),
	);
	const totals = $derived(
		active.reduce(
			(sum, { view }) => ({ comparisons: sum.comparisons + view.comparisonCount, watches: sum.watches + view.watchCount }),
			{ comparisons: 0, watches: 0 },
		),
	);
	const firstRun = $derived(!loading && !error && data !== null && summaries.length === 0);
	const notifications = $derived(data?.notifications ?? []);
	const planUsage = $derived(showPlanUsage ? (data?.planUsage ?? null) : null);

	$effect(() => {
		void load();
	});

	async function load() {
		loading = true;
		error = null;
		accountDeleted = false;
		try {
			const res = await fetch(`/api/orgs/${orgId}/dashboard`);
			if (!res.ok) {
				const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
				if (res.status === 401 && body?.code === "ACCOUNT_DELETED") {
					accountDeleted = true;
					return;
				}
				error = body?.error ?? `Failed to load dashboard (${res.status})`;
				return;
			}
			const [dashboard, projectSummaries] = await Promise.all([
				res.json() as Promise<DashboardData>,
				activeTeamId ? loadProjectSummaries(orgId, activeTeamId) : Promise.resolve([]),
			]);
			data = dashboard;
			summaries = projectSummaries;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load dashboard";
		} finally {
			loading = false;
		}
	}

	async function handleRestoreAccount() {
		restoreError = null;
		restoreLoading = true;
		try {
			const res = await fetch("/api/account/restore", { method: "POST" });
			const body = (await res.json().catch(() => null)) as { error?: string } | null;
			if (!res.ok) {
				restoreError = body?.error ?? "Failed to restore account.";
				return;
			}
			accountDeleted = false;
			void load();
		} catch (e) {
			restoreError = e instanceof Error ? e.message : "Failed to restore account.";
		} finally {
			restoreLoading = false;
		}
	}

	function activityLabel(type: DashboardNotification["type"]): string {
		if (type === "drift") return "Watch";
		if (type === "benchmark_running") return "Running";
		return "Benchmark";
	}

	function activityBadge(severity: DashboardNotification["severity"]): string {
		if (severity === "critical") return "badge--danger";
		if (severity === "warning") return "badge--warning";
		return "badge--info";
	}

	/** The header bell holds every notification; this asks it to open. */
	function openNotifications(event: MouseEvent) {
		// Keep this click from reaching the bell's "click outside closes" handler.
		event.stopPropagation();
		window.dispatchEvent(new CustomEvent("ws-open-notifications"));
	}
</script>

<div class="space-y-6">
	<h1 class="page-title">Welcome back, {userName}</h1>

	{#if accountDeleted}
		<div class="notice notice--warning">
			<p class="font-semibold">Account deleted</p>
			<p class="mt-1">
				Your account has been deleted. You can restore it now to continue using the app with the same account, or sign up again later with a new account.
			</p>
			<button type="button" class="btn btn--primary mt-3" aria-busy={restoreLoading} disabled={restoreLoading} onclick={handleRestoreAccount}>
				{restoreLoading ? "Restoring…" : "Restore account"}
			</button>
			{#if restoreError}
				<p class="text-error mt-2" role="alert">{restoreError}</p>
			{/if}
		</div>
	{:else if error}
		<div class="notice notice--danger" role="alert">
			{error}
			<button type="button" class="ml-2 font-medium underline" onclick={load}>Retry</button>
		</div>
	{:else if loading}
		<div class="space-y-4" role="status" aria-label="Loading dashboard">
			<div class="h-28 animate-pulse rounded-card border border-line bg-surface-muted"></div>
			<div class="h-48 animate-pulse rounded-card border border-line bg-surface-muted"></div>
		</div>
	{:else if firstRun}
		<section class="panel panel--accent p-6" aria-labelledby="first-run-title">
			<p class="eyebrow eyebrow--accent">Get started</p>
			<h2 id="first-run-title" class="section-title">Create your first project</h2>
			<p class="mt-1 max-w-xl text-sm text-ink-muted">
				A project holds one use of AI in your product, such as support replies or document Q&amp;A. Inside it you compare models on your prompts, choose one and watch it.
			</p>
			<a href={FIND_ROUTES.new} class="btn btn--primary mt-4">Create project</a>
		</section>
	{:else}
		<NeedsYouPanel summaries={active} emptyText="Nothing needs you right now." />

		<section class="panel" aria-labelledby="recent-projects-title">
			<div class="flex items-center justify-between gap-3">
				<h2 id="recent-projects-title" class="section-title">Recent projects</h2>
				<a href={FIND_ROUTES.hub} class="link text-sm">All projects →</a>
			</div>
			<ul class="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
				{#each recent as { project, view } (project._id)}
					<li>
						<a href={FIND_ROUTES.project(project._id)} class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface-muted">
							<span class="min-w-0 flex-1">
								<span class="block wrap-anywhere text-sm font-medium text-ink">{project.name}</span>
								<span class="block text-xs text-ink-subtle">
									{view.facts.join(" · ") || "Nothing yet"} · {formatProjectRelativeTime(view.lastActivityAt)}
								</span>
							</span>
							<span class="badge {TONE_BADGE[view.status.tone]} shrink-0">{view.status.label}</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>

		<dl class="grid grid-cols-2 gap-3 {showMembersCard ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}">
			<div class="stat">
				<dt class="stat-label">Projects</dt>
				<dd class="stat-value">{active.length}</dd>
			</div>
			<div class="stat">
				<dt class="stat-label">Comparisons</dt>
				<dd class="stat-value">{totals.comparisons}</dd>
			</div>
			<div class="stat">
				<dt class="stat-label">Watched model choices</dt>
				<dd class="stat-value">{totals.watches}</dd>
			</div>
			{#if showMembersCard && data}
				<div class="stat">
					<dt class="stat-label">Organization members</dt>
					<dd class="stat-value">{data.members.total}</dd>
					<dd class="stat-note"><a href="/app/members" class="link">Manage</a></dd>
				</div>
			{/if}
		</dl>

		{#if notifications.length > 0}
			<section class="panel" aria-labelledby="activity-title">
				<div class="flex items-center justify-between gap-3">
					<h2 id="activity-title" class="section-title">Recent activity</h2>
					<button type="button" class="link text-sm" onclick={openNotifications}>All notifications</button>
				</div>
				<ul class="mt-3 divide-y divide-line">
					{#each notifications as item (item.id)}
						<li>
							<a href={item.href} class="-mx-2 flex items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-surface-muted">
								<span class="badge {activityBadge(item.severity)} shrink-0">{activityLabel(item.type)}</span>
								<span class="min-w-0 flex-1">
									<span class="block truncate text-sm font-medium text-ink">{item.title}</span>
									<span class="mt-0.5 block line-clamp-2 text-xs text-ink-muted">{item.message}</span>
								</span>
								<span class="shrink-0 text-xs tabular-nums text-ink-subtle">{formatProjectRelativeTime(item.occurredAt)}</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}

	{#if showPlanUsage && !accountDeleted}
		<PlanUsageLimitsPanel {planUsage} {loading} compact={false} />
	{/if}
</div>
