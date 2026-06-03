<script lang="ts">
	import type { DashboardNotification } from "../../lib/dashboard/notifications";

	interface Props {
		notifications: DashboardNotification[];
		loading?: boolean;
	}

	let { notifications, loading = false }: Props = $props();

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

	function typeLabel(type: DashboardNotification["type"]): string {
		switch (type) {
			case "drift":
				return "Drift";
			case "evaluation_completed":
				return "Evaluation";
			case "evaluation_running":
				return "Running";
		}
	}

	function badgeClass(severity: DashboardNotification["severity"]): string {
		if (severity === "critical") return "badge--danger";
		if (severity === "warning") return "badge--warning";
		return "badge--info";
	}
</script>

<div class="card h-full">
	<div class="card-header">
		<h2 class="text-base font-semibold text-slate-900 dark:text-white">Notifications</h2>
		<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
			Evaluations, drift alerts, and other system updates
		</p>
	</div>
	<div class="card-body">
		{#if loading}
			<div class="space-y-4">
				{#each Array(4) as _}
					<div class="animate-pulse flex gap-3">
						<div class="h-5 w-16 bg-slate-200 dark:bg-gray-700 rounded"></div>
						<div class="flex-1 space-y-2">
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-3/4"></div>
							<div class="h-3 bg-slate-200 dark:bg-gray-700 rounded w-1/2"></div>
						</div>
					</div>
				{/each}
			</div>
		{:else if notifications.length > 0}
			<ul class="divide-y divide-slate-100 dark:divide-gray-700 -my-2">
				{#each notifications as item (item.id)}
					<li>
						<a
							href={item.href}
							class="py-3 flex items-start gap-3 hover:bg-slate-50 dark:hover:bg-gray-800/50 -mx-2 px-2 rounded-lg transition-colors"
						>
							<span class="badge text-xs shrink-0 {badgeClass(item.severity)}">
								{typeLabel(item.type)}
							</span>
							<div class="min-w-0 flex-1">
								<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
									{item.title}
								</p>
								<p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
									{item.message}
								</p>
							</div>
							<span class="text-xs text-slate-400 shrink-0 tabular-nums">
								{timeAgo(item.occurredAt)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<div class="text-center py-8">
				<p class="text-sm text-slate-500 dark:text-slate-400">No notifications yet</p>
				<p class="text-xs text-slate-400 dark:text-slate-500 mt-1">
					Completed evaluations and drift alerts will appear here.
				</p>
			</div>
		{/if}
	</div>
</div>
