<script lang="ts">
	/** Who owns the project, and handing it to another member. */
	interface Profile {
		userId: string;
		name: string | null;
		email: string | null;
	}

	let { orgId, projectId, currentUserId = "" }: { orgId: string; projectId: string; currentUserId?: string } = $props();
	const sectionId = $props.id();

	let owner = $state<Profile | null>(null);
	let candidates = $state<Profile[]>([]);
	let canTransfer = $state(false);
	let loaded = $state(false);
	let choice = $state("");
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

	async function transfer() {
		if (!choice || busy) return;
		const next = candidates.find((person) => person.userId === choice);
		const leaving = owner?.userId === currentUserId;
		const prompt = `Transfer this project to ${next ? label(next) : "this member"}?` +
			(leaving ? " You will no longer be the owner and may lose the right to rename, archive or delete it." : "");
		if (!window.confirm(prompt)) return;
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
			status = `Transferred to ${next ? label(next) : "the new owner"}.`;
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not transfer the project";
		} finally {
			busy = false;
		}
	}

	let section = $state<HTMLElement | null>(null);

	$effect(() => {
		void load().then(() => {
			// The overview links here as #owner; the section only exists once the page hydrates.
			if (window.location.hash === "#owner") section?.scrollIntoView({ block: "start" });
		});
	});
</script>

<section bind:this={section} id="owner" class="card scroll-mt-20 p-5" aria-labelledby="{sectionId}-title">
	<h2 id="{sectionId}-title" class="mb-1 text-base font-semibold text-slate-900 dark:text-white">Owner</h2>
	<p class="mb-3 text-sm text-slate-500 dark:text-slate-400">
		Decisions, drift alerts and approval requests for this project go to its owner. If the owner leaves the organization, the
		project moves to whoever removes them.
	</p>
	{#if !loaded && !error}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading owner…</p>
	{/if}
	{#if owner}
		<p class="text-sm text-slate-800 dark:text-slate-100">
			{label(owner)}{#if owner.userId === currentUserId}<span class="text-slate-500 dark:text-slate-400"> · you</span>{/if}
		</p>
		{#if !canTransfer}
			<p class="mt-3 text-xs text-slate-500 dark:text-slate-400">
				Only the owner, an organization admin, or an admin of this project's team can transfer it.
			</p>
		{:else if candidates.length === 0}
			<p class="mt-3 text-sm text-slate-600 dark:text-slate-300">
				No other active member can see this project yet, so there is no one to transfer it to.
				<a class="link" href="/app/members">Invite a member</a> or add one to the project's team, then come back.
			</p>
		{:else}
			<div class="mt-4 space-y-2">
				<div>
					<label for="{sectionId}-new-owner" class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">Transfer to</label>
					<select id="{sectionId}-new-owner" class="form-input w-full text-sm" bind:value={choice} disabled={busy}>
						<option value="">Choose a member</option>
						{#each candidates as person (person.userId)}
							<option value={person.userId}>{label(person)}</option>
						{/each}
					</select>
				</div>
				<button aria-busy={busy} type="button" class="btn btn--secondary text-sm" disabled={busy || !choice} onclick={transfer}>
					{busy ? "Transferring…" : "Transfer ownership"}
				</button>
			</div>
			<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
				The new owner is notified and the change is recorded in the audit log.
			</p>
		{/if}
	{/if}
	<p class="mt-2 min-h-5 text-sm" aria-live="polite">
		{#if error}<span class="text-danger" role="alert">{error}</span>{:else if status}<span class="text-emerald-600 dark:text-emerald-400">{status}</span>{/if}
	</p>
</section>
