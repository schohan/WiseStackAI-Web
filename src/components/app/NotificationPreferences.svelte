<script lang="ts">
	/** Which events reach the member in the app and by email, for the current organization. */
	let { orgId }: { orgId: string } = $props();

	interface EventType {
		type: string;
		label: string;
	}
	type Channel = "inApp" | "email";

	let eventTypes = $state<EventType[]>([]);
	let emailEventTypes = $state<Set<string>>(new Set());
	let muted = $state<Record<Channel, Set<string>>>({ inApp: new Set(), email: new Set() });
	let loading = $state(true);
	let saving = $state(false);
	let status = $state<string | null>(null);
	let error = $state<string | null>(null);

	const FIELD: Record<Channel, "mutedEventTypes" | "mutedEmailEventTypes"> = {
		inApp: "mutedEventTypes",
		email: "mutedEmailEventTypes",
	};

	async function load() {
		try {
			const res = await fetch(`/api/orgs/${orgId}/notifications/preferences`);
			if (!res.ok) throw new Error("Could not load notification settings");
			const data = (await res.json()) as {
				eventTypes: EventType[];
				emailEventTypes: string[];
				mutedEventTypes: string[];
				mutedEmailEventTypes: string[];
			};
			eventTypes = data.eventTypes;
			emailEventTypes = new Set(data.emailEventTypes);
			muted = { inApp: new Set(data.mutedEventTypes), email: new Set(data.mutedEmailEventTypes) };
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load notification settings";
		} finally {
			loading = false;
		}
	}

	async function toggle(channel: Channel, type: string, on: boolean) {
		const next = new Set(muted[channel]);
		if (on) next.delete(type);
		else next.add(type);
		saving = true;
		status = null;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/notifications/preferences`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ [FIELD[channel]]: [...next] }),
			});
			if (!res.ok) throw new Error("Could not save");
			muted = { ...muted, [channel]: next };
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
		Choose what reaches you in this organization. If you can approve decisions, requests to approve one always arrive.
	</p>
	{#if loading}
		<p class="mt-3 text-sm text-slate-500" role="status">Loading…</p>
	{:else}
		<table class="mt-3 w-full text-sm">
			<thead>
				<tr class="text-left text-xs text-slate-500 dark:text-slate-400">
					<th class="py-1 font-medium">Event</th>
					<th class="w-16 py-1 text-center font-medium">In app</th>
					<th class="w-16 py-1 text-center font-medium">Email</th>
				</tr>
			</thead>
			<tbody>
				{#each eventTypes as event (event.type)}
					<tr class="border-t border-slate-100 dark:border-gray-800">
						<td class="py-2 pr-2 text-slate-800 dark:text-slate-100">{event.label}</td>
						<td class="py-2 text-center">
							<input
								type="checkbox"
								aria-label="{event.label}, in app"
								checked={!muted.inApp.has(event.type)}
								disabled={saving}
								onchange={(e) => toggle("inApp", event.type, (e.currentTarget as HTMLInputElement).checked)}
							/>
						</td>
						<td class="py-2 text-center">
							{#if emailEventTypes.has(event.type)}
								<input
									type="checkbox"
									aria-label="{event.label}, by email"
									checked={!muted.email.has(event.type)}
									disabled={saving}
									onchange={(e) => toggle("email", event.type, (e.currentTarget as HTMLInputElement).checked)}
								/>
							{:else}
								<span class="text-xs text-slate-400" aria-label="Not sent by email">—</span>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
	<p class="mt-2 min-h-5 text-xs" aria-live="polite">
		{#if error}<span class="text-danger">{error}</span>{:else if status}<span class="text-slate-500">{status}</span>{/if}
	</p>
</section>
