<script lang="ts">
	/** The organization's drift schedule and alert settings. Shows nothing to people who can't manage them. */
	import { onMount } from "svelte";

	interface DriftOrgConfig {
		schedule: "daily" | "weekly";
		economicSavingsThresholdPercent: number;
		notifyInApp: boolean;
		[key: string]: unknown;
	}

	interface Props {
		orgId: string;
		onsaved?: (config: DriftOrgConfig) => void;
	}

	let { orgId, onsaved }: Props = $props();

	const id = $props.id();
	let saved = $state<DriftOrgConfig | null>(null);
	let schedule = $state<"daily" | "weekly">("daily");
	let savings = $state<number | null>(15);
	let notifyInApp = $state(true);
	let saving = $state(false);
	let justSaved = $state(false);
	let error = $state<string | null>(null);

	const savingsProblem = $derived(savings === null || !Number.isFinite(savings) || savings < 0 || savings > 100 ? "Use a number from 0 to 100." : null);
	const changed = $derived(
		saved !== null && (schedule !== saved.schedule || savings !== saved.economicSavingsThresholdPercent || notifyInApp !== saved.notifyInApp),
	);

	function seed(config: DriftOrgConfig) {
		saved = config;
		schedule = config.schedule;
		savings = config.economicSavingsThresholdPercent;
		notifyInApp = config.notifyInApp;
	}

	onMount(async () => {
		const res = await fetch(`/api/orgs/${orgId}/drift/config`).catch(() => null);
		if (res?.ok) seed(await res.json());
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!saved || saving || savingsProblem || !changed) return;
		saving = true;
		error = null;
		justSaved = false;
		try {
			const res = await fetch(`/api/orgs/${orgId}/drift/config`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ ...saved, schedule, economicSavingsThresholdPercent: savings, notifyInApp }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error ?? "Could not save the schedule");
			seed(data);
			justSaved = true;
			onsaved?.(data);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the schedule";
		} finally {
			saving = false;
		}
	}
</script>

{#if saved}
	<form class="space-y-3" onsubmit={save}>
		<p class="text-sm font-medium text-ink">These settings apply to every project in your organization.</p>
		<div class="flex flex-wrap items-start gap-4">
			<div class="w-40">
				<label class="form-label text-xs" for="{id}-schedule">Scan for model changes</label>
				<select id="{id}-schedule" class="form-select mt-1" bind:value={schedule}>
					<option value="daily">Every day</option>
					<option value="weekly">Every week</option>
				</select>
			</div>
			<div class="w-56">
				<label class="form-label text-xs" for="{id}-savings">Smallest saving to alert on (%)</label>
				<input id="{id}-savings" class="form-input mt-1" type="number" min="0" max="100" bind:value={savings} aria-invalid={Boolean(savingsProblem)} />
				{#if savingsProblem}<p class="mt-1 text-xs text-danger">{savingsProblem}</p>{/if}
			</div>
		</div>
		<p class="text-xs text-ink-subtle">Answer checks follow this schedule too, unless one has its own.</p>
		<label class="flex items-center gap-2 text-sm text-ink-muted">
			<input type="checkbox" bind:checked={notifyInApp} />
			Send alerts to in-app notifications
		</label>
		<div class="flex items-center gap-3">
			<button type="submit" class="btn btn--secondary btn--sm" disabled={saving || !changed || Boolean(savingsProblem)} aria-busy={saving}>{saving ? "Saving…" : "Save"}</button>
			{#if justSaved && !changed}<span class="text-sm text-ink-muted" role="status">Saved</span>{/if}
		</div>
		{#if error}<p class="text-sm text-danger" role="alert">{error}</p>{/if}
	</form>
{/if}
