<script lang="ts">
	/**
	 * The fastest that scheduled work may repeat. With an `orgId`, that organization's limits
	 * (Settings → Governance); without one, the platform's (Admin → Run limits).
	 */
	import { onMount } from "svelte";
	import {
		allowedFrequencies,
		frequencyLabel,
		frequencyWords,
		isFasterThan,
		RUN_FREQUENCIES,
		RUN_LIMIT_KINDS,
		type OrgRunLimits,
		type RunFrequency,
		type RunLimitKind,
		type RunLimits,
	} from "../../lib/run-frequency";

	let { orgId }: { orgId?: string } = $props();

	const KINDS: Record<RunLimitKind, { label: string; hint: string }> = {
		comparisonWatch: { label: "Comparison watches", hint: "Paid answer checks on a chosen model." },
		benchmark: { label: "Benchmarks", hint: "Scheduled runs, and automatic quality re-checks of approved models." },
	};

	const id = $props.id();
	const url = $derived(orgId ? `/api/orgs/${orgId}/run-limits` : "/api/admin/run-limits");
	let saved = $state<OrgRunLimits | null>(null);
	/** Set for an organization: its limits can't be faster than these. */
	let platform = $state<RunLimits | null>(null);
	/** Empty follows the platform. */
	let draft = $state<Record<RunLimitKind, RunFrequency | "">>({ comparisonWatch: "", benchmark: "" });
	let saving = $state(false);
	let justSaved = $state(false);
	let error = $state<string | null>(null);

	const changed = $derived(saved !== null && RUN_LIMIT_KINDS.some((kind) => draft[kind] !== (saved![kind] ?? "")));

	const options = (kind: RunLimitKind) => (platform ? allowedFrequencies(platform[kind]) : RUN_FREQUENCIES.map((row) => row.id));
	/** A saved limit the platform has since overtaken: the platform's applies. */
	const overtaken = (kind: RunLimitKind) => {
		const limit = saved?.[kind];
		return Boolean(platform && limit && isFasterThan(limit, platform[kind]));
	};

	function seed(data: { limits: OrgRunLimits; platform?: RunLimits }) {
		saved = data.limits;
		platform = data.platform ?? null;
		draft = { comparisonWatch: data.limits.comparisonWatch ?? "", benchmark: data.limits.benchmark ?? "" };
	}

	async function request(init?: RequestInit) {
		const res = await fetch(url, init);
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Something went wrong. Try again.");
		seed(data);
	}

	async function load() {
		error = null;
		try {
			await request();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the run limits";
		}
	}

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
				body: JSON.stringify({ comparisonWatch: draft.comparisonWatch || null, benchmark: draft.benchmark || null }),
			});
			justSaved = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the run limits";
		} finally {
			saving = false;
		}
	}

	onMount(load);
</script>

<section class="panel mb-6 p-5" aria-labelledby="{id}-title">
	<h2 id="{id}-title" class="section-title">{orgId ? "Run limits" : "Fastest allowed"}</h2>
	<p class="mt-1 max-w-2xl text-sm text-ink-muted">
		{orgId ? "The fastest that members can schedule paid checks and benchmarks. " : ""}Schedules that are already faster slow down to the limit. Runs started by hand aren't limited.
	</p>
	{#if saved}
		<form class="mt-4 space-y-4" onsubmit={save}>
			<div class="grid gap-4 sm:grid-cols-2">
				{#each RUN_LIMIT_KINDS as kind (kind)}
					<div>
						<label class="form-label" for="{id}-{kind}">{KINDS[kind].label}</label>
						<select id="{id}-{kind}" class="form-select mt-1" bind:value={draft[kind]} aria-describedby="{id}-{kind}-hint">
							{#if platform}
								<option value="">Same as the platform ({frequencyWords(platform[kind])})</option>
								{#if overtaken(kind)}<option value={saved[kind]} disabled>{frequencyLabel(saved[kind]!)} (over the platform's limit)</option>{/if}
							{/if}
							{#each options(kind) as frequency (frequency)}
								<option value={frequency}>{frequencyLabel(frequency)}</option>
							{/each}
						</select>
						<p id="{id}-{kind}-hint" class="mt-1 text-xs text-ink-subtle">
							{KINDS[kind].hint}{#if platform}{` The fastest the platform allows is ${frequencyWords(platform[kind])}.`}{/if}
						</p>
						{#if overtaken(kind) && platform}
							<p class="notice notice--info mt-2 px-3 py-2 text-sm">
								The platform's limit is now stricter than yours, so {frequencyWords(platform[kind])} applies.
							</p>
						{/if}
					</div>
				{/each}
			</div>
			<div class="flex items-center gap-3">
				<button type="submit" class="btn btn--secondary btn--sm" disabled={saving || !changed} aria-busy={saving}>{saving ? "Saving…" : "Save"}</button>
				{#if justSaved && !changed}<span class="text-sm text-ink-muted" role="status">Saved</span>{/if}
			</div>
		</form>
	{:else if !error}
		<p class="mt-3 text-sm text-ink-subtle" role="status">Loading…</p>
	{/if}
	{#if error}<p class="mt-3 text-sm text-danger" role="alert">{error}</p>{/if}
</section>
