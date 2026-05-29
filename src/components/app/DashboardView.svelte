<script lang="ts">
	import CreditBalance from "./CreditBalance.svelte";
	import WorkspaceFlowExplainer from "../find/WorkspaceFlowExplainer.svelte";
	import {
		FIND_ROUTES,
		listWorkspaces,
		getWorkspaceProgress,
		getWorkspaceResumeUrl,
		progressStageClass,
		formatWorkspaceStatsSubtitle,
		type ScenarioWorkspace,
	} from "../../lib/find";

	interface Props {
		orgId: string;
		userName: string;
		activeTeamId?: string;
		activeTeamName?: string;
		/** When false, the Team Members stat card is hidden (e.g. for viewer role). */
		showMembersCard?: boolean;
	}

	let { orgId, userName, activeTeamId, activeTeamName, showMembersCard = true }: Props = $props();

	interface EvalStats {
		total: number;
		completed: number;
		running: number;
	}

	interface WorkspaceStats {
		total: number;
		inProgress: number;
		saved: number;
		monitoring: number;
	}

	interface DashboardStats {
		evaluations: EvalStats;
		workspaces: WorkspaceStats;
		members: { total: number };
		decisions: { total: number };
		datasets: { total: number };
	}

	interface RecentDecision {
		evaluationId: string;
		evaluationName: string;
		status: string;
		completedAt: string | null;
		createdAt: string;
		tierChosen: string | null;
		modelName: string | null;
		providerName: string | null;
	}

	interface GettingStarted {
		hasWorkspace: boolean;
		hasDataset: boolean;
		hasEvaluation: boolean;
	}

	interface DriftNotification {
		alertId: string;
		type: string;
		severity: string;
		status: string;
		presetId?: string;
		presetName?: string;
		message: string;
		detectedAt: string;
	}

	interface MonitoringWorkspace {
		presetId: string;
		name: string;
		scenarioId?: string;
	}

	interface DashboardData {
		stats: DashboardStats;
		recentDecisions: RecentDecision[];
		gettingStarted: GettingStarted;
		driftNotifications?: DriftNotification[];
		monitoringWorkspaces?: MonitoringWorkspace[];
	}

	let data = $state<DashboardData | null>(null);
	let workspaces = $state<ScenarioWorkspace[]>([]);
	let workspacesLoading = $state(true);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const inProgressWorkspaces = $derived(
		workspaces.filter((w) => {
			const stage = getWorkspaceProgress(w).stage;
			return stage !== "saved" && stage !== "monitoring";
		}),
	);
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

	$effect(() => {
		fetchDashboard();
	});

	async function fetchWorkspaces() {
		if (!activeTeamId) {
			workspaces = [];
			return;
		}
		workspacesLoading = true;
		try {
			workspaces = await listWorkspaces(orgId, activeTeamId);
		} catch {
			workspaces = [];
		} finally {
			workspacesLoading = false;
		}
	}

	async function fetchDashboard() {
		loading = true;
		error = null;
		accountDeleted = false;
		void fetchWorkspaces();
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

	function formatDate(iso: string | null): string {
		if (!iso) return "—";
		const d = new Date(iso);
		return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
	}

	function timeAgo(iso: string | null): string {
		if (!iso) return "";
		const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
		if (seconds < 60) return "just now";
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		const days = Math.floor(hours / 24);
		return `${days}d ago`;
	}

	const baseStatCards = [
		{
			key: "evaluations",
			label: "Evaluations",
			icon: "M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z",
			href: FIND_ROUTES.hubLibraryTab("evaluations"),
			color: "text-brand-600",
		},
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
			href: FIND_ROUTES.hubLibraryTab("datasets"),
			color: "text-emerald-600 dark:text-emerald-400",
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
			case "evaluations": return data.stats.evaluations.total;
			case "workspaces": return data.stats.workspaces.total;
			case "datasets": return data.stats.datasets.total;
			case "members": return data.stats.members.total;
			default: return 0;
		}
	}

	function getStatSub(key: string): string | null {
		if (!data) return null;
		if (key === "evaluations") {
			const { completed, running } = data.stats.evaluations;
			const parts: string[] = [];
			if (completed > 0) parts.push(`${completed} completed`);
			if (running > 0) parts.push(`${running} running`);
			return parts.length > 0 ? parts.join(", ") : null;
		}
		if (key === "workspaces") {
			return formatWorkspaceStatsSubtitle(data.stats.workspaces);
		}
		return null;
	}
</script>

<div class="p-6 lg:p-8 space-y-8">
	<!-- Welcome header -->
	<div>
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
			Welcome back, {userName}
		</h1>
		<p class="text-slate-600 dark:text-slate-400 mt-1">
			Here's what's happening across your organization.
		</p>
		<div class="mt-3">
			<CreditBalance orgId={orgId} compact={false} showLink={true} />
		</div>
	</div>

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

	<!-- Workspaces hub -->
	<div class="card overflow-hidden border-primary/20">
		<div class="card-header bg-gradient-to-r from-brand-50/80 to-transparent dark:from-brand-950/30">
			<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Workspaces</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
						Shortlist models, evaluate them, save your production choice, and monitor drift across application scenarios.
					</p>
					{#if !loading && data && data.stats.workspaces.total > 0}
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
							{data.stats.workspaces.total} workspace{data.stats.workspaces.total === 1 ? "" : "s"}
							{#if formatWorkspaceStatsSubtitle(data.stats.workspaces)}
								· {formatWorkspaceStatsSubtitle(data.stats.workspaces)}
							{/if}
						</p>
					{/if}
				</div>
				<a href={FIND_ROUTES.new} class="btn btn--primary shrink-0">Start a scenario</a>
			</div>
		</div>
		<div class="card-body space-y-4">
			<WorkspaceFlowExplainer compact dismissible={false} />
			{#if workspacesLoading}
				<div class="h-16 bg-slate-100 dark:bg-gray-800 rounded animate-pulse"></div>
			{:else if inProgressWorkspaces.length > 0}
				<div>
					<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
						Resume ({inProgressWorkspaces.length} in progress)
					</p>
					<ul class="space-y-2">
						{#each inProgressWorkspaces.slice(0, 5) as ws (ws._id)}
							{@const progress = getWorkspaceProgress(ws)}
							<li>
								<a
									href={getWorkspaceResumeUrl(ws)}
									class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-gray-700 px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800/50"
								>
									<span class="text-sm font-medium text-slate-900 dark:text-white truncate">
										{ws.name}
									</span>
									<span class="badge text-xs shrink-0 {progressStageClass(progress.stage)}">
										{progress.label}
									</span>
								</a>
							</li>
						{/each}
					</ul>
					{#if inProgressWorkspaces.length > 5}
						<a
							href={FIND_ROUTES.hubWithFilter("in_progress")}
							class="text-xs text-primary mt-2 inline-block hover:underline"
						>
							View all in progress →
						</a>
					{/if}
					{#if inProgressWorkspaces.length > 0 && inProgressWorkspaces.length <= 5 && data && data.stats.workspaces.total > inProgressWorkspaces.length}
						<a
							href={FIND_ROUTES.hubWithFilter("all")}
							class="text-xs text-primary mt-2 inline-block hover:underline"
						>
							View all {data.stats.workspaces.total} workspaces →
						</a>
					{/if}
				</div>
			{:else}
				<p class="text-sm text-slate-600 dark:text-slate-400">
					No active workspaces yet. Pick a scenario to start shortlisting models.
				</p>
			{/if}
		</div>
	</div>

	<!-- Stats grid -->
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

	{#if !loading && data && (data.driftNotifications?.length ?? 0) > 0}
		<div class="card border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20">
			<div class="card-header flex items-center justify-between">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white">Drift alerts</h2>
				<a
					href={FIND_ROUTES.hubWithFilter("all")}
					class="text-sm text-brand-600 hover:text-brand-500 font-medium"
				>
					All workspaces
				</a>
			</div>
			<div class="card-body divide-y divide-amber-100 dark:divide-amber-900/30 -my-2">
				{#each data.driftNotifications ?? [] as alert (alert.alertId)}
					<a
						href={alert.presetId ? FIND_ROUTES.saved(alert.presetId) : FIND_ROUTES.hubWithFilter("saved")}
						class="py-3 flex items-start gap-3 hover:bg-amber-100/50 dark:hover:bg-amber-950/30 -mx-2 px-2 rounded-lg transition-colors"
					>
						<span
							class="badge text-xs shrink-0 {alert.severity === 'critical'
								? 'badge--danger'
								: alert.severity === 'warning'
									? 'badge--warning'
									: 'badge--info'}"
						>
							{alert.type.replace('_', ' ')}
						</span>
						<div class="min-w-0 flex-1">
							<p class="text-sm font-medium text-slate-900 dark:text-white">
								{alert.presetName ?? 'Scenario workspace'}
							</p>
							<p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{alert.message}</p>
						</div>
						<span class="text-xs text-slate-400 shrink-0 tabular-nums">
							{timeAgo(alert.detectedAt)}
						</span>
					</a>
				{/each}
			</div>
		</div>
	{/if}

	{#if !loading && data && (data.monitoringWorkspaces?.length ?? 0) > 0}
		<div class="card">
			<div class="card-header">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white">Monitoring</h2>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					Scenarios with drift watch enabled
				</p>
			</div>
			<div class="card-body flex flex-wrap gap-2">
				{#each data.monitoringWorkspaces ?? [] as ws (ws.presetId)}
					<a
						href={FIND_ROUTES.saved(ws.presetId)}
						class="badge badge--success text-xs hover:opacity-90"
					>
						{ws.name}
					</a>
				{/each}
			</div>
		</div>
	{/if}

	<!-- Two-column layout: Recent decisions + Quick actions / Getting started -->
	<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
		<!-- Recent decisions (wider) -->
		<div class="lg:col-span-2 card">
			<div class="card-header flex items-center justify-between">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white">Recent Evaluations</h2>
				<a href={FIND_ROUTES.hubLibraryTab("evaluations")} class="text-sm text-brand-600 hover:text-brand-500 font-medium">View all</a>
			</div>
			<div class="card-body">
				{#if loading}
					<div class="space-y-4">
						{#each Array(3) as _}
							<div class="animate-pulse flex gap-4">
								<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded flex-1"></div>
								<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-20"></div>
								<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-16"></div>
							</div>
						{/each}
					</div>
				{:else if data && data.recentDecisions.length > 0}
					<div class="divide-y divide-slate-100 dark:divide-gray-700 -my-2">
						{#each data.recentDecisions as decision}
							<div class="py-3 flex items-center gap-4">
								<div class="flex-1 min-w-0">
									<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
										{decision.evaluationName}
									</p>
									<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
										{#if decision.modelName}
											{decision.modelName}
											{#if decision.providerName}
												<span class="text-slate-400 dark:text-slate-500">via {decision.providerName}</span>
											{/if}
										{:else}
											Completed evaluation
										{/if}
									</p>
								</div>
								{#if decision.tierChosen}
									<span class="badge badge--info shrink-0">{decision.tierChosen}</span>
								{/if}
								<span class="text-xs text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
									{timeAgo(decision.completedAt ?? decision.createdAt)}
								</span>
							</div>
						{/each}
					</div>
				{:else}
					<div class="text-center py-8">
						<svg class="w-10 h-10 text-slate-300 dark:text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
						</svg>
						<p class="text-sm text-slate-500 dark:text-slate-400">No evaluations yet</p>
						<p class="text-xs text-slate-400 dark:text-slate-500 mt-1 mb-3">
							Complete the Find models journey to compare candidates on your data
						</p>
						<a href="/app/workspaces" class="btn btn--primary text-sm inline-flex">Workspaces</a>
					</div>
				{/if}
			</div>
		</div>

		<!-- Right column: Quick actions + Getting started -->
		<div class="space-y-6">
			<!-- Quick actions -->
			<div class="card">
				<div class="card-header">
					<h2 class="text-base font-semibold text-slate-900 dark:text-white">Quick Actions</h2>
				</div>
				<div class="card-body space-y-2">
					<a href={FIND_ROUTES.hubWithFilter("in_progress")} class="btn btn--primary w-full justify-start gap-2">
						<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.091-3.091L2.25 12l2.846-.813a4.5 4.5 0 003.091-3.091L9 5.25l.813 2.846a4.5 4.5 0 003.091 3.091L15.75 12l-2.846.813a4.5 4.5 0 00-3.091 3.091z" />
						</svg>
						Workspaces
					</a>
					<a href={FIND_ROUTES.hubLibraryTab("datasets")} class="btn btn--secondary w-full justify-start gap-2">
						<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
						</svg>
						Upload Dataset
					</a>
					<a href={FIND_ROUTES.new} class="btn btn--secondary w-full justify-start gap-2">
						<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z" />
						</svg>
						New scenario
					</a>
				</div>
			</div>

			<!-- Getting started checklist -->
			{#if !loading && data && (isNewUser || completedSteps < 3)}
				<div class="card">
					<div class="card-header">
						<h2 class="text-base font-semibold text-slate-900 dark:text-white">Getting started</h2>
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
							{completedSteps} of 3 · Model selection journey
						</p>
					</div>
					<div class="card-body">
						<!-- Progress bar -->
						<div class="h-1.5 bg-slate-100 dark:bg-gray-700 rounded-full mb-4 overflow-hidden">
							<div
								class="h-full bg-brand-600 rounded-full transition-all duration-500"
								style="width: {(completedSteps / 3) * 100}%"
							></div>
						</div>
						<div class="space-y-3">
							<a
								href={FIND_ROUTES.new}
								class="flex items-center gap-3 text-sm group"
							>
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
							<a
								href={FIND_ROUTES.hubLibraryTab("datasets")}
								class="flex items-center gap-3 text-sm group"
							>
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
</div>
