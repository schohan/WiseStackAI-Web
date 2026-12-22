<script lang="ts">
	/** Repeat runs of a benchmark: how often, what they cost, when the next one is, and why the last couldn't start. */
	import { onMount } from "svelte";
	import FrequencyPicker from "../../../../components/ui/FrequencyPicker.svelte";
	import { frequencyLabel, heldBackNote, strictest, type RunFrequency } from "../../../run-frequency";
	import type { BenchmarkScheduleView } from "../workflows/runs/benchmark.service";

	let { orgId, benchmarkId, canRun }: { orgId: string; benchmarkId: string; canRun: boolean } = $props();

	const id = $props.id();
	let view = $state<BenchmarkScheduleView | null>(null);
	let draft = $state<RunFrequency | "">("");
	let saving = $state(false);
	let justSaved = $state(false);
	let error = $state<string | null>(null);

	const schedule = $derived(view?.schedule ?? null);
	const changed = $derived(draft !== (schedule?.frequency ?? ""));
	const heldBack = $derived(view && schedule ? heldBackNote(schedule.frequency, view.limit) : null);

	async function request(init?: RequestInit) {
		const res = await fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/schedule`, init);
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Something went wrong. Try again.");
		view = data as BenchmarkScheduleView;
		draft = view.schedule?.frequency ?? "";
	}

	onMount(async () => {
		try {
			await request();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the schedule";
		}
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !changed) return;
		saving = true;
		justSaved = false;
		error = null;
		try {
			await request({
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ frequency: draft || null }),
			});
			justSaved = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the schedule";
		} finally {
			saving = false;
		}
	}

	function nextRun(iso: string) {
		const at = new Date(iso);
		return at.getTime() <= Date.now() ? "due now" : at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
	}
</script>

<section class="panel mb-6 space-y-3" aria-labelledby="{id}-title">
	<div>
		<h2 id="{id}-title" class="section-title">Schedule</h2>
		<p class="mt-1 text-sm text-ink-muted">
			{#if view && schedule}
				{frequencyLabel(strictest(schedule.frequency, view.limit.fastest))} · next run {nextRun(schedule.nextRunAt)}
			{:else}
				Run this benchmark again on its own, with the same setup.
			{/if}
		</p>
	</div>
	{#if heldBack}<p class="notice notice--info px-4 py-3 text-sm">{heldBack}</p>{/if}
	{#if schedule?.problem}
		<p class="notice notice--warning wrap-anywhere px-4 py-3 text-sm">The last scheduled run didn't start. {schedule.problem}</p>
	{/if}
	{#if view && canRun}
		<form class="space-y-3" onsubmit={save}>
			<FrequencyPicker
				id="{id}-frequency"
				label="Repeat"
				bind:value={draft}
				limit={view.limit}
				emptyLabel="Don't repeat"
				creditsPerRun={view.creditsPerRun}
			/>
			<div class="flex items-center gap-3">
				<button type="submit" class="btn btn--secondary btn--sm" disabled={saving || !changed} aria-busy={saving}>{saving ? "Saving…" : "Save"}</button>
				{#if justSaved && !changed}<span class="text-sm text-ink-muted" role="status">Saved</span>{/if}
			</div>
		</form>
	{:else if view && !schedule}
		<p class="text-sm text-ink-subtle">Not scheduled.</p>
	{/if}
	{#if error}<p class="text-sm text-danger" role="alert">{error}</p>{/if}
</section>
