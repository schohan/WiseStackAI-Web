<script lang="ts">
	/** Whether model choices need an approver in this organization, and who approves. Editable with org.manage; read-only otherwise. */
	let { orgId }: { orgId: string } = $props();

	interface Member {
		id: string;
		name: string;
		email: string;
	}

	let approverMode = $state<"role" | "members">("role");
	let approverIds = $state<Set<string>>(new Set());
	let allowSelfApproval = $state(false);
	let requireApproval = $state(false);
	let eligible = $state<Member[]>([]);
	let canManage = $state(false);
	let loading = $state(true);
	let saving = $state(false);
	let status = $state<string | null>(null);
	let error = $state<string | null>(null);

	const url = $derived(`/api/orgs/${orgId}/decisions/approval-settings`);

	async function load() {
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error("Could not load approval settings");
			const data = await res.json();
			approverMode = data.settings.approverMode;
			approverIds = new Set(data.settings.approverIds);
			allowSelfApproval = data.settings.allowSelfApproval;
			requireApproval = data.settings.requireApproval;
			eligible = data.eligibleApprovers;
			canManage = data.canManage;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load approval settings";
		} finally {
			loading = false;
		}
	}

	async function save() {
		// With approvals off the list is hidden, so an empty one must not block saving.
		const named = approverMode === "members" && (requireApproval || approverIds.size > 0);
		saving = true;
		status = null;
		error = null;
		try {
			const res = await fetch(url, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ approverMode: named ? "members" : "role", approverIds: [...approverIds], allowSelfApproval, requireApproval }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not save");
			status = "Saved";
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save";
		} finally {
			saving = false;
		}
	}

	function toggleMember(id: string, on: boolean) {
		const next = new Set(approverIds);
		if (on) next.add(id);
		else next.delete(id);
		approverIds = next;
	}

	$effect(() => {
		void load();
	});
</script>

<section class="card mb-6 p-5" aria-labelledby="approval-settings-title">
	<h2 id="approval-settings-title" class="text-base font-semibold text-slate-900 dark:text-white">Decision approvals</h2>
	<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
		How a chosen model becomes a project's approved model. Every choice is kept in the decision history.
	</p>
	{#if loading}
		<p class="mt-3 text-sm text-slate-500" role="status">Loading…</p>
	{:else}
		<fieldset class="mt-4 space-y-2" disabled={!canManage || saving}>
			<legend class="text-sm font-medium text-slate-900 dark:text-white">After a member chooses a model</legend>
			<label class="flex items-start gap-2 text-sm">
				<input type="radio" name="approval-required" value={false} bind:group={requireApproval} class="mt-0.5" />
				<span>
					Members finalize their own choice
					<span class="block text-xs text-slate-500 dark:text-slate-400">They must write a reason. It is logged as self-approved.</span>
				</span>
			</label>
			<label class="flex items-start gap-2 text-sm">
				<input type="radio" name="approval-required" value={true} bind:group={requireApproval} class="mt-0.5" />
				<span>
					An approver must approve it
					<span class="block text-xs text-slate-500 dark:text-slate-400">The choice waits until someone approves it, sends it back or rejects it.</span>
				</span>
			</label>
		</fieldset>

		{#if requireApproval}
			<fieldset class="mt-4" disabled={!canManage || saving}>
				<legend class="text-sm font-medium text-slate-900 dark:text-white">Approvers</legend>
				<label class="mt-2 flex items-start gap-2 text-sm">
					<input type="radio" name="approver-mode" value="role" bind:group={approverMode} class="mt-0.5" />
					<span>Everyone whose role can approve decisions</span>
				</label>
				<label class="mt-1 flex items-start gap-2 text-sm">
					<input type="radio" name="approver-mode" value="members" bind:group={approverMode} class="mt-0.5" />
					<span>Only these members, who also need such a role</span>
				</label>
				{#if approverMode === "members"}
					{#if eligible.length === 0}
						<p class="ml-6 mt-2 text-sm text-slate-500">No members have a role that can approve decisions.</p>
					{:else}
						<ul class="ml-6 mt-2 max-h-48 space-y-1 overflow-y-auto">
							{#each eligible as member (member.id)}
								<li>
									<label class="flex items-center gap-2 text-sm">
										<input
											type="checkbox"
											checked={approverIds.has(member.id)}
											onchange={(e) => toggleMember(member.id, (e.currentTarget as HTMLInputElement).checked)}
										/>
										<span>{member.name}</span>
										{#if member.email && member.email !== member.name}<span class="text-xs text-slate-500">{member.email}</span>{/if}
									</label>
								</li>
							{/each}
						</ul>
					{/if}
				{/if}
			</fieldset>
			<label class="mt-4 flex items-start gap-2 text-sm">
				<input type="checkbox" bind:checked={allowSelfApproval} disabled={!canManage || saving} class="mt-0.5" />
				<span>
					Let approvers approve models they submitted
					<span class="block text-xs text-slate-500 dark:text-slate-400">The approval is logged as self-approved.</span>
				</span>
			</label>
		{/if}

		{#if canManage}
			<button aria-busy={saving} type="button" class="btn btn--primary mt-4 text-sm" disabled={saving} onclick={save}>
				{saving ? "Saving…" : "Save approval settings"}
			</button>
		{:else}
			<p class="mt-3 text-xs text-slate-500">Only organization admins can change these settings.</p>
		{/if}
	{/if}
	<p class="mt-2 min-h-5 text-xs" aria-live="polite">
		{#if error}<span class="text-danger">{error}</span>{:else if status}<span class="text-slate-500">{status}</span>{/if}
	</p>
</section>
