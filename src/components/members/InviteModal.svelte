<script lang="ts">
	import RoleSelector from "./RoleSelector.svelte";

	interface Role {
		_id: string;
		name: string;
		scope: string;
		description: string;
	}

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		roles: Role[];
		onclose: () => void;
		onsuccess: () => void;
	}

	let { orgId, roles, onclose, onsuccess }: Props = $props();

	let email = $state("");
	let selectedRole = $state("");
	let selectedTeamId = $state("");
	let teams = $state<Team[]>([]);
	let teamsLoading = $state(false);
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let success = $state(false);

	const TEAM_SCOPED_ROLES = ["team_admin", "team_member"];
	let isTeamRole = $derived(TEAM_SCOPED_ROLES.includes(selectedRole));
	let selectedRoleObj = $derived(roles.find((r) => r.name === selectedRole));

	async function fetchTeams() {
		teamsLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams`);
			if (res.ok) {
				const data = (await res.json()) as { teams: Team[] };
				teams = data.teams;
			}
		} catch {
			// Non-critical; team dropdown will be empty
		} finally {
			teamsLoading = false;
		}
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (!email.trim() || !selectedRole) return;

		submitting = true;
		error = null;

		const body: Record<string, string> = {
			email: email.trim(),
			role: selectedRole,
		};
		if (isTeamRole && selectedTeamId) {
			body.teamId = selectedTeamId;
		}

		try {
			const res = await fetch(`/api/orgs/${orgId}/invites`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});

			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `Failed to send invite (HTTP ${res.status})`);
			}

			success = true;
			setTimeout(() => onsuccess(), 1200);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to send invite";
		} finally {
			submitting = false;
		}
	}

	function handleRoleChange(value: string) {
		selectedRole = value;
		if (!isTeamRole) {
			selectedTeamId = "";
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === "Escape") onclose();
	}

	$effect(() => {
		fetchTeams();
	});
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="modal" onclick={onclose} role="presentation">
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal-panel" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Invite member" tabindex="-1">
		<div class="modal-header">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Invite Member</h2>
			<button
				class="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md"
				onclick={onclose}
				aria-label="Close"
			>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>

		<form onsubmit={handleSubmit}>
			<div class="modal-body space-y-4">
				{#if success}
					<div class="rounded-md bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 p-3">
						<p class="text-sm text-emerald-800 dark:text-emerald-200">
							Invite sent to <strong>{email}</strong>
						</p>
					</div>
				{/if}

				{#if error}
					<div class="rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3">
						<p class="text-sm text-red-800 dark:text-red-200">{error}</p>
					</div>
				{/if}

				<div class="form-group">
					<label for="invite-email" class="form-label">Email address</label>
					<input
						id="invite-email"
						type="email"
						class="form-input"
						placeholder="colleague@company.com"
						bind:value={email}
						required
						disabled={submitting || success}
					/>
				</div>

				<div class="form-group">
					<label for="invite-role" class="form-label">Role</label>
					<RoleSelector
						id="invite-role"
						{roles}
						value={selectedRole}
						onchange={handleRoleChange}
						disabled={submitting || success}
					/>
					{#if selectedRoleObj}
						<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
							{selectedRoleObj.description}
						</p>
					{/if}
				</div>

				{#if isTeamRole}
					<div class="form-group">
						<label for="invite-team" class="form-label">Team</label>
						{#if teamsLoading}
							<p class="text-sm text-slate-400">Loading teams...</p>
						{:else if teams.length === 0}
							<p class="text-sm text-slate-500 dark:text-slate-400">
								No teams available. Create a team first.
							</p>
						{:else}
							<select
								id="invite-team"
								class="form-select"
								bind:value={selectedTeamId}
								disabled={submitting || success}
								required
							>
								<option value="" disabled>Select a team</option>
								{#each teams as team}
									<option value={team._id}>{team.name}</option>
								{/each}
							</select>
						{/if}
					</div>
				{/if}
			</div>

			<div class="modal-footer">
				<button
					type="button"
					class="btn btn--secondary"
					onclick={onclose}
					disabled={submitting}
				>
					Cancel
				</button>
				<button aria-busy={submitting}
					type="submit"
					class="btn btn--primary"
					disabled={submitting || success || !email.trim() || !selectedRole || (isTeamRole && !selectedTeamId)}
				>
					{#if submitting}
						Sending...
					{:else}
						Send Invite
					{/if}
				</button>
			</div>
		</form>
	</div>
</div>
