<script lang="ts">
	/** Header bell: the signed-in member's own notifications in this org. */
	interface NotificationItem {
		id: string;
		title: string;
		message: string;
		href: string;
		severity: "info" | "warning" | "critical";
		read: boolean;
		createdAt: string;
	}

	let { orgId }: { orgId: string } = $props();
	const panelId = $props.id();

	let open = $state(false);
	let items = $state<NotificationItem[]>([]);
	let unread = $state(0);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let root: HTMLDivElement;

	async function load() {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/notifications`);
			if (!res.ok) throw new Error("Could not load notifications");
			const data = (await res.json()) as { unread: number; notifications: NotificationItem[] };
			items = data.notifications;
			unread = data.unread;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load notifications";
		} finally {
			loading = false;
		}
	}

	async function markRead(id?: string) {
		await fetch(`/api/orgs/${orgId}/notifications`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(id ? { id } : {}),
		}).catch(() => undefined);
		const wasUnread = id ? items.some((item) => item.id === id && !item.read) : false;
		items = items.map((item) => (!id || item.id === id ? { ...item, read: true } : item));
		unread = id ? Math.max(0, unread - (wasUnread ? 1 : 0)) : 0;
	}

	function toggle() {
		open = !open;
		if (open) void load();
	}

	function onDocumentClick(event: MouseEvent) {
		if (open && root && !root.contains(event.target as Node)) open = false;
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === "Escape") open = false;
	}

	function when(iso: string): string {
		return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
	}

	$effect(() => {
		void load();
	});

	/** Other pages (the dashboard's "All notifications") open the panel with this event. */
	$effect(() => {
		const onOpenRequest = () => {
			if (!open) toggle();
		};
		window.addEventListener("ws-open-notifications", onOpenRequest);
		return () => window.removeEventListener("ws-open-notifications", onOpenRequest);
	});
</script>

<svelte:document onclick={onDocumentClick} onkeydown={onKey} />

<div bind:this={root}>
	<button
		type="button"
		class="relative grid size-11 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-gray-800 dark:hover:text-slate-200"
		aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
		aria-expanded={open}
		aria-controls={panelId}
		onclick={toggle}
	>
		<svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
		</svg>
		{#if unread > 0}
			<span class="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-semibold text-white" aria-hidden="true">
				{unread > 9 ? "9+" : unread}
			</span>
		{/if}
	</button>
	{#if open}
		<div
			id={panelId}
			class="absolute right-0 top-full z-50 mt-1 w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border border-slate-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
			role="region"
			aria-label="Notifications"
		>
			<div class="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-gray-700">
				<p class="text-sm font-semibold text-slate-900 dark:text-white">Notifications</p>
				{#if unread > 0}
					<button type="button" class="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300" onclick={() => markRead()}>Mark all read</button>
				{/if}
			</div>
			{#if loading && items.length === 0}
				<p class="px-3 py-4 text-sm text-slate-500" role="status">Loading…</p>
			{:else if error}
				<p class="px-3 py-4 text-sm text-danger" role="alert">{error}</p>
			{:else if items.length === 0}
				<p class="px-3 py-4 text-sm text-slate-500 dark:text-slate-400">Nothing yet. Approvals, drift alerts and finished runs that involve you show up here.</p>
			{:else}
				<ul class="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-gray-800">
					{#each items as item (item.id)}
						<li>
							<a
								href={item.href}
								class="block px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800 {item.read ? '' : 'bg-brand-50/60 dark:bg-brand-900/20'}"
								onclick={() => markRead(item.id)}
							>
								<p class="text-sm font-medium text-slate-900 dark:text-white">
									{#if !item.read}<span class="sr-only">Unread: </span>{/if}{item.title}
								</p>
								<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{item.message}</p>
								<p class="mt-1 text-[11px] text-slate-400">{when(item.createdAt)}</p>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
			<div class="border-t border-slate-200 px-3 py-2 text-right dark:border-gray-700">
				<a href="/app/settings?tab=profile#notification-settings" class="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300">Notification settings</a>
			</div>
		</div>
	{/if}
</div>
