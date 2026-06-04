<script lang="ts">
	import PlanUsageLimitsPanel from "../billing/PlanUsageLimitsPanel.svelte";
	import type { PlanUsageSummary } from "../../lib/modules/billing/billing.service";
	import DashboardNotificationsPanel from "./DashboardNotificationsPanel.svelte";
	import RecentlyUpdatedWorkspacesStrip from "../find/RecentlyUpdatedWorkspacesStrip.svelte";
	import type { RecentWorkspaceItem } from "../find/RecentlyUpdatedWorkspacesStrip.svelte";
	import { FIND_ROUTES, formatWorkspaceStatsSubtitle } from "../../lib/find";
	import { REGISTRY_ROUTES } from "../../lib/registry/routes";
	import type { DashboardNotification } from "../../lib/dashboard/notifications";

	interface Props {
		orgId: string;
		userName: string;
		activeTeamId?: string;
		activeTeamName?: string;
		/** When false, the Team Members stat card is hidden (e.g. for viewer role). */
		showMembersCard?: boolean;
		/** Org admins / billing.view: show plan limits and upgrade path */
		showPlanUsage?: boolean;
	}

	let {
		orgId,
		userName,
		activeTeamId,
		activeTeamName,
		showMembersCard = true,
		showPlanUsage = false,
	}: Props = $props();

	interface WorkspaceStats {
		total: number;
		inProgress: number;
		saved: number;
		monitoring: number;
	}

	interface DashboardStats {
		workspaces: WorkspaceStats;
		members: { total: number };
		datasets: { total: number };
		collections: { total: number };
	}

	interface GettingStarted {
		hasWorkspace: boolean;
		hasDataset: boolean;
		hasEvaluation: boolean;
	}

	interface DashboardData {
		stats: DashboardStats;
		recentWorkspaces: RecentWorkspaceItem[];
		gettingStarted: GettingStarted;
		notifications: DashboardNotification[];
		planUsage: PlanUsageSummary | null;
	}

	let data = $state<DashboardData | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	let accountDeleted = $state(false);
	let restoreLoading = $state(false);
	let restoreError = $state<string | null>(null);

	let isNewUser = $derived(
		data ? !data.gettingStarted.hasWorkspace && !data.gettingStarted.hasDataset && !data.gettingStarted.hasEvaluation : false,
	);

	let completedSteps = $derived(
		data
			? [data.gettingStarted.hasWorkspace, data.gettingStarted.hasDataset, data.gettingStarted.hasEvaluation].filter(Boolean).length
			: 0,
	);

	let showGettingStarted = $derived(
		!loading && data !== null && (isNewUser || completedSteps < 3),
	);

	let recentWorkspaces = $derived(data?.recentWorkspaces ?? []);
	let notifications = $derived(data?.notifications ?? []);
	let planUsage = $derived(showPlanUsage ? (data?.planUsage ?? null) : null);

	$effect(() => {
		fetchDashboard();
	});

	async function fetchDashboard() {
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
			data = await res.json();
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
			const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; code?: string } | null;
			if (!res.ok) {
				restoreError = body?.error ?? "Failed to restore account.";
				restoreLoading = false;
				return;
			}
			accountDeleted = false;
			restoreLoading = false;
			fetchDashboard();
		} catch (e) {
			restoreError = e instanceof Error ? e.message : "Failed to restore account.";
			restoreLoading = false;
		}
	}

	const baseStatCards = [
		{
			key: "workspaces",
			label: "Workspaces",
			icon: "M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75",
			href: FIND_ROUTES.hubWithFilter("all"),
			color: "text-purple-600 dark:text-purple-400",
		},
		{
			key: "datasets",
			label: "Datasets",
			icon: "M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125",
			href: FIND_ROUTES.datasets,
			color: "text-emerald-600 dark:text-emerald-400",
		},
		{
			key: "collections",
			label: "Model collections",
			icon: "M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z",
			href: REGISTRY_ROUTES.collections(),
			color: "text-sky-600 dark:text-sky-400",
		},
		{
			key: "members",
			label: "Team Members",
			icon: "M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z",
			href: "/app/members",
			color: "text-amber-600 dark:text-amber-400",
		},
	] as const;

	const statCards = $derived(
		showMembersCard ? baseStatCards : baseStatCards.filter((c) => c.key !== "members"),
	);

	function getStatValue(key: string): number {
		if (!data) return 0;
		switch (key) {
			case "workspaces": return data.stats.workspaces.total;
			case "datasets": return data.stats.datasets.total;
			case "collections": return data.stats.collections.total;
			case "members": return data.stats.members.total;
			default: return 0;
		}
	}

	function getStatSub(key: string): string | null {
		if (!data) return null;
		if (key === "workspaces") {
			return formatWorkspaceStatsSubtitle(data.stats.workspaces);
		}
		if (key === "collections" && data.stats.collections.total > 0) {
			return "View and manage";
		}
		return null;
	}
</script>

<div class="p-6 lg:p-8 space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
			Welcome back, {userName}
		</h1>
		{#if activeTeamName}
			<p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
				Active Team: <strong>{activeTeamName}</strong>
			</p>
		{/if}
	</div>

	{#if showPlanUsage}
		<PlanUsageLimitsPanel {planUsage} loading={loading} compact={false} />
	{/if}

	{#if accountDeleted}
		<div class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-6">
			<h2 class="text-lg font-semibold text-amber-900 dark:text-amber-100">Account deleted</h2>
			<p class="mt-2 text-sm text-slate-700 dark:text-slate-300">
				Your account has been deleted. You can restore it now to continue using the app with the same account, or sign up again later with a new account.
			</p>
			<div class="mt-4 flex flex-wrap items-center gap-3">
				<button
					type="button"
					onclick={handleRestoreAccount}
					disabled={restoreLoading}
					class="inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 disabled:opacity-50 dark:focus:ring-offset-gray-900"
				>
					{restoreLoading ? "Restoring…" : "Restore account"}
				</button>
			</div>
			{#if restoreError}
				<p class="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">{restoreError}</p>
			{/if}
		</div>
	{:else if error}
		<div class="card card-body">
			<div class="flex items-center gap-3 text-danger">
				<svg class="w-5 h-5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
				</svg>
				<p class="text-sm">{error}</p>
				<button class="btn btn--ghost text-sm ml-auto" onclick={fetchDashboard}>Retry</button>
			</div>
		</div>
	{/if}

	<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
		{#each statCards as card}
			<a href={card.href} class="card card-body hover:shadow-md group">
				{#if loading}
					<div class="animate-pulse space-y-3">
						<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-20"></div>
						<div class="h-8 bg-slate-200 dark:bg-gray-700 rounded w-12"></div>
					</div>
				{:else}
					<div class="flex items-start justify-between">
						<div>
							<p class="text-sm font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
							<p class="text-3xl font-bold text-slate-900 dark:text-white mt-1">
								{getStatValue(card.key)}
							</p>
							{#if getStatSub(card.key)}
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{getStatSub(card.key)}</p>
							{/if}
						</div>
						<div class="{card.color} opacity-80 group-hover:opacity-100 transition-opacity">
							<svg class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d={card.icon} />
							</svg>
						</div>
					</div>
				{/if}
			</a>
		{/each}
	</div>

	<RecentlyUpdatedWorkspacesStrip workspaces={recentWorkspaces} {loading} />

	<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
		<div class="{showGettingStarted ? 'lg:col-span-2' : 'lg:col-span-3'}">
			<DashboardNotificationsPanel {notifications} {loading} />
		</div>

		{#if showGettingStarted && data}
			<div class="card">
				<div class="card-header">
					<h2 class="text-base font-semibold text-slate-900 dark:text-white">Getting started</h2>
					<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
						{completedSteps} of 3 complete
					</p>
				</div>
				<div class="card-body">
					<div class="h-1.5 bg-slate-100 dark:bg-gray-700 rounded-full mb-4 overflow-hidden">
						<div
							class="h-full bg-brand-600 rounded-full transition-all duration-500"
							style="width: {(completedSteps / 3) * 100}%"
						></div>
					</div>
					<div class="space-y-3">
						<a href={FIND_ROUTES.new} class="flex items-center gap-3 text-sm group">
							{#if data.gettingStarted.hasWorkspace}
								<span class="flex items-center justify-center w-5 h-5 rounded-full bg-success text-white shrink-0">
									<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
								</span>
								<span class="text-slate-400 dark:text-slate-500 line-through">Create a workspace</span>
							{:else}
								<span class="flex items-center justify-center w-5 h-5 rounded-full border-2 border-slate-300 dark:border-gray-600 shrink-0 group-hover:border-brand-500"></span>
								<span class="text-slate-700 dark:text-slate-300 group-hover:text-brand-600">Create a workspace</span>
							{/if}
						</a>
						<a href={FIND_ROUTES.datasets} class="flex items-center gap-3 text-sm group">
							{#if data.gettingStarted.hasDataset}
								<span class="flex items-center justify-center w-5 h-5 rounded-full bg-success text-white shrink-0">
									<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
								</span>
								<span class="text-slate-400 dark:text-slate-500 line-through">Golden dataset (optional)</span>
							{:else}
								<span class="flex items-center justify-center w-5 h-5 rounded-full border-2 border-slate-300 dark:border-gray-600 shrink-0 group-hover:border-brand-500"></span>
								<span class="text-slate-700 dark:text-slate-300 group-hover:text-brand-600">Golden dataset (optional)</span>
							{/if}
						</a>
						<a href="/app/workspaces" class="flex items-center gap-3 text-sm group">
							{#if data.gettingStarted.hasEvaluation}
								<span class="flex items-center justify-center w-5 h-5 rounded-full bg-success text-white shrink-0">
									<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
								</span>
								<span class="text-slate-400 dark:text-slate-500 line-through">Evaluate on your data</span>
							{:else}
								<span class="flex items-center justify-center w-5 h-5 rounded-full border-2 border-slate-300 dark:border-gray-600 shrink-0 group-hover:border-brand-500"></span>
								<span class="text-slate-700 dark:text-slate-300 group-hover:text-brand-600">Evaluate on your data</span>
							{/if}
						</a>
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>
