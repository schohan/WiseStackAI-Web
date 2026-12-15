<script lang="ts">
	interface Team {
		_id: string;
		name: string;
		slug: string;
		description?: string;
		memberCount: number;
		canAddMembers?: boolean;
	}

	interface AddableMember {
		userId: string;
		name: string;
		email: string;
	}

	interface AssignableRole {
		_id: string;
		name: string;
	}

	interface TeamMember {
		_id: string;
		user: { id: string; name: string; email: string; image?: string | null };
		role: { name: string; scope: string; description: string };
	}

	interface Props {
		orgId: string;
		permissionKeys: string[];
	}

	let { orgId, permissionKeys }: Props = $props();

	let teams = $state<Team[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let showCreateModal = $state(false);
	let createName = $state("");
	let createDescription = $state("");
	let createSubmitting = $state(false);
	let createError = $state<string | null>(null);
	let expandedTeamId = $state<string | null>(null);
	let teamMembers = $state<Record<string, TeamMember[]>>({});
	let membersLoading = $state<Record<string, boolean>>({});
	let actionError = $state<string | null>(null);
	let candidates = $state<AddableMember[]>([]);
	let assignableRoles = $state<AssignableRole[]>([]);
	let candidatesTeamId = $state<string | null>(null);
	let candidatesLoading = $state(false);
	let addUserId = $state("");
	let addRoleId = $state("");
	let addSubmitting = $state(false);
	let addError = $state<string | null>(null);
	let candidateRequest = 0;

	let canCreate = $derived(permissionKeys.includes("team.create"));
	let canManage = $derived(permissionKeys.includes("team.manage"));

	async function fetchTeams() {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { teams: Team[] };
			teams = data.teams;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load teams";
		} finally {
			loading = false;
		}
	}

	async function fetchTeamMembers(teamId: string) {
		membersLoading = { ...membersLoading, [teamId]: true };
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams/${teamId}/members`);
			if (!res.ok) {
				teamMembers = { ...teamMembers, [teamId]: [] };
				return;
			}
			const data = (await res.json()) as { members: TeamMember[] };
			teamMembers = { ...teamMembers, [teamId]: data.members };
		} finally {
			membersLoading = { ...membersLoading, [teamId]: false };
		}
	}

	function preferredRoleId(roles: AssignableRole[]): string {
		return roles.find((role) => role.name === "team_member")?._id ?? roles[0]?._id ?? "";
	}

	async function fetchCandidates(teamId: string) {
		const requestId = ++candidateRequest;
		candidatesLoading = true;
		addError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams/${teamId}/members?available=1`);
			if (requestId !== candidateRequest) return;
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to load organization members");
			}
			const data = (await res.json()) as {
				candidates: AddableMember[];
				roles: AssignableRole[];
			};
			candidates = data.candidates;
			assignableRoles = data.roles;
			candidatesTeamId = teamId;
			if (!addRoleId || !data.roles.some((role) => role._id === addRoleId)) {
				addRoleId = preferredRoleId(data.roles);
			}
			if (addUserId && !data.candidates.some((member) => member.userId === addUserId)) {
				addUserId = "";
			}
		} catch (err) {
			if (requestId !== candidateRequest) return;
			candidates = [];
			assignableRoles = [];
			candidatesTeamId = teamId;
			addError = err instanceof Error ? err.message : "Failed to load organization members";
		} finally {
			if (requestId === candidateRequest) candidatesLoading = false;
		}
	}

	function toggleExpand(teamId: string) {
		if (expandedTeamId === teamId) {
			expandedTeamId = null;
			return;
		}
		expandedTeamId = teamId;
		if (!teamMembers[teamId]) {
			fetchTeamMembers(teamId);
		}
		const team = teams.find((item) => item._id === teamId);
		if (team?.canAddMembers && candidatesTeamId !== teamId) {
			fetchCandidates(teamId);
		}
	}

	function openAddMember(teamId: string) {
		addError = null;
		if (expandedTeamId !== teamId) {
			expandedTeamId = teamId;
			if (!teamMembers[teamId]) fetchTeamMembers(teamId);
		}
		if (candidatesTeamId !== teamId) fetchCandidates(teamId);
	}

	async function handleAddMember(e: SubmitEvent, teamId: string) {
		e.preventDefault();
		if (!addUserId || !addRoleId) return;
		addSubmitting = true;
		addError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams/${teamId}/members`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ userId: addUserId, roleId: addRoleId }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to add member");
			}
			addUserId = "";
			await Promise.all([fetchTeamMembers(teamId), fetchTeams(), fetchCandidates(teamId)]);
		} catch (err) {
			addError = err instanceof Error ? err.message : "Failed to add member";
		} finally {
			addSubmitting = false;
		}
	}

	async function handleCreateTeam(e: SubmitEvent) {
		e.preventDefault();
		if (!createName.trim()) return;
		createSubmitting = true;
		createError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: createName.trim(),
					description: createDescription.trim() || undefined,
				}),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to create team");
			}
			showCreateModal = false;
			createName = "";
			createDescription = "";
			await fetchTeams();
		} catch (err) {
			createError = err instanceof Error ? err.message : "Failed to create team";
		} finally {
			createSubmitting = false;
		}
	}

	function formatRoleName(name: string): string {
		return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
	}

	$effect(() => {
		fetchTeams();
	});
</script>

<div class="max-w-5xl">
	<div class="flex items-start justify-between mb-6">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Teams</h1>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				{teams.length} team{teams.length !== 1 ? "s" : ""} in your organization
			</p>
		</div>
		{#if canCreate}
			<button type="button" class="btn btn--primary" onclick={() => (showCreateModal = true)}>
				<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.5v15m7.5-7.5h-15" />
				</svg>
				Create team
			</button>
		{/if}
	</div>

	{#if actionError}
		<div class="mb-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3">
			<p class="text-sm text-red-800 dark:text-red-200">{actionError}</p>
		</div>
	{/if}

	<div class="card overflow-hidden">
		{#if error}
			<div class="p-6 text-center">
				<p class="text-sm text-danger mb-3">{error}</p>
				<button type="button" class="btn btn--secondary text-sm" onclick={fetchTeams}>Retry</button>
			</div>
		{:else if loading && teams.length === 0}
			<div class="p-6 space-y-3">
				{#each Array(3) as _}
					<div class="animate-pulse flex items-center gap-4">
						<div class="h-10 w-10 bg-slate-200 dark:bg-gray-700 rounded-lg"></div>
						<div class="flex-1 space-y-2">
							<div class="h-4 bg-slate-200 dark:bg-gray-700 rounded w-1/4"></div>
							<div class="h-3 bg-slate-100 dark:bg-gray-800 rounded w-1/3"></div>
						</div>
					</div>
				{/each}
			</div>
		{:else if teams.length === 0}
			<div class="p-12 text-center">
				<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
				</svg>
				<p class="text-sm text-slate-500 dark:text-slate-400">No teams yet.</p>
				{#if canCreate}
					<button type="button" class="btn btn--primary mt-4 text-sm" onclick={() => (showCreateModal = true)}>
						Create your first team
					</button>
				{/if}
			</div>
		{:else}
			<table class="table">
				<thead>
					<tr class="table-header">
						<th class="table-cell w-8"></th>
						<th class="table-cell">Team</th>
						<th class="table-cell text-right">Members</th>
					</tr>
				</thead>
				<tbody>
					{#each teams as team (team._id)}
						<tr class="table-row">
							<td class="table-cell w-8">
								<button
									type="button"
									class="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-gray-700"
									onclick={() => toggleExpand(team._id)}
									aria-expanded={expandedTeamId === team._id}
									aria-label={expandedTeamId === team._id ? "Collapse members" : "View members"}
								>
									<svg
										class="w-4 h-4 transition-transform {expandedTeamId === team._id ? 'rotate-90' : ''}"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
									</svg>
								</button>
							</td>
							<td class="table-cell">
								<div>
									<p class="text-sm font-medium text-slate-900 dark:text-white">{team.name}</p>
									{#if team.description}
										<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{team.description}</p>
									{/if}
								</div>
							</td>
							<td class="table-cell text-right text-sm text-slate-600 dark:text-slate-300">
								<div class="flex items-center justify-end gap-3">
									<span>{team.memberCount} member{team.memberCount !== 1 ? "s" : ""}</span>
									{#if team.canAddMembers}
										<button
											type="button"
											class="btn btn--secondary text-sm"
											onclick={() => openAddMember(team._id)}
										>
											Add member
										</button>
									{/if}
								</div>
							</td>
						</tr>
						{#if expandedTeamId === team._id}
							<tr class="table-row bg-slate-50/50 dark:bg-gray-800/30">
								<td class="table-cell" colspan="3">
									<div class="py-3 pl-6 pr-4">
										{#if team.canAddMembers}
											<form class="mb-4" onsubmit={(e) => handleAddMember(e, team._id)}>
												<p class="text-sm font-medium text-slate-900 dark:text-white">Add an organization member</p>
												<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
													People who already belong to your organization can join this team.
												</p>
												{#if addError && candidatesTeamId === team._id}
													<div class="mb-3 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-2">
														<p class="text-sm text-red-800 dark:text-red-200">{addError}</p>
													</div>
												{/if}
												{#if candidatesTeamId !== team._id || (candidatesLoading && candidates.length === 0)}
													<p class="text-sm text-slate-500 dark:text-slate-400">Loading organization members…</p>
												{:else if candidates.length === 0 && !addError}
													<p class="text-sm text-slate-500 dark:text-slate-400">
														Everyone in the organization is already on this team.
													</p>
												{:else if candidates.length > 0}
													<div class="flex flex-wrap items-end gap-2">
														<div class="min-w-[16rem] flex-1">
															<label for={"add-member-" + team._id} class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
																Member
															</label>
															<select
																id={"add-member-" + team._id}
																class="form-select w-full pr-8"
																bind:value={addUserId}
																disabled={candidatesLoading || addSubmitting}
															>
																<option value="">Select a member</option>
																{#each candidates as candidate (candidate.userId)}
																	<option value={candidate.userId}>
																		{candidate.name || candidate.email} ({candidate.email})
																	</option>
																{/each}
															</select>
														</div>
														<div class="min-w-[10rem]">
															<label for={"add-role-" + team._id} class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
																Role
															</label>
															<select
																id={"add-role-" + team._id}
																class="form-select w-full pr-8"
																bind:value={addRoleId}
																disabled={addSubmitting || assignableRoles.length === 0}
															>
																{#each assignableRoles as role (role._id)}
																	<option value={role._id}>{formatRoleName(role.name)}</option>
																{/each}
															</select>
														</div>
														<button aria-busy={addSubmitting}
															type="submit"
															class="btn btn--primary text-sm"
															disabled={addSubmitting || !addUserId || !addRoleId || candidatesLoading}
														>
															{addSubmitting ? "Adding..." : "Add to team"}
														</button>
													</div>
												{/if}
											</form>
										{/if}
										{#if membersLoading[team._id]}
											<p class="text-sm text-slate-500 dark:text-slate-400">Loading members…</p>
										{:else if teamMembers[team._id]?.length}
											<ul class="space-y-2">
												{#each teamMembers[team._id] as member (member._id)}
													<li class="flex items-center justify-between gap-3 py-1.5 px-2 rounded-md bg-white dark:bg-gray-800/60">
														<div class="flex items-center gap-3 min-w-0">
															<div class="w-7 h-7 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 flex items-center justify-center text-xs font-medium shrink-0">
																{(member.user.name?.[0] ?? member.user.email[0]).toUpperCase()}
															</div>
															<div class="min-w-0">
																<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
																	{member.user.name || member.user.email}
																</p>
																<p class="text-xs text-slate-500 dark:text-slate-400 truncate">{member.user.email}</p>
															</div>
														</div>
														<span class="badge badge--success text-xs shrink-0">
															{formatRoleName(member.role.name)}
														</span>
													</li>
												{/each}
											</ul>
										{:else}
											<p class="text-sm text-slate-500 dark:text-slate-400">No members in this team.</p>
										{/if}
									</div>
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
</div>

{#if showCreateModal}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (showCreateModal = false)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-md w-full" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Create team" tabindex="-1">
			<form onsubmit={handleCreateTeam}>
				<div class="modal-body py-6">
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white mb-4">Create team</h2>
					{#if createError}
						<div class="mb-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-2">
							<p class="text-sm text-red-800 dark:text-red-200">{createError}</p>
						</div>
					{/if}
					<div class="space-y-4">
						<div>
							<label for="team-name" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
								Name <span class="text-danger">*</span>
							</label>
							<input
								id="team-name"
								type="text"
								class="form-input w-full"
								bind:value={createName}
								placeholder="e.g. Engineering"
								required
							/>
						</div>
						<div>
							<label for="team-description" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
								Description
							</label>
							<textarea
								id="team-description"
								class="form-input w-full"
								rows="2"
								bind:value={createDescription}
								placeholder="Optional"
							></textarea>
						</div>
					</div>
				</div>
				<div class="modal-footer justify-end border-t border-slate-200 dark:border-gray-700 pt-4">
					<button type="button" class="btn btn--secondary" onclick={() => (showCreateModal = false)} disabled={createSubmitting}>
						Cancel
					</button>
					<button aria-busy={createSubmitting} type="submit" class="btn btn--primary" disabled={createSubmitting}>
						{#if createSubmitting}
							Creating...
						{:else}
							Create team
						{/if}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
