<script lang="ts">
	/** One line that says a comparison's must-haves, and edits them in place. */
	import { tick, type Snippet } from "svelte";
	import { readLimits } from "../../lib/features/benchmarks/ui/run-settings";
	import { hasMustHaves, mustHavesText, type MustHaves } from "../../lib/must-haves";

	interface Props {
		limits: MustHaves | null | undefined;
		canEdit: boolean;
		disabled?: boolean;
		/** What the limits do here, after them. */
		note?: string | null;
		/** What it throws is shown. */
		onsave: (limits: MustHaves) => Promise<void> | void;
		/** More about the limits, such as a filter. */
		children?: Snippet;
	}

	let { limits, canEdit, disabled = false, note = null, onsave, children }: Props = $props();

	const uid = $props.id();
	const text = $derived(mustHavesText(limits));
	let editing = $state(false);
	let busy = $state(false);
	let tried = $state(false);
	let error = $state<string | null>(null);
	let latencyText = $state("");
	let costText = $state("");
	let editButton = $state<HTMLButtonElement | null>(null);
	const read = $derived(readLimits(latencyText, costText));

	async function open() {
		latencyText = limits?.maxAvgLatencyMs != null ? String(limits.maxAvgLatencyMs) : "";
		costText = limits?.perRequestUsd != null ? String(limits.perRequestUsd) : "";
		error = null;
		tried = false;
		editing = true;
		await tick();
		document.getElementById(`${uid}-latency`)?.focus();
	}

	async function close() {
		editing = false;
		await tick();
		editButton?.focus();
	}

	async function save() {
		if (busy) return;
		tried = true;
		if (read.problems.latency || read.problems.perRequest) {
			document.getElementById(read.problems.latency ? `${uid}-latency` : `${uid}-cost`)?.focus();
			return;
		}
		busy = true;
		error = null;
		try {
			await onsave({ maxAvgLatencyMs: read.maxAvgLatencyMs, perRequestUsd: read.perRequestUsd });
			await close();
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't save the must-haves. Try again.";
		} finally {
			busy = false;
		}
	}

	/** It can sit inside another form, where Enter would send that one. */
	function onkeydown(event: KeyboardEvent) {
		if (event.key === "Escape") void close();
		if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
		event.preventDefault();
		void save();
	}
</script>

{#snippet field(id: string, label: string, value: string, placeholder: string, problem: string | null, set: (text: string) => void)}
	<div>
		<label class="form-label" for={id}>{label}</label>
		<input {id} type="text" inputmode="decimal" class="form-input mt-1" {placeholder} {value} disabled={busy}
			aria-invalid={tried && problem ? "true" : undefined} aria-describedby={tried && problem ? `${id}-error` : undefined}
			oninput={(event) => set(event.currentTarget.value)} />
		{#if tried && problem}<p id="{id}-error" class="text-error mt-1">{problem}</p>{/if}
	</div>
{/snippet}

{#if text || canEdit}
	<section class="card px-[var(--card-inline-padding,1rem)] py-3 text-sm" aria-label="Must-haves">
		{#if editing}
			<!-- svelte-ignore a11y_no_static_element_interactions (Enter and Escape in the fields.) -->
			<div class="space-y-3" {onkeydown}>
				<p class="font-medium text-ink">Must-haves <span class="font-normal text-ink-subtle">Leave a field empty for no limit.</span></p>
				<div class="grid gap-3 sm:grid-cols-2">
					{@render field(`${uid}-latency`, "Average latency, at most (ms)", latencyText, "e.g. 2000", read.problems.latency, (next) => (latencyText = next))}
					{@render field(`${uid}-cost`, "Cost per request, at most (USD)", costText, "e.g. 0.01", read.problems.perRequest, (next) => (costText = next))}
				</div>
				{#if error}<p role="alert" class="text-danger">{error}</p>{/if}
				<div class="flex gap-2">
					<button type="button" class="btn btn--secondary btn--sm" aria-busy={busy} disabled={busy} onclick={() => void save()}>{busy ? "Saving…" : "Save must-haves"}</button>
					<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={() => void close()}>Cancel</button>
				</div>
			</div>
		{:else}
			<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<p class="min-w-0 text-ink-muted">
					<span class="font-medium text-ink">Must-haves:</span>
					{text ?? "none, so any cost and speed is fine."}{#if text}.{/if}
					{#if note}{note}{/if}
					{#if canEdit}
						<button type="button" class="link" {disabled} bind:this={editButton} onclick={() => void open()}>{#if hasMustHaves(limits)}Edit<span class="sr-only"> must-haves</span>{:else}Set limits{/if}</button>
					{/if}
				</p>
				{@render children?.()}
			</div>
		{/if}
	</section>
{/if}
