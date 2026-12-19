<script lang="ts">
	/** Who owns the project, and handing it to another member. */
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";

	interface Profile {
		userId: string;
		name: string | null;
		email: string | null;
	}

	interface Props {
		orgId: string;
		projectId: string;
		currentUserId?: string;
		/** The viewer manages the project as an admin, so handing it over changes nothing for them. */
		keepsControl?: boolean;
		ontransferred?: (ownerId: string) => void;
	}

	let { orgId, projectId, currentUserId = "", keepsControl = false, ontransferred }: Props = $props();
	const sectionId = $props.id();

	let owner = $state<Profile | null>(null);
	let candidates = $state<Profile[]>([]);
	let canTransfer = $state(false);
	let loaded = $state(false);
	let choice = $state("");
	let confirming = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let status = $state<string | null>(null);

	const label = (person: Profile) => person.name && person.email ? `${person.name} (${person.email})` : person.name ?? person.email ?? "Unknown member";

	async function load() {
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/owner`);
			const data = (await res.json().catch(() => ({}))) as {
				owner?: Profile;
				candidates?: Profile[];
				canTransfer?: boolean;
				error?: string;
			};
			if (!res.ok || !data.owner) throw new Error(data.error ?? "Could not load the owner");
			owner = data.owner;
			candidates = data.candidates ?? [];
			canTransfer = data.canTransfer === true;
			choice = "";
			loaded = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the owner";
		}
	}

	const chosen = $derived(candidates.find((person) => person.userId === choice));

	async function transfer() {
		if (!choice || busy) return;
		const next = chosen;
		const ownerId = choice;
		busy = true;
		error = null;
		status = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/owner`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ ownerId: choice }),
			});
			const data = (await res.json().catch(() => ({}))) as { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Could not transfer the project");
			ontransferred?.(ownerId);
			await load();
			status = `Transferred to ${next ? label(next) : "the new owner"}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not transfer the project";
		} finally {
			busy = false;
			confirming = false;
		}
	}

	$effect(() => {
		void load();
	});

</script>

<div aria-labelledby="{sectionId}-title">
	<h3 id="{sectionId}-title" class="sr-only">Owner</h3>
	{#if !loaded && !error}
		<p class="text-sm text-ink-subtle">Loading owner…</p>
	{/if}
	{#if owner}
		<p class="text-sm text-ink"><span class="text-ink-muted">Owner:</span>
			{label(owner)}{#if owner.userId === currentUserId}<span class="text-ink-subtle">&nbsp;· you</span>{/if}
		</p>
		{#if !canTransfer}
			<p class="mt-3 text-xs text-ink-subtle">
				Only the owner, an organization admin, or an admin of this project's team can transfer it.
			</p>
		{:else if candidates.length === 0}
			<p class="mt-3 text-sm text-ink-muted">
				No other active member can see this project yet, so there is no one to transfer it to.
				<a class="link" href="/app/members">Invite a member</a> or add one to the project's team, then come back.
			</p>
		{:else}
			<div class="mt-4 space-y-2">
				<div>
					<label for="{sectionId}-new-owner" class="mb-1 block text-sm font-medium text-ink">Transfer to</label>
					<select id="{sectionId}-new-owner" class="form-input w-full text-sm" bind:value={choice} disabled={busy}>
						<option value="">Choose a member</option>
						{#each candidates as person (person.userId)}
							<option value={person.userId}>{label(person)}</option>
						{/each}
					</select>
				</div>
				<button aria-busy={busy} type="button" class="btn btn--secondary text-sm" disabled={busy || !choice} onclick={() => (confirming = true)}>
					Transfer ownership…
				</button>
			</div>
			<p class="mt-2 text-xs text-ink-subtle">
				The new owner is notified and the change is recorded in the audit log.
			</p>
		{/if}
	{/if}
	<p class="text-sm {error || status ? 'mt-2' : ''}" aria-live="polite">
		{#if error}<span class="text-danger" role="alert">{error}</span>{:else if status}<span class="text-emerald-700 dark:text-emerald-400">{status}</span>{/if}
	</p>
</div>

<ConfirmDialog bind:open={confirming} title="Transfer this project?" confirmLabel={busy ? "Transferring…" : "Transfer"} {busy} onconfirm={transfer}>
	{chosen ? label(chosen) : "The new owner"} will get its decisions, alerts and approval requests.
	{#if owner?.userId === currentUserId && !keepsControl}
		You will no longer be able to rename, archive or delete it.
	{/if}
</ConfirmDialog>
