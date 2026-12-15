<script lang="ts">
	import { onMount } from "svelte";
	import InviteModal from "./InviteModal.svelte";
	import ResetPasswordModal from "./ResetPasswordModal.svelte";
	import RoleSelector from "./RoleSelector.svelte";

	interface Role {
		_id: string;
		name: string;
		scope: string;
		description: string;
	}

	interface MemberTeam {
		teamId: string;
		teamName: string;
		roleName: string;
	}

	interface Member {
		_id: string;
		userId: string;
		roleId: string;
		createdAt: string;
		user: { id: string; name: string; email: string; image?: string | null };
		role: { name: string; scope: string; description: string };
		teams?: MemberTeam[];
		hasCredential?: boolean;
	}

	interface Invite {
		_id: string;
		email: string;
		role: string;
		token?: string;
		teamId: string | null;
		expiresAt: string;
		createdAt: string;
		delivery?: { status: "sent" | "not_sent" | "failed"; reason?: string; lastSentAt: string; attempts: number };
	}

	interface Team {
		_id: string;
		name: string;
	}

	interface Props {
		orgId: string;
		isAdmin: boolean;
		currentUserId: string;
		roles: Role[];
	}

	let { orgId, isAdmin, currentUserId, roles }: Props = $props();

	let activeTab = $state<"members" | "invites">("members");

	let members = $state<Member[]>([]);
	let membersTotal = $state(0);
	let membersLoading = $state(true);
	let membersError = $state<string | null>(null);

	let invites = $state<Invite[]>([]);
	let invitesTotal = $state(0);
	let invitesLoading = $state(false);
	let invitesError = $state<string | null>(null);

	let showInviteModal = $state(false);
	/** The button is server-rendered; a click before hydration would do nothing. */
	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});
	let detailMember = $state<Member | null>(null);
	let addToTeamMember = $state<Member | null>(null);
	let addToTeamTeams = $state<Team[]>([]);
	let addToTeamTeamId = $state("");
	let addToTeamRoleId = $state("");
	let addToTeamSubmitting = $state(false);
	let addToTeamError = $state<string | null>(null);
	let confirmRemove = $state<Member | null>(null);
	let confirmRevoke = $state<Invite | null>(null);
	let resetMember = $state<Member | null>(null);
	let actionError = $state<string | null>(null);
	let passwordNotice = $state<string | null>(null);
	let actionLoading = $state(false);
	let copiedInviteId = $state<string | null>(null);
	let pageOrigin = $state("");

	$effect(() => {
		pageOrigin = window.location.origin;
	});

	let orgRoles = $derived(roles.filter((r) => r.scope === "organization"));
	let teamRoles = $derived(roles.filter((r) => r.name === "team_admin" || r.name === "team_member"));
	let addToTeamAvailableTeams = $derived(
		addToTeamMember
			? addToTeamTeams.filter((t) => !addToTeamMember!.teams?.some((mt) => mt.teamId === t._id))
			: [],
	);

	async function fetchMembers() {
		membersLoading = true;
		membersError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/members?limit=100`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { members: Member[]; total: number };
			members = data.members;
			membersTotal = data.total;
		} catch (err) {
			membersError = err instanceof Error ? err.message : "Failed to load members";
		} finally {
			membersLoading = false;
		}
	}

	async function fetchInvites() {
		invitesLoading = true;
		invitesError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/invites?limit=100`);
			if (!res.ok) {
				if (res.status === 403) {
					invites = [];
					invitesTotal = 0;
					return;
				}
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { invites: Invite[]; total: number };
			invites = data.invites;
			invitesTotal = data.total;
		} catch (err) {
			invitesError = err instanceof Error ? err.message : "Failed to load invites";
		} finally {
			invitesLoading = false;
		}
	}

	async function handleChangeRole(member: Member, newRoleId: string) {
		actionError = null;
		actionLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/members/${member._id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ roleId: newRoleId }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to change role");
			}
			await fetchMembers();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to change role";
		} finally {
			actionLoading = false;
		}
	}

	async function handleRemoveMember() {
		if (!confirmRemove) return;
		actionError = null;
		actionLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/members/${confirmRemove._id}`, {
				method: "DELETE",
			});
			if (!res.ok && res.status !== 204) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to remove member");
			}
			confirmRemove = null;
			await fetchMembers();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to remove member";
		} finally {
			actionLoading = false;
		}
	}

	async function handleRevokeInvite() {
		if (!confirmRevoke) return;
		actionError = null;
		actionLoading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/invites/${confirmRevoke._id}`, {
				method: "DELETE",
			});
			if (!res.ok && res.status !== 204) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to revoke invite");
			}
			confirmRevoke = null;
			await fetchInvites();
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Failed to revoke invite";
		} finally {
			actionLoading = false;
		}
	}

	function handleInviteSuccess() {
		showInviteModal = false;
		fetchInvites();
		fetchMembers();
	}

	let resendingId = $state<string | null>(null);

	/** What the members page says about an invite: expired first, then how its email went. */
	function inviteStatus(invite: Invite): { label: string; tone: string; detail?: string } {
		if (new Date(invite.expiresAt).getTime() < Date.now()) return { label: "Expired", tone: "badge--neutral" };
		switch (invite.delivery?.status) {
			case "sent":
				return { label: "Email sent", tone: "badge--success", detail: invite.delivery.attempts > 1 ? `Sent ${invite.delivery.attempts} times` : undefined };
			case "failed":
				return { label: "Email failed", tone: "badge--danger", detail: invite.delivery.reason };
			case "not_sent":
				return { label: "Share the link", tone: "badge--warning", detail: invite.delivery.reason };
			default:
				return { label: "Pending", tone: "badge--neutral" };
		}
	}

	async function resendInvite(invite: Invite) {
		resendingId = invite._id;
		actionError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/invites/${invite._id}/resend`, { method: "POST" });
			const data = (await res.json().catch(() => ({}))) as Invite & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Could not resend the invite");
			invites = invites.map((item) => (item._id === invite._id ? { ...item, ...data } : item));
		} catch (err) {
			actionError = err instanceof Error ? err.message : "Could not resend the invite";
		} finally {
			resendingId = null;
		}
	}

	function inviteUrl(token: string): string {
		return pageOrigin ? `${pageOrigin}/invites/${token}` : `/invites/${token}`;
	}

	async function copyInviteUrl(invite: Invite) {
		if (!invite.token) return;
		try {
			await navigator.clipboard.writeText(inviteUrl(invite.token));
			copiedInviteId = invite._id;
			window.setTimeout(() => {
				if (copiedInviteId === invite._id) copiedInviteId = null;
			}, 2000);
		} catch {
			copiedInviteId = null;
		}
	}

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}

	function formatRoleName(name: string): string {
		return name
			.replace(/_/g, " ")
			.replace(/\b\w/g, (c) => c.toUpperCase());
	}

	function getRoleBadgeClass(roleName: string): string {
		switch (roleName) {
			case "org_admin":
				return "badge--warning";
			case "org_member":
				return "badge--info";
			case "team_admin":
			case "team_member":
				return "badge--success";
			default:
				return "";
		}
	}

	function isSelf(member: Member): boolean {
		return member.user.id === currentUserId;
	}

	function getMemberRoleId(member: Member): string {
		const match = roles.find((r) => r.name === member.role.name);
		return match?._id ?? member.roleId;
	}

	function dismissError() {
		actionError = null;
	}

	/** Short summary of teams for table cell (e.g. "Engineering, Product" or "2 teams"). */
	function getTeamsSummary(member: Member): string {
		const teams = member.teams ?? [];
		if (teams.length === 0) return "—";
		if (teams.length <= 2) {
			return teams.map((t) => `${t.teamName} (${formatRoleName(t.roleName)})`).join(", ");
		}
		return `${teams.length} teams`;
	}

	async function fetchTeamsForAdd() {
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams`);
			if (res.ok) {
				const data = (await res.json()) as { teams: Team[] };
				addToTeamTeams = data.teams;
			}
		} catch {
			// Non-critical
		}
	}

	function openAddToTeam(member: Member) {
		addToTeamMember = member;
		addToTeamTeamId = "";
		addToTeamRoleId = teamRoles[0]?._id ?? "";
		addToTeamError = null;
		fetchTeamsForAdd();
	}

	async function handleAddToTeam(e: SubmitEvent) {
		e.preventDefault();
		if (!addToTeamMember || !addToTeamTeamId || !addToTeamRoleId) return;
		addToTeamSubmitting = true;
		addToTeamError = null;
		actionError = null;
		try {
			const res = await fetch(`/api/orgs/${orgId}/teams/${addToTeamTeamId}/members`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					userId: addToTeamMember.user.id,
					roleId: addToTeamRoleId,
				}),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? "Failed to add to team");
			}
			addToTeamMember = null;
			await fetchMembers();
		} catch (err) {
			addToTeamError = err instanceof Error ? err.message : "Failed to add to team";
		} finally {
			addToTeamSubmitting = false;
		}
	}

	$effect(() => {
		fetchMembers();
		if (isAdmin) fetchInvites();
	});
</script>

<div class="min-w-0 max-w-5xl">
	<!-- Header -->
	<div class="flex items-start justify-between mb-6">
		<div>
			<h1 class="text-2xl font-bold text-slate-900 dark:text-white">Members</h1>
			<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">
				{membersTotal} member{membersTotal !== 1 ? "s" : ""} in your organization
			</p>
		</div>
		{#if isAdmin}
			<button class="btn btn--primary" disabled={!hydrated} onclick={() => (showInviteModal = true)}>
				<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.5v15m7.5-7.5h-15" />
				</svg>
				Invite Member
			</button>
		{/if}
	</div>

	<!-- Action error banner -->
	{#if passwordNotice}
		<div class="mb-4 rounded-md bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 p-3 flex items-center justify-between">
			<p class="text-sm text-green-800 dark:text-green-200">{passwordNotice}</p>
			<button class="text-green-700 hover:text-green-900 p-1" onclick={() => (passwordNotice = null)} aria-label="Dismiss notice">
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>
	{/if}

	{#if actionError}
		<div class="mb-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 flex items-center justify-between">
			<p class="text-sm text-red-800 dark:text-red-200">{actionError}</p>
			<button class="text-red-500 hover:text-red-700 p-1" onclick={dismissError} aria-label="Dismiss error">
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>
	{/if}

	<!-- Tabs (only show when admin has access to both) -->
	{#if isAdmin}
		<div class="flex gap-1 border-b border-slate-200 dark:border-gray-700 mb-5">
			<button
				class="px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px {activeTab === 'members'
					? 'border-brand-600 text-brand-700 dark:text-brand-300'
					: 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}"
				onclick={() => (activeTab = "members")}
			>
				Members
				<span class="ml-1.5 text-xs bg-slate-100 dark:bg-gray-700 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded-full">
					{membersTotal}
				</span>
			</button>
			<button
				class="px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px {activeTab === 'invites'
					? 'border-brand-600 text-brand-700 dark:text-brand-300'
					: 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}"
				onclick={() => (activeTab = "invites")}
			>
				Pending Invites
				<span class="ml-1.5 text-xs bg-slate-100 dark:bg-gray-700 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded-full">
					{invitesTotal}
				</span>
			</button>
		</div>
	{/if}

	<!-- Members Tab -->
	{#if activeTab === "members"}
		<div class="card overflow-hidden">
			{#if membersError}
				<div class="p-6 text-center">
					<p class="text-sm text-danger mb-3">{membersError}</p>
					<button class="btn btn--secondary text-sm" onclick={fetchMembers}>Retry</button>
				</div>
			{:else if membersLoading && members.length === 0}
				<div class="p-6 space-y-3">
					{#each Array(4) as _}
						<div class="animate-pulse flex items-center gap-4">
							<div class="w-9 h-9 bg-slate-200 dark:bg-gray-700 rounded-full"></div>
							<div class="flex-1 space-y-2">
								<div class="h-3 bg-slate-200 dark:bg-gray-700 rounded w-1/4"></div>
								<div class="h-2.5 bg-slate-100 dark:bg-gray-800 rounded w-1/3"></div>
							</div>
							<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-16"></div>
						</div>
					{/each}
				</div>
			{:else if members.length === 0}
				<div class="p-12 text-center">
					<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
					</svg>
					<p class="text-sm text-slate-500 dark:text-slate-400">No members yet.</p>
				</div>
			{:else}
				<table class="table w-full table-fixed">
					<thead>
						<tr class="table-header">
							<th class="table-cell w-[22%]">Member</th>
							<th class="table-cell w-[18%]">Role</th>
							<th class="table-cell hidden w-[16%] md:table-cell">Teams</th>
							<th class="table-cell hidden w-[12%] sm:table-cell">Joined</th>
							<th class="table-cell w-[12%]"></th>
							{#if isAdmin}
								<th class="table-cell w-[20%] text-right">Actions</th>
							{/if}
						</tr>
					</thead>
					<tbody>
						{#each members as member (member._id)}
							<tr class="table-row">
								<td class="table-cell overflow-hidden">
									<div class="flex items-center gap-3">
										<div class="w-8 h-8 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 flex items-center justify-center text-sm font-medium shrink-0">
											{(member.user.name?.[0] ?? member.user.email[0]).toUpperCase()}
										</div>
										<div class="min-w-0">
											<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
												{member.user.name || member.user.email}
												{#if isSelf(member)}
													<span class="text-xs text-slate-400 dark:text-slate-500 ml-1">(you)</span>
												{/if}
											</p>
											<p class="text-xs text-slate-500 dark:text-slate-400 truncate">{member.user.email}</p>
										</div>
									</div>
								</td>
								<td class="table-cell overflow-hidden">
									{#if isAdmin && !isSelf(member)}
										<div class="min-w-0">
											<RoleSelector
												roles={orgRoles}
												value={getMemberRoleId(member)}
												mode="id"
												onchange={(newRoleId) => handleChangeRole(member, newRoleId)}
												disabled={actionLoading}
											/>
										</div>
									{:else}
										<span class="badge {getRoleBadgeClass(member.role.name)}">
											{formatRoleName(member.role.name)}
										</span>
									{/if}
								</td>
								<td class="table-cell hidden truncate text-sm text-slate-600 md:table-cell dark:text-slate-300" title={getTeamsSummary(member)}>
									{getTeamsSummary(member)}
								</td>
								<td class="table-cell hidden text-sm text-slate-500 sm:table-cell dark:text-slate-400">
									{formatDate(member.createdAt)}
								</td>
								<td class="table-cell">
									<button
										type="button"
										class="btn btn--ghost whitespace-nowrap px-2 py-1 text-sm text-slate-600 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400"
										onclick={() => (detailMember = member)}
										aria-label="Show more details"
									>
										Show more
									</button>
								</td>
								{#if isAdmin}
									<td class="table-cell text-right">
										{#if !isSelf(member)}
											<div class="flex flex-wrap items-center justify-end gap-1">
												{#if member.hasCredential}
													<button
														type="button"
														class="btn btn--ghost whitespace-nowrap px-2 py-1 text-sm text-slate-600 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400"
														onclick={() => (resetMember = member)}
														disabled={actionLoading}
													>
														Reset password
													</button>
												{/if}
												<button
													type="button"
													class="btn btn--ghost whitespace-nowrap px-2 py-1 text-sm text-slate-600 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400"
													onclick={() => openAddToTeam(member)}
													disabled={actionLoading}
												>
													Add to team
												</button>
												<button
													class="btn btn--ghost whitespace-nowrap px-2 py-1 text-sm text-danger"
													onclick={() => (confirmRemove = member)}
													disabled={actionLoading}
												>
													Remove
												</button>
											</div>
										{/if}
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</div>
	{/if}

	<!-- Invites Tab -->
	{#if activeTab === "invites" && isAdmin}
		<div class="card overflow-hidden">
			{#if invitesError}
				<div class="p-6 text-center">
					<p class="text-sm text-danger mb-3">{invitesError}</p>
					<button class="btn btn--secondary text-sm" onclick={fetchInvites}>Retry</button>
				</div>
			{:else if invitesLoading && invites.length === 0}
				<div class="p-6 space-y-3">
					{#each Array(3) as _}
						<div class="animate-pulse flex items-center gap-4">
							<div class="flex-1 space-y-2">
								<div class="h-3 bg-slate-200 dark:bg-gray-700 rounded w-1/3"></div>
								<div class="h-2.5 bg-slate-100 dark:bg-gray-800 rounded w-1/4"></div>
							</div>
							<div class="h-5 bg-slate-100 dark:bg-gray-800 rounded w-16"></div>
						</div>
					{/each}
				</div>
			{:else if invites.length === 0}
				<div class="p-12 text-center">
					<svg class="mx-auto w-12 h-12 text-slate-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
					</svg>
					<p class="text-sm text-slate-500 dark:text-slate-400">No pending invites.</p>
					<button class="btn btn--primary mt-4 text-sm" onclick={() => (showInviteModal = true)}>
						Invite someone
					</button>
				</div>
			{:else}
				<table class="table">
					<thead>
						<tr class="table-header">
							<th class="table-cell">Email</th>
							<th class="table-cell">Role</th>
							<th class="table-cell">Status</th>
							<th class="table-cell hidden sm:table-cell">Invited</th>
							<th class="table-cell hidden md:table-cell">Expires</th>
							<th class="table-cell text-right">Actions</th>
						</tr>
					</thead>
					<tbody>
						{#each invites as invite (invite._id)}
							{@const status = inviteStatus(invite)}
							<tr class="table-row">
								<td class="table-cell">
									<p class="text-sm font-medium text-slate-900 dark:text-white">{invite.email}</p>
									{#if invite.token}
										<div class="mt-1.5 flex items-start gap-2">
											<p class="min-w-0 flex-1 break-all font-mono text-xs leading-5 text-slate-500 dark:text-slate-400">
												{inviteUrl(invite.token)}
											</p>
											<button
												type="button"
												class="btn btn--ghost shrink-0 px-2 py-1 text-xs"
												onclick={() => copyInviteUrl(invite)}
											>
												{copiedInviteId === invite._id ? "Copied" : "Copy"}
											</button>
										</div>
									{/if}
								</td>
								<td class="table-cell">
									<span class="badge {getRoleBadgeClass(invite.role)}">
										{formatRoleName(invite.role)}
									</span>
								</td>
								<td class="table-cell">
									<span class="badge {status.tone}">{status.label}</span>
									{#if status.detail}
										<p class="mt-1 max-w-56 text-xs text-slate-500 dark:text-slate-400">{status.detail}</p>
									{/if}
								</td>
								<td class="table-cell hidden sm:table-cell text-sm text-slate-500 dark:text-slate-400">
									{formatDate(invite.createdAt)}
								</td>
								<td class="table-cell hidden md:table-cell text-sm text-slate-500 dark:text-slate-400">
									{formatDate(invite.expiresAt)}
								</td>
								<td class="table-cell text-right whitespace-nowrap">
									<button aria-busy={resendingId === invite._id}
										class="btn btn--ghost text-sm px-2 py-1"
										onclick={() => resendInvite(invite)}
										disabled={actionLoading || resendingId === invite._id}
										aria-label="Resend the invite to {invite.email}"
									>
										{resendingId === invite._id ? "Resending…" : "Resend"}
									</button>
									<button
										class="btn btn--ghost text-sm text-danger px-2 py-1"
										onclick={() => (confirmRevoke = invite)}
										disabled={actionLoading}
									>
										Revoke
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</div>
	{/if}
</div>

<!-- Invite Modal -->
{#if showInviteModal}
	<InviteModal
		{orgId}
		{roles}
		onclose={() => (showInviteModal = false)}
		onsuccess={handleInviteSuccess}
	/>
{/if}

<!-- Add to team modal -->
{#if addToTeamMember}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (addToTeamMember = null)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-md w-full" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Add member to team" tabindex="-1">
			<form onsubmit={handleAddToTeam}>
				<div class="modal-body py-6">
					<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">Add to team</h3>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
						Add <strong>{addToTeamMember.user.name || addToTeamMember.user.email}</strong> to a team.
					</p>
					{#if addToTeamError}
						<div class="mb-4 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-2">
							<p class="text-sm text-red-800 dark:text-red-200">{addToTeamError}</p>
						</div>
					{/if}
					<div class="space-y-4">
						<div>
							<label for="add-to-team-team" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Team</label>
							<select
								id="add-to-team-team"
								class="form-input w-full"
								bind:value={addToTeamTeamId}
								required
							>
								<option value="">Select a team</option>
								{#each addToTeamAvailableTeams as team (team._id)}
									<option value={team._id}>{team.name}</option>
								{/each}
							</select>
							{#if addToTeamTeams.length > 0 && addToTeamAvailableTeams.length === 0}
								<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">This member is already in all teams.</p>
							{/if}
						</div>
						<div>
							<label for="add-to-team-role" class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Role in team</label>
							<select
								id="add-to-team-role"
								class="form-input w-full"
								bind:value={addToTeamRoleId}
								required
							>
								{#each teamRoles as r (r._id)}
									<option value={r._id}>{formatRoleName(r.name)}</option>
								{/each}
							</select>
						</div>
					</div>
				</div>
				<div class="modal-footer justify-end border-t border-slate-200 dark:border-gray-700 pt-4">
					<button type="button" class="btn btn--secondary" onclick={() => (addToTeamMember = null)} disabled={addToTeamSubmitting}>
						Cancel
					</button>
					<button aria-busy={addToTeamSubmitting} type="submit" class="btn btn--primary" disabled={addToTeamSubmitting || addToTeamAvailableTeams.length === 0}>
						{#if addToTeamSubmitting}
							Adding...
						{:else}
							Add to team
						{/if}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

{#if resetMember}
	<ResetPasswordModal
		orgId={orgId}
		memberId={resetMember._id}
		memberName={resetMember.user.name || resetMember.user.email}
		onClose={() => (resetMember = null)}
		onDone={(message) => {
			passwordNotice = message;
			resetMember = null;
		}}
	/>
{/if}

<!-- Remove Member Confirmation -->
{#if confirmRemove}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (confirmRemove = null)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-sm" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Confirm remove member" tabindex="-1">
			<div class="modal-body text-center py-6">
				<div class="mx-auto w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/40 flex items-center justify-center mb-4">
					<svg class="w-6 h-6 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
					</svg>
				</div>
				<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">Remove member?</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					<strong>{confirmRemove.user.name || confirmRemove.user.email}</strong> will lose access to this organization. This action cannot be undone.
				</p>
			</div>
			<div class="modal-footer justify-center">
				<button class="btn btn--secondary" onclick={() => (confirmRemove = null)} disabled={actionLoading}>
					Cancel
				</button>
				<button aria-busy={actionLoading} class="btn btn--danger" onclick={handleRemoveMember} disabled={actionLoading}>
					{#if actionLoading}
						Removing...
					{:else}
						Remove
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- Revoke Invite Confirmation -->
{#if confirmRevoke}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (confirmRevoke = null)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-sm" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Confirm revoke invite" tabindex="-1">
			<div class="modal-body text-center py-6">
				<h3 class="text-lg font-semibold text-slate-900 dark:text-white mb-1">Revoke invite?</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					The invite to <strong>{confirmRevoke.email}</strong> will be cancelled.
				</p>
			</div>
			<div class="modal-footer justify-center">
				<button class="btn btn--secondary" onclick={() => (confirmRevoke = null)} disabled={actionLoading}>
					Cancel
				</button>
				<button aria-busy={actionLoading} class="btn btn--danger" onclick={handleRevokeInvite} disabled={actionLoading}>
					{#if actionLoading}
						Revoking...
					{:else}
						Revoke
					{/if}
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- Member details dialog -->
{#if detailMember}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal" onclick={() => (detailMember = null)} role="presentation">
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div class="modal-panel max-w-md w-full" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Member details" tabindex="-1">
			<div class="modal-body py-6">
				<div class="flex items-center justify-between mb-5">
					<h3 class="text-lg font-semibold text-slate-900 dark:text-white">Member details</h3>
					<button
						type="button"
						class="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-gray-700"
						onclick={() => (detailMember = null)}
						aria-label="Close"
					>
						<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
						</svg>
					</button>
				</div>
				<div class="flex items-center gap-4 mb-5">
					<div class="w-12 h-12 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 flex items-center justify-center text-lg font-medium shrink-0">
						{(detailMember.user.name?.[0] ?? detailMember.user.email[0]).toUpperCase()}
					</div>
					<div class="min-w-0">
						<p class="text-base font-medium text-slate-900 dark:text-white">
							{detailMember.user.name || detailMember.user.email}
							{#if isSelf(detailMember)}
								<span class="text-sm text-slate-400 dark:text-slate-500 ml-1">(you)</span>
							{/if}
						</p>
						<p class="text-sm text-slate-500 dark:text-slate-400">{detailMember.user.email}</p>
					</div>
				</div>
				<dl class="space-y-3 text-sm">
					<div>
						<dt class="text-slate-500 dark:text-slate-400 font-medium">Organization role</dt>
						<dd class="mt-0.5">
							<span class="badge {getRoleBadgeClass(detailMember.role.name)}">
								{formatRoleName(detailMember.role.name)}
							</span>
						</dd>
					</div>
					<div>
						<dt class="text-slate-500 dark:text-slate-400 font-medium">Joined</dt>
						<dd class="mt-0.5 text-slate-700 dark:text-slate-300">{formatDate(detailMember.createdAt)}</dd>
					</div>
					<div>
						<dt class="text-slate-500 dark:text-slate-400 font-medium mb-1.5">Teams</dt>
						<dd class="mt-0.5">
							{#if detailMember.teams && detailMember.teams.length > 0}
								<ul class="space-y-2">
									{#each detailMember.teams as team (team.teamId)}
										<li class="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md bg-slate-50 dark:bg-gray-800/60">
											<span class="text-slate-700 dark:text-slate-300 font-medium">{team.teamName}</span>
											<span class="badge badge--success text-xs">{formatRoleName(team.roleName)}</span>
										</li>
									{/each}
								</ul>
							{:else}
								<p class="text-slate-500 dark:text-slate-400">Not in any team</p>
							{/if}
						</dd>
					</div>
				</dl>
			</div>
			<div class="modal-footer justify-end border-t border-slate-200 dark:border-gray-700 pt-4">
				<button type="button" class="btn btn--secondary" onclick={() => (detailMember = null)}>
					Close
				</button>
			</div>
		</div>
	</div>
{/if}
