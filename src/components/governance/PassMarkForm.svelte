<script lang="ts">
	/**
	 * The lowest score an answer may have and still pass. With a `projectId`, that project's choice
	 * between the organization's mark and its own; without one, the organization's mark.
	 */
	import { onMount } from "svelte";
	import { isPassMark, PASS_MARK_RULE, resolvePassMark, type PassMarkLevels } from "../../lib/pass-mark";

	let { orgId, projectId, dirty = $bindable(false) }: { orgId: string; projectId?: string; dirty?: boolean } = $props();

	const id = $props.id();
	const url = $derived(projectId ? `/api/orgs/${orgId}/projects/${projectId}/pass-mark` : `/api/orgs/${orgId}/pass-mark`);
	let saved = $state<PassMarkLevels | null>(null);
	let canManage = $state(false);
	/** Projects only: their own mark, or the organization's. */
	let own = $state(true);
	let percent = $state<number | null>(null);
	let saving = $state(false);
	let justSaved = $state(false);
	let error = $state<string | null>(null);

	/** What applies when the project sets nothing. */
	const inherited = $derived(resolvePassMark({ project: null, organization: saved?.organization ?? null }).percent);
	const current = $derived(saved ? resolvePassMark(saved).percent : null);
	const ownSaved = $derived(!projectId || saved?.project != null);
	const changed = $derived(saved !== null && (own !== ownSaved || (own && percent !== current)));

	$effect(() => {
		dirty = changed && canManage;
	});

	function reset() {
		own = ownSaved;
		percent = current;
		error = null;
	}

	async function request(init?: RequestInit) {
		const res = await fetch(url, init);
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Something went wrong. Try again.");
		saved = { project: data.project ?? null, organization: data.organization };
		canManage = data.canManage;
		reset();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !changed) return;
		if (own && !isPassMark(percent)) {
			error = PASS_MARK_RULE;
			return;
		}
		saving = true;
		justSaved = false;
		error = null;
		try {
			await request({
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ percent: own ? percent : null }),
			});
			justSaved = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save the pass mark";
		} finally {
			saving = false;
		}
	}

	onMount(async () => {
		try {
			await request();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the pass mark";
		}
	});
</script>

{#snippet field(label: string)}
	<span class="flex items-center gap-2">
		<span class="w-24">
			<input
				id="{id}-percent"
				type="number"
				class="form-input w-full text-sm"
				min="1"
				max="100"
				step="1"
				inputmode="numeric"
				aria-label={label}
				aria-invalid={error === PASS_MARK_RULE}
				aria-describedby="{id}-error"
				bind:value={percent}
				disabled={!canManage || saving}
			/>
		</span>
		<span class="text-sm text-ink-muted">%</span>
	</span>
{/snippet}

{#if saved}
	<form class="space-y-4" novalidate onsubmit={save}>
		{#if projectId}
			<fieldset class="space-y-3" disabled={!canManage || saving}>
				<legend class="sr-only">Pass mark for this project</legend>
				<label class="flex items-start gap-2 text-sm text-ink">
					<input type="radio" name="{id}-own" value={false} bind:group={own} class="mt-0.5" />
					<span>Use the organization's pass mark, {inherited}%</span>
				</label>
				<label class="flex items-start gap-2 text-sm text-ink">
					<input type="radio" name="{id}-own" value={true} bind:group={own} class="mt-0.5" />
					<span>Set one for this project</span>
				</label>
				{#if own}<div class="ml-6">{@render field("This project's pass mark, in percent")}</div>{/if}
			</fieldset>
		{:else}
			{@render field("Pass mark, in percent")}
		{/if}
		{#if canManage}
			<div class="flex flex-wrap items-center gap-3">
				<button type="submit" class="btn btn--secondary btn--sm" disabled={saving || !changed} aria-busy={saving}>{saving ? "Saving…" : "Save"}</button>
				{#if changed && !saving}<button type="button" class="btn btn--ghost btn--sm" onclick={reset}>Cancel</button>{/if}
				{#if justSaved && !changed}<span class="text-sm text-ink-muted" role="status">Saved</span>{/if}
			</div>
		{:else}
			<p class="text-xs text-ink-subtle">Only {projectId ? "the project's owner or an admin" : "an organization admin"} can change this.</p>
		{/if}
	</form>
{:else if !error}
	<p class="text-sm text-ink-subtle" role="status">Loading…</p>
{/if}
<p id="{id}-error" class="text-sm text-danger {error ? 'mt-2' : ''}" role="alert">{error ?? ""}</p>
