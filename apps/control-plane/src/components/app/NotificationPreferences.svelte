<script lang="ts">
	/** Which events reach the member in the app, for the current organization. */
	let { orgId }: { orgId: string } = $props();

	interface EventType {
		type: string;
		label: string;
	}

	let eventTypes = $state<EventType[]>([]);
	let muted = $state<Set<string>>(new Set());
	let loading = $state(true);
	let saving = $state(false);
	let status = $state<string | null>(null);
	let error = $state<string | null>(null);

	async function load() {
		try {
			const res = await fetch(`/api/orgs/${orgId}/notifications/preferences`);
			if (!res.ok) throw new Error("Could not load notification settings");
			const data = (await res.json()) as { eventTypes: EventType[]; mutedEventTypes: string[] };
			eventTypes = data.eventTypes;
			muted = new Set(data.mutedEventTypes);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load notification settings";
		} finally {
			loading = false;
		}
	}

	async function toggle(type: string, on: boolean) {
		const next = new Set(muted);
		if (on) next.delete(type);
		else next.add(type);
		saving = true;
		status = null;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/notifications/preferences`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ mutedEventTypes: [...next] }),
			});
			if (!res.ok) throw new Error("Could not save");
			muted = next;
			status = "Saved";
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save";
		} finally {
			saving = false;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<section id="notification-settings" class="card p-5" aria-labelledby="notification-settings-title">
	<h2 id="notification-settings-title" class="text-base font-semibold text-slate-900 dark:text-white">Notifications</h2>
	<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
		Choose what appears under the bell for this organization. If you can approve decisions, requests to approve one always arrive.
	</p>
	{#if loading}
		<p class="mt-3 text-sm text-slate-500" role="status">Loading…</p>
	{:else}
		<ul class="mt-3 space-y-2">
			{#each eventTypes as event (event.type)}
				<li>
					<label class="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
						<input
							type="checkbox"
							checked={!muted.has(event.type)}
							disabled={saving}
							onchange={(e) => toggle(event.type, (e.currentTarget as HTMLInputElement).checked)}
						/>
						{event.label}
					</label>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="mt-2 min-h-5 text-xs" aria-live="polite">
		{#if error}<span class="text-danger">{error}</span>{:else if status}<span class="text-slate-500">{status}</span>{/if}
	</p>
</section>
