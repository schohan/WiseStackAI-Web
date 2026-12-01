<script lang="ts">
	/** Who owns the workspace, and handing it to another member. */
	interface Profile {
		userId: string;
		name: string | null;
		email: string | null;
	}

	let { orgId, workspaceId, currentUserId = "" }: { orgId: string; workspaceId: string; currentUserId?: string } = $props();
	const sectionId = $props.id();

	let owner = $state<Profile | null>(null);
	let candidates = $state<Profile[]>([]);
	let choice = $state("");
	let busy = $state(false);
	let error = $state<string | null>(null);
	let status = $state<string | null>(null);

	const label = (person: Profile) => person.name && person.email ? `${person.name} (${person.email})` : person.name ?? person.email ?? "Unknown member";

	async function load() {
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}/owner`);
			const data = (await res.json().catch(() => ({}))) as { owner?: Profile; candidates?: Profile[]; error?: string };
			if (!res.ok || !data.owner) throw new Error(data.error ?? "Could not load the owner");
			owner = data.owner;
			candidates = data.candidates ?? [];
			choice = "";
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the owner";
		}
	}

	async function transfer() {
		if (!choice || busy) return;
		busy = true;
		error = null;
		status = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/presets/${workspaceId}/owner`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ ownerId: choice }),
			});
			const data = (await res.json().catch(() => ({}))) as { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Could not transfer the workspace");
			const next = candidates.find((person) => person.userId === choice);
			status = `Transferred to ${next ? label(next) : "the new owner"}.`;
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not transfer the workspace";
		} finally {
			busy = false;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<section class="card p-5" aria-labelledby="{sectionId}-title">
	<h2 id="{sectionId}-title" class="mb-1 text-base font-semibold text-slate-900 dark:text-white">Owner</h2>
	<p class="mb-3 text-sm text-slate-500 dark:text-slate-400">
		Decisions, drift alerts and approval requests for this workspace go to its owner. If the owner leaves the organization, the
		workspace moves to whoever removes them.
	</p>
	{#if owner}
		<p class="text-sm text-slate-800 dark:text-slate-100">
			{label(owner)}{#if owner.userId === currentUserId}<span class="text-slate-500 dark:text-slate-400"> · you</span>{/if}
		</p>
		{#if candidates.length > 0}
			<div class="mt-4 flex flex-wrap items-end gap-2">
				<div class="min-w-0 flex-1">
					<label for="{sectionId}-new-owner" class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">Transfer to</label>
					<select id="{sectionId}-new-owner" class="form-input w-full text-sm" bind:value={choice} disabled={busy}>
						<option value="">Choose a member</option>
						{#each candidates as person (person.userId)}
							<option value={person.userId}>{label(person)}</option>
						{/each}
					</select>
				</div>
				<button type="button" class="btn btn--secondary text-sm" disabled={busy || !choice} onclick={transfer}>
					{busy ? "Transferring…" : "Transfer ownership"}
				</button>
			</div>
			<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">Only the owner or an admin can transfer a workspace.</p>
		{/if}
	{/if}
	<p class="mt-2 min-h-5 text-sm" aria-live="polite">
		{#if error}<span class="text-danger" role="alert">{error}</span>{:else if status}<span class="text-emerald-600 dark:text-emerald-400">{status}</span>{/if}
	</p>
</section>
